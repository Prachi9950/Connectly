import rateLimit from 'express-rate-limit';

// 60 requests / minute per IP across all API routes
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many requests from this IP. Please try again in a minute.',
  },
});
