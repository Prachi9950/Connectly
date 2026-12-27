import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { apiLimiter } from './middleware/rateLimit.js';
import healthRouter from './routes/health.js';
import authRouter from './routes/auth.js';
import mediaRouter from './routes/media.js';
import postsRouter from './routes/posts.js';
import storiesRouter from './routes/stories.js';
import usersRouter from './routes/users.js';

const app = express();

// Trust single reverse proxy (Nginx / Cloudflare / Caddy on OCI) so IP rate limiting works properly
app.set('trust proxy', 1);

app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || env.corsOrigins.includes(origin) || env.corsOrigins.includes('*')) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);
app.use(express.json({ limit: '1mb' }));

// Global rate limit: 60 requests / minute per IP
app.use('/api', apiLimiter);

// Routes
app.use('/api/health', healthRouter);
app.use('/api/auth', authRouter);
app.use('/api/media', mediaRouter);
app.use('/api/posts', postsRouter);
app.use('/api/stories', storiesRouter);
app.use('/api/users', usersRouter);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
});

// Centralized error handler
app.use((err, _req, res, _next) => {
  console.error('[api:error]', err.message);
  const status = err.statusCode || (err.message?.includes('CORS') ? 403 : 500);
  res.status(status).json({
    error: env.nodeEnv === 'production' && status === 500 ? 'Internal server error.' : err.message,
  });
});

export default app;
