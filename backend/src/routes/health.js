import { Router } from 'express';
import { checkDbHealth } from '../config/db.js';
import { isR2Configured } from '../config/r2.js';

const router = Router();

// Used by OCI Monitoring and UptimeRobot 24/7 health checks
router.get('/', async (_req, res) => {
  const db = await checkDbHealth();
  const healthy = db.ok;

  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ok' : 'degraded',
    service: 'connectly-api',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
    checks: {
      postgres: db,
      r2Configured: isR2Configured(),
    },
  });
});

export default router;
