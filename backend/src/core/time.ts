/** Game days and weeks follow Africa/Douala, which is UTC+01:00 all year (no daylight saving). */
const DOUALA_OFFSET_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;
export const HOUR_MS = 60 * 60 * 1000;

export const doualaDate = (at: Date): string => new Date(at.getTime() + DOUALA_OFFSET_MS).toISOString().slice(0, 10);

export const startOfDoualaDay = (day: string): Date => new Date(`${day}T00:00:00+01:00`);

export const doualaHour = (at: Date): number => new Date(at.getTime() + DOUALA_OFFSET_MS).getUTCHours();

/** Monday of the Douala week containing `at`, as YYYY-MM-DD. */
export function weekStartOf(at: Date): string {
  const local = new Date(at.getTime() + DOUALA_OFFSET_MS);
  const sinceMonday = (local.getUTCDay() + 6) % 7;
  return new Date(local.getTime() - sinceMonday * DAY_MS).toISOString().slice(0, 10);
}

export const addDays = (day: string, days: number): string =>
  new Date(new Date(`${day}T00:00:00Z`).getTime() + days * DAY_MS).toISOString().slice(0, 10);

export function ageOn(birthDate: string, at: Date): number {
  const today = doualaDate(at);
  const years = Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return today.slice(5) < birthDate.slice(5) ? years - 1 : years;
}
