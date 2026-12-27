import { Router } from 'express';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { query } from '../config/db.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { verifyTurnstile } from '../middleware/turnstile.js';

const router = Router();
const BCRYPT_ROUNDS = 12;

const signupSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters.')
    .max(30, 'Username must be 30 characters or fewer.')
    .regex(/^[a-zA-Z0-9._]+$/, 'Use letters, numbers, dots, or underscores only.'),
  email: z.string().trim().email('Please enter a valid email address.').max(255),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(128),
  turnstileToken: z.string().optional(),
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Email or username is required.'),
  password: z.string().min(1, 'Password is required.'),
  turnstileToken: z.string().optional(),
});

const PUBLIC_USER_COLS = 'id, username, email, bio, avatar_url, is_verified, created_at';

// POST /api/auth/signup — Simple 1-step signup (hashed password + instant JWT)
router.post('/signup', verifyTurnstile, async (req, res, next) => {
  try {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const { username, email, password } = parsed.data;
    const normalizedEmail = email.toLowerCase();

    const existing = await query(
      `SELECT id FROM users WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($2) LIMIT 1`,
      [username, normalizedEmail]
    );
    if (existing.rowCount > 0) {
      return res.status(409).json({ error: 'An account with that username or email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const result = await query(
      `INSERT INTO users (username, email, password_hash, is_verified)
       VALUES ($1, $2, $3, TRUE)
       RETURNING ${PUBLIC_USER_COLS}`,
      [username, normalizedEmail, passwordHash]
    );

    const user = result.rows[0];
    const token = signToken(user);

    return res.status(201).json({ token, user });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'An account with that username or email already exists.' });
    }
    return next(err);
  }
});

// POST /api/auth/login — Checks exact username/email and bcrypt password hash
router.post('/login', verifyTurnstile, async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const { identifier, password } = parsed.data;
    const result = await query(
      `SELECT id, username, email, password_hash, bio, avatar_url, is_verified, created_at
       FROM users
       WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($1)
       LIMIT 1`,
      [identifier]
    );

    if (result.rowCount === 0) {
      return res.status(401).json({ error: 'No account found with that username or email.' });
    }

    const record = result.rows[0];
    const isMatch = await bcrypt.compare(password, record.password_hash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Incorrect password. Please try again.' });
    }

    const { password_hash: _removed, ...user } = record;
    const token = signToken(user);

    return res.json({ token, user });
  } catch (err) {
    return next(err);
  }
});

router.post('/logout', (_req, res) => {
  return res.json({ ok: true, message: 'Logged out successfully.' });
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT u.${PUBLIC_USER_COLS.replaceAll(', ', ', u.')},
              (SELECT COUNT(*)::int FROM posts p WHERE p.user_id = u.id) AS posts_count,
              (SELECT COUNT(*)::int FROM follows f WHERE f.following_id = u.id) AS followers_count,
              (SELECT COUNT(*)::int FROM follows f WHERE f.follower_id = u.id) AS following_count
       FROM users u
       WHERE u.id = $1`,
      [req.user.id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    return res.json({ user: result.rows[0] });
  } catch (err) {
    return next(err);
  }
});

export default router;
