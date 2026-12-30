import { sql } from 'drizzle-orm';
import type { GameConfig } from '../../core/config.js';
import type { Ctx } from '../../core/context.js';
import { DAY_MS } from '../../core/time.js';
import { bandOf } from '../../domain/rules.js';
import { generateBatch, type Slot } from './generator.js';

/** A slot this empty is urgent: it may use the reserved quota. */
const URGENT_BELOW = 20;
const LOOKAHEAD_LEVELS = 5;
const ACTIVE_WINDOW_DAYS = 14;

/** Slots below target: those active players are about to reach first, then the emptiest, lowest bands first. */
export async function neededSlots(ctx: Ctx, config: GameConfig): Promise<Slot[]> {
  const since = new Date(ctx.now().getTime() - ACTIVE_WINDOW_DAYS * DAY_MS).toISOString();
  const [stock, frontier] = await Promise.all([
    ctx.db.execute<{ course_code: string; band: number; stock: number }>(sql`
      select b.course_code, b.band, count(q.id)::int as stock
      from course_blueprints b
      join courses c on c.code = b.course_code and c.status = 'active'
      left join questions q on q.course_code = b.course_code and q.band = b.band
        and q.status in ('active', 'pending_review')
      group by b.course_code, b.band`),
    ctx.db.execute<{ course_code: string; level: number }>(sql`
      select p.course_code, max(p.highest_level)::int as level
      from level_progress p join users u on u.id = p.user_id and not u.is_bot
      where p.updated_at >= ${since} group by p.course_code`),
  ]);
  const reaching = new Map(frontier.rows.map((r) => [r.course_code, bandOf(r.level + LOOKAHEAD_LEVELS)]));
  return stock.rows
    .map((row) => ({ ...row, target: config.questionBank.stockTargets[row.band - 1]! }))
    .filter((row) => row.stock < row.target)
    .map((row) => ({
      courseCode: row.course_code,
      band: row.band,
      urgent: row.stock < URGENT_BELOW && (row.band === 1 || reaching.get(row.course_code) === row.band),
      fill: row.stock / row.target,
    }))
    .sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.band - b.band || a.fill - b.fill);
}

export async function refillStock(ctx: Ctx, config: GameConfig, batches = config.questionBank.batchesPerRun) {
  const report = { accepted: 0, rejected: 0, batches: 0, stopped: undefined as string | undefined };
  for (const slot of (await neededSlots(ctx, config)).slice(0, batches)) {
    const result = await generateBatch(ctx, config, slot);
    report.accepted += result.accepted;
    report.rejected += result.rejected;
    report.stopped = result.stopped;
    if (result.stopped) break;
    report.batches++;
  }
  return report;
}
