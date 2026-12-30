import { loadConfig } from '../../core/config.js';
import type { Ctx } from '../../core/context.js';
import { AVATAR_COUNT, BIO_MAX_LENGTH, COLOR_COUNT } from '../users/limits.js';
import * as repo from './repository.js';

export async function bootstrap(ctx: Ctx, userId: string | undefined) {
  const config = await loadConfig(ctx.db);
  const [domainRows, courseRows, factRows, progressRows] = await Promise.all([
    repo.listDomains(ctx.db),
    repo.listActiveCourses(ctx.db),
    repo.randomFacts(ctx.db, 10),
    userId ? repo.progressOf(ctx.db, userId) : [],
  ]);
  const { levels, account } = config;
  return {
    serverNow: ctx.now().toISOString(),
    app: config.app,
    rules: {
      pointsTiers: levels.pointsTiers,
      questionsEarly: levels.questionsEarly,
      questionsStandard: levels.questionsStandard,
      standardFromLevel: levels.standardFromLevel,
      passPercent: levels.passPercent,
      masterLevel: levels.master,
      leagueThresholds: config.leagueThresholds,
      maxAdditionalCourses: account.maxAdditionalCourses,
      minAge: account.minAge,
      adultAge: account.adultAge,
      usernameChangeDays: account.usernameChangeDays,
      chatMaxLength: config.chat.maxLength,
      bioMaxLength: BIO_MAX_LENGTH,
      avatarCount: AVATAR_COUNT,
      colorCount: COLOR_COUNT,
      legalVersion: account.legalVersion,
    },
    domains: domainRows.map((d) => ({ code: d.code, name: { en: d.nameEn, fr: d.nameFr } })),
    courses: courseRows.map((c) => ({
      code: c.code, domainCode: c.domainCode, isAdditional: c.isAdditional, name: { en: c.nameEn, fr: c.nameFr },
    })),
    facts: factRows.map((f) => ({ en: f.textEn, fr: f.textFr })),
    progress: progressRows,
  };
}
