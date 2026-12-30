import { eq, sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import { loadConfig } from '../core/config.js';
import { randomInt, type Random } from '../core/random.js';
import { leagueFor } from '../domain/rules.js';
import { AVATAR_COUNT, COLOR_COUNT } from '../modules/users/limits.js';
import type { Db } from './client.js';
import { botProfiles, courseBlueprints, courses, domains, facts, users, userTotals } from './schema.js';
import { ADDITIONAL_COURSES, BOT_NAMES, COURSES, DOMAINS, FACTS } from './seed-data.js';

export const BOTS_PER_LEAGUE = 25;

/** Skill by league: accuracy, answer delay range in ms, and the most stars earned in a week. */
const PROFILES = [
  { accuracy: [40, 55], delay: [3000, 9000], cap: [20, 60] },
  { accuracy: [50, 65], delay: [2800, 8500], cap: [30, 80] },
  { accuracy: [60, 72], delay: [2500, 8000], cap: [40, 100] },
  { accuracy: [68, 80], delay: [2200, 7500], cap: [50, 120] },
  { accuracy: [75, 87], delay: [2000, 7000], cap: [60, 140] },
] as const;

async function seedCatalogue(db: Db): Promise<void> {
  await db.insert(domains)
    .values(DOMAINS.map(([code, nameEn, nameFr], sort) => ({ code, nameEn, nameFr, sort })))
    .onConflictDoNothing();
  await db.insert(courses).values(COURSES.map(([code, domainCode, nameEn, nameFr], index) => ({
    code, domainCode, nameEn, nameFr, status: 'active' as const,
    isAdditional: ADDITIONAL_COURSES.includes(code),
    sort: ADDITIONAL_COURSES.includes(code) ? ADDITIONAL_COURSES.indexOf(code) : ADDITIONAL_COURSES.length + index,
  }))).onConflictDoNothing();
  // Every band starts from the course's topics; the band itself sets the depth. Admins refine them.
  await db.insert(courseBlueprints)
    .values(COURSES.flatMap(([courseCode, , , , topics]) =>
      [1, 2, 3, 4, 5, 6].map((band) => ({ courseCode, band, topics: topics.split('; ') }))))
    .onConflictDoNothing();
  await db.insert(facts).values(FACTS.map(([textEn, textFr]) => ({ id: uuidv7(), textEn, textFr }))).onConflictDoNothing();
}

async function seedBots(db: Db, random: Random): Promise<void> {
  const config = await loadConfig(db);
  const between = ([min, max]: readonly [number, number]) => randomInt(random, min, max);
  const [{ existing }] = await db.select({ existing: sql<number>`count(*)::int` })
    .from(users).where(eq(users.isBot, true)) as [{ existing: number }];

  for (let index = existing; index < BOTS_PER_LEAGUE * PROFILES.length; index++) {
    const league = Math.floor(index / BOTS_PER_LEAGUE);
    const profile = PROFILES[league]!;
    const id = uuidv7();
    const name = BOT_NAMES[index % BOT_NAMES.length]!;
    const floor = config.leagueThresholds[league]!;
    const ceiling = config.leagueThresholds[league + 1] ?? floor + 4000;
    const stars = floor + randomInt(random, 0, Math.floor((ceiling - floor) / 2));
    const domainCode = DOMAINS[index % DOMAINS.length]![0];
    await db.transaction(async (tx) => {
      await tx.insert(users).values({
        id, name, username: `${name}_${100 + index}`, email: `bot${index}@bot.sabitou.invalid`, isBot: true,
        status: 'active', domainCode, language: random() < 0.6 ? 'fr' : 'en',
        avatarId: randomInt(random, 1, AVATAR_COUNT), colorId: randomInt(random, 1, COLOR_COUNT),
      });
      await tx.insert(userTotals).values({ userId: id, domainCode, stars, league: leagueFor(config, stars) });
      await tx.insert(botProfiles).values({
        userId: id, accuracy: between(profile.accuracy), minDelayMs: profile.delay[0], maxDelayMs: profile.delay[1],
        weeklyStarCap: between(profile.cap),
      });
    });
  }
}

/** Safe to run again: existing rows, including edited ones, are left alone. */
export async function seed(db: Db, random: Random = Math.random): Promise<void> {
  await seedCatalogue(db);
  await seedBots(db, random);
}
