import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../src/config/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function initSchema() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = await fs.readFile(schemaPath, 'utf8');
  console.log('[DB Init] Applying schema.sql...');
  await pool.query(sql);
  console.log('[DB Init] Schema applied successfully.');
}

initSchema()
  .catch((err) => {
    console.error('[DB Init] Failed to apply schema:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
