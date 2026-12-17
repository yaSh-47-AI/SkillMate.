import http from 'node:http';
import { env } from './config/env.js';
import { pool, testDbConnection } from './config/db.js';
import { ensureFeedTables } from './db/ensureFeedTables.js';
import { ensureDiscordTables } from './db/ensureDiscordTables.js';
import { ensureCallTables } from './db/ensureCallTables.js';
import { createApp } from './app.js';
import { attachSocketServer } from './sockets/index.js';

async function bootstrap() {
  try {
    const dbNow = await testDbConnection();
    console.log(`[PostgreSQL] Connected (${new Date(dbNow).toISOString()})`);
    await ensureFeedTables();
    await ensureDiscordTables();
    await ensureCallTables();
    console.log('[PostgreSQL] Feed, Discord community & calling tables verified');
  } catch (err) {
    console.error('[PostgreSQL] Failed to connect at startup:', err.message);
    process.exit(1);
  }

  const app = createApp();
  const server = http.createServer(app);
  const io = attachSocketServer(server);
  app.set('io', io);

  server.listen(env.PORT, () => {
    console.log(
      `[SkillMate API] Listening on http://localhost:${env.PORT} (${env.NODE_ENV})`
    );
  });

  const shutdown = async (signal) => {
    console.log(`\n[SkillMate API] Received ${signal}, shutting down gracefully...`);
    io.close();
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap();
