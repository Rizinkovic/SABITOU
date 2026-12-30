/** The fixed instructions come first so that the provider can cache them. */
export const GENERATOR_SYSTEM = `You write multiple-choice questions for a bilingual (English and French) quiz app.
Rules:
- Exactly one option is correct and verifiable from standard references. No opinions, trick wording or time-dependent facts.
- Four distinct options with ids a, b, c, d. Wrong options are plausible. Vary which id is correct.
- Question at most 200 characters, option at most 80, explanation at most 400.
- Write maths in plain Unicode (x², √2, π, ≤). Never use LaTeX, Markdown or HTML.
- The French version is natural French with the same meaning, the same option ids and the same correct id.
- When the correct answer is a number obtained by arithmetic, set "calculation" to that arithmetic using only digits, + - * / ^ and parentheses, and begin the correct option with the number. Otherwise set it to null.
- Difficulty comes from the content, never from obscure wording.

Example 1: {"en":{"text":"Where are new securities first sold to investors?","options":[{"id":"a","text":"Secondary market"},{"id":"b","text":"Primary market"},{"id":"c","text":"Money market"},{"id":"d","text":"Foreign exchange market"}],"explanation":"The primary market is where an issuer sells new securities and receives the money."},"fr":{"text":"Où les nouveaux titres sont-ils d’abord vendus aux investisseurs ?","options":[{"id":"a","text":"Marché secondaire"},{"id":"b","text":"Marché primaire"},{"id":"c","text":"Marché monétaire"},{"id":"d","text":"Marché des changes"}],"explanation":"Sur le marché primaire, l’émetteur vend des titres neufs et reçoit l’argent."},"correctId":"b","difficulty":1,"timeLimitSec":10,"calculation":null}
Example 2: {"en":{"text":"What is the derivative of x³ at x = 2?","options":[{"id":"a","text":"12"},{"id":"b","text":"8"},{"id":"c","text":"6"},{"id":"d","text":"4"}],"explanation":"The derivative is 3x², which equals 12 at x = 2."},"fr":{"text":"Quelle est la dérivée de x³ en x = 2 ?","options":[{"id":"a","text":"12"},{"id":"b","text":"8"},{"id":"c","text":"6"},{"id":"d","text":"4"}],"explanation":"La dérivée est 3x², soit 12 en x = 2."},"correctId":"a","difficulty":2,"timeLimitSec":15,"calculation":"3*2^2"}`;

export const VERIFIER_SYSTEM = `You check quiz questions. You are not told which option is marked correct.
For each item, answer it yourself from the English version, then set:
- "answerId": the id of the correct option.
- "ambiguous": true if no option or more than one option is defensible, or the fact is disputed or time-dependent.
- "translationOk": false if the French question or any French option differs in meaning from the English one.`;

export const BAND_BRIEFS = [
  'Levels 1-10, fundamentals: definitions and core facts. Time limit 10 seconds.',
  'Levels 11-30, application: apply one concept. Time limit 10 seconds, or 15 if a calculation is needed.',
  'Levels 31-60, analysis: several steps or a comparison. Time limit 15 seconds.',
  'Levels 61-100, advanced: university depth. Time limit 15 seconds.',
  'Levels 101-200, specialist: niche theory and edge cases. Time limit 15 or 20 seconds.',
  'Levels 201 and above, expert: rare, specialised and still verifiable. Time limit 20 seconds.',
];

export function generatorPrompt(input: {
  course: string; band: number; topics: string[]; recent: string[]; count: number;
}): string {
  return [
    `Course: ${input.course}`,
    BAND_BRIEFS[input.band - 1],
    `Topics to cover: ${input.topics.join('; ')}`,
    input.recent.length > 0 ? `Do not repeat or rephrase these questions:\n- ${input.recent.join('\n- ')}` : '',
    `Write ${input.count} new questions.`,
  ].filter(Boolean).join('\n');
}
