import { z } from 'zod';
import { ERRORS, type ErrorCode } from './errors.js';
import type { AnyRoute, Auth } from './http.js';

type Json = Record<string, unknown>;

/** Codes a route can return because of how it is declared, added to the ones it lists itself. */
function errorsOf(route: AnyRoute): ErrorCode[] {
  const codes = new Set<ErrorCode>(route.errors ?? []);
  const auth = route.auth as Auth;
  if (route.body || route.query || route.params) codes.add('VALIDATION_FAILED');
  if (auth === 'user' || auth === 'player') codes.add('UNAUTHENTICATED').add('TOKEN_INVALID');
  if (auth === 'job') codes.add('UNAUTHENTICATED');
  if (auth === 'player') codes.add('ONBOARDING_REQUIRED');
  codes.add('RATE_LIMITED');
  return [...codes].sort();
}

/** Builds the OpenAPI 3.1 document from the same definitions that serve requests. */
export function openApiDocument(routes: AnyRoute[]): Json {
  const components: Record<string, Json> = {};

  /** Converts a Zod schema and lifts named sub-schemas into components. */
  const convert = (schema: z.ZodType, io: 'input' | 'output'): Json => {
    const { $schema, $defs, id, ...json } = z.toJSONSchema(schema, {
      io, reused: 'inline', override: ({ jsonSchema }) => {
        // Format keywords are enough; the generated patterns only add noise.
        if (jsonSchema.format) delete jsonSchema.pattern;
      },
    }) as Json & { $defs?: Record<string, Json>; id?: string };
    for (const [name, definition] of Object.entries($defs ?? {})) {
      const { id: _, ...rest } = definition;
      components[name] = rest;
    }
    const text = JSON.stringify(id ? { $ref: `#/components/schemas/${id}` } : json);
    if (id) components[id] = JSON.parse(JSON.stringify(json).replaceAll('#/$defs/', '#/components/schemas/')) as Json;
    return JSON.parse(text.replaceAll('#/$defs/', '#/components/schemas/')) as Json;
  };

  const parameters = (schema: z.ZodType | undefined, location: 'path' | 'query') => {
    if (!schema) return [];
    const json = convert(schema, 'input') as { properties?: Record<string, Json>; required?: string[] };
    return Object.entries(json.properties ?? {}).map(([name, definition]) => ({
      name, in: location, required: location === 'path' || (json.required ?? []).includes(name), schema: definition,
    }));
  };

  const paths: Record<string, Json> = {};
  for (const route of routes) {
    const status = route.response ? route.status ?? 200 : 204;
    const byStatus = new Map<number, ErrorCode[]>();
    for (const code of errorsOf(route)) byStatus.set(ERRORS[code], [...(byStatus.get(ERRORS[code]) ?? []), code]);

    const responses: Json = {
      [status]: {
        description: 'Success',
        ...(route.response && { content: { 'application/json': { schema: convert(route.response, 'output') } } }),
      },
    };
    for (const [errorStatus, codes] of [...byStatus].sort(([a], [b]) => a - b)) {
      responses[errorStatus] = {
        description: codes.join(', '),
        content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
      };
    }
    const security = { none: [], optional: [{}, { bearer: [] }], user: [{ bearer: [] }], player: [{ bearer: [] }], job: [{ jobSecret: [] }] };
    paths[route.path] = {
      ...paths[route.path],
      [route.method]: {
        tags: [route.tag],
        summary: route.summary,
        security: security[route.auth as Auth],
        parameters: [...parameters(route.params, 'path'), ...parameters(route.query, 'query')],
        ...(route.body && {
          requestBody: { required: true, content: { 'application/json': { schema: convert(route.body, 'input') } } },
        }),
        responses,
      },
    };
  }

  components.Error = {
    type: 'object',
    required: ['error'],
    properties: {
      error: {
        type: 'object',
        required: ['code', 'requestId'],
        properties: { code: { type: 'string', enum: Object.keys(ERRORS) }, requestId: { type: 'string' } },
      },
    },
  };

  const document = {
    openapi: '3.1.0',
    info: {
      title: 'Sabitou API',
      version: '1.0.0',
      description: 'JSON is camelCase, IDs are UUIDv7, times are UTC ISO-8601. Clients translate error codes.',
    },
    paths,
    components: {
      securitySchemes: {
        bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        jobSecret: { type: 'apiKey', in: 'header', name: 'x-job-secret' },
      },
      schemas: Object.fromEntries(Object.entries(components).sort(([a], [b]) => a.localeCompare(b))),
    },
  };
  return JSON.parse(JSON.stringify(document).replaceAll('#/$defs/', '#/components/schemas/')) as Json;
}
