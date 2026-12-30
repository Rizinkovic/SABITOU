import type { AnyRoute } from './core/http.js';
import { authRoutes } from './modules/auth/routes.js';
import { catalogueRoutes } from './modules/catalogue/routes.js';
import { chatRoutes } from './modules/chat/routes.js';
import { competitionRoutes } from './modules/competition/routes.js';
import { integrityRoutes } from './modules/integrity/routes.js';
import { jobRoutes } from './modules/jobs/routes.js';
import { leagueRoutes } from './modules/leagues/routes.js';
import { matchRoutes } from './modules/matches/routes.js';
import { quizRoutes } from './modules/quiz/routes.js';
import { socialRoutes } from './modules/social/routes.js';
import { userRoutes } from './modules/users/routes.js';

export const ROUTES: AnyRoute[] = [
  ...authRoutes, ...userRoutes, ...catalogueRoutes, ...quizRoutes, ...competitionRoutes, ...matchRoutes,
  ...socialRoutes, ...chatRoutes, ...leagueRoutes, ...integrityRoutes, ...jobRoutes,
];
