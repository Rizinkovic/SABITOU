import { writeFileSync } from 'node:fs';
import { stringify } from 'yaml';
import { openApiDocument } from '../core/openapi.js';
import { ROUTES } from '../routes.js';

const target = new URL('../../../docs/openapi.yaml', import.meta.url);
writeFileSync(target, stringify(openApiDocument(ROUTES), { aliasDuplicateObjects: false, lineWidth: 100 }));
console.log('docs/openapi.yaml written.');
