/**
 * Fills the question bank before launch: runs batches until the targets are met or the day's
 * quota is used. Run it once a day. Usage: npm run seed:questions -- [maximum batches]
 */
import { setTimeout as sleep } from 'node:timers/promises';
import { createContext } from '../context.js';
import { loadConfig } from '../core/config.js';
import { generateBatch } from '../modules/questions/generator.js';
import { neededSlots } from '../modules/questions/stock.js';

/** Keeps within the free tier's tokens-per-minute limit. */
const PAUSE_MS = 45_000;

const maxBatches = Number(process.argv[2] ?? 500);
const { ctx, pool } = createContext();
const config = await loadConfig(ctx.db);
let accepted = 0;
let failures = 0;

for (let batch = 0; batch < maxBatches && failures < 5; batch++) {
  // The emptiest slot is looked up again each time, so no course is left behind.
  const [slot] = await neededSlots(ctx, config);
  if (!slot) break;
  try {
    const report = await generateBatch(ctx, config, { ...slot, urgent: true });
    accepted += report.accepted;
    // A short provider pause clears on its own; a spent daily quota stops the run after a few tries.
    failures = report.stopped ? failures + 1 : 0;
    ctx.log.info({ course: slot.courseCode, band: slot.band, ...report, total: accepted }, 'batch done');
  } catch (error) {
    failures++;
    ctx.log.warn({ course: slot.courseCode, error: (error as Error).message }, 'batch failed');
  }
  await sleep(PAUSE_MS);
}

ctx.log.info({ accepted }, 'seeding finished for now');
await pool.end();
