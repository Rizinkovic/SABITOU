import { createDb } from '../db/client.js';
import { seed } from '../db/seed.js';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');
const { db, pool } = createDb(url, 1);
await seed(db);
await pool.end();
console.log('Catalogue and bots seeded.');
