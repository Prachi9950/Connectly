import app from './app.js';
import { env, validateCriticalEnv } from './config/env.js';
import { pool, query } from './config/db.js';

validateCriticalEnv();

// Support Zoho Catalyst AppSail dynamic listen port
const PORT = Number(process.env.X_ZOHO_CATALYST_LISTEN_PORT || process.env.PORT) || 5000;

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`[connectly-api] Listening on http://0.0.0.0:${PORT} (${env.nodeEnv})`);
});

// Lightweight hourly cleanup of expired 24-hour stories (zero extra worker container needed)
const STORY_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
const cleanupTimer = setInterval(async () => {
  try {
    const res = await query(`DELETE FROM stories WHERE expires_at <= NOW()`);
    if (res.rowCount > 0) {
      console.log(`[stories] Cleaned up ${res.rowCount} expired stories.`);
    }
  } catch (err) {
    console.warn('[stories] Cleanup skipped:', err.message);
  }
}, STORY_CLEANUP_INTERVAL_MS);
cleanupTimer.unref();

async function shutdown(signal) {
  console.log(`[connectly-api] Received ${signal}, shutting down gracefully...`);
  clearInterval(cleanupTimer);
  server.close(async () => {
    await pool.end().catch(() => {});
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
