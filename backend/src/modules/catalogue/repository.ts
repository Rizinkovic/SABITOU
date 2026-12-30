import { and, asc, eq, inArray, or, sql } from 'drizzle-orm';
import type { Executor } from '../../db/client.js';
import { courses, domains, facts, levelProgress, userCourses, users } from '../../db/schema.js';

export const listDomains = (db: Executor) => db.select().from(domains).orderBy(asc(domains.sort));

export const listActiveCourses = (db: Executor) =>
  db.select().from(courses).where(eq(courses.status, 'active')).orderBy(asc(courses.sort), asc(courses.code));

export const randomFacts = (db: Executor, count: number) =>
  db.select().from(facts).where(eq(facts.active, true)).orderBy(sql`random()`).limit(count);

export const progressOf = (db: Executor, userId: string) =>
  db.select({ courseCode: levelProgress.courseCode, highestLevel: levelProgress.highestLevel })
    .from(levelProgress).where(eq(levelProgress.userId, userId)).orderBy(asc(levelProgress.courseCode));

/** A player may play the courses of their domain and their additional courses. */
export async function canPlayCourse(db: Executor, userId: string, courseCode: string): Promise<boolean> {
  const [row] = await db.select({ code: courses.code }).from(courses)
    .where(and(
      eq(courses.code, courseCode),
      eq(courses.status, 'active'),
      or(
        inArray(courses.domainCode, db.select({ code: users.domainCode }).from(users).where(eq(users.id, userId))),
        inArray(courses.code, db.select({ code: userCourses.courseCode }).from(userCourses).where(eq(userCourses.userId, userId))),
      ),
    ));
  return row !== undefined;
}
