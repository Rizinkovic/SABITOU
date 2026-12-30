import { and, eq, ne, sql } from 'drizzle-orm';
import type { Executor, Tx } from '../../db/client.js';
import { courseStats, levelProgress, questions, quizSessions } from '../../db/schema.js';

export const findByClientUuid = async (db: Executor, userId: string, clientUuid: string) =>
  (await db.select().from(quizSessions)
    .where(and(eq(quizSessions.userId, userId), eq(quizSessions.clientUuid, clientUuid))))[0];

export const findById = async (db: Executor, id: string) =>
  (await db.select().from(quizSessions).where(eq(quizSessions.id, id)))[0];

/** Locks the row so that simultaneous submissions are handled one at a time. */
export const lockOwned = async (tx: Tx, userId: string, id: string) =>
  (await tx.select().from(quizSessions)
    .where(and(eq(quizSessions.id, id), eq(quizSessions.userId, userId))).for('update'))[0];

export const cancelActiveQuizzes = (db: Executor, userId: string, exceptId?: string) =>
  db.update(quizSessions).set({ state: 'cancelled' })
    .where(and(
      eq(quizSessions.userId, userId), eq(quizSessions.mode, 'quiz'), eq(quizSessions.state, 'active'),
      exceptId ? ne(quizSessions.id, exceptId) : undefined,
    ));

export const highestLevel = async (db: Executor, userId: string, courseCode: string) =>
  (await db.select().from(levelProgress)
    .where(and(eq(levelProgress.userId, userId), eq(levelProgress.courseCode, courseCode))))[0]?.highestLevel ?? 0;

export const saveLevel = (db: Executor, userId: string, courseCode: string, level: number, now: Date) =>
  db.insert(levelProgress).values({ userId, courseCode, highestLevel: level, updatedAt: now })
    .onConflictDoUpdate({
      target: [levelProgress.userId, levelProgress.courseCode],
      set: { highestLevel: sql`greatest(${levelProgress.highestLevel}, ${level})`, updatedAt: now },
    });

export const addCourseStats = (db: Executor, userId: string, courseCode: string, answered: number, correct: number) =>
  db.insert(courseStats).values({ userId, courseCode, sessions: 1, answered, correct })
    .onConflictDoUpdate({
      target: [courseStats.userId, courseStats.courseCode],
      set: {
        sessions: sql`${courseStats.sessions} + 1`,
        answered: sql`${courseStats.answered} + ${answered}`,
        correct: sql`${courseStats.correct} + ${correct}`,
      },
    });

export const countAnswer = (db: Executor, questionId: string, correct: boolean) =>
  db.update(questions)
    .set({ servedCount: sql`${questions.servedCount} + 1`, correctCount: sql`${questions.correctCount} + ${correct ? 1 : 0}` })
    .where(eq(questions.id, questionId));
