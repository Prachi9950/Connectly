import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';

const router = Router();

const updateProfileSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(30)
    .regex(/^[a-zA-Z0-9._]+$/, 'Invalid username format.')
    .optional(),
  bio: z.string().max(300).optional(),
  avatarUrl: z.string().url().or(z.literal('')).optional(),
});

// GET /api/users/search?q=... — Fast GIN trigram search
router.get('/search', optionalAuth, async (req, res, next) => {
  try {
    const term = String(req.query.q || '').trim();
    const viewerId = req.user?.id || null;

    if (!term) {
      const suggestions = await query(
        `SELECT u.id, u.username, u.bio, u.avatar_url,
                (SELECT COUNT(*)::int FROM follows f WHERE f.following_id = u.id) AS followers_count,
                CASE WHEN $1::uuid IS NULL THEN FALSE
                     ELSE EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = $1::uuid AND f.following_id = u.id)
                END AS is_following
         FROM users u
         ORDER BY followers_count DESC, u.created_at DESC
         LIMIT 12`,
        [viewerId]
      );
      return res.json({ users: suggestions.rows });
    }

    const result = await query(
      `SELECT u.id, u.username, u.bio, u.avatar_url,
              (SELECT COUNT(*)::int FROM follows f WHERE f.following_id = u.id) AS followers_count,
              CASE WHEN $2::uuid IS NULL THEN FALSE
                   ELSE EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = $2::uuid AND f.following_id = u.id)
              END AS is_following
       FROM users u
       WHERE u.username ILIKE $1 OR u.bio ILIKE $1
       ORDER BY similarity(u.username, $3) DESC, followers_count DESC
       LIMIT 20`,
      [`%${term}%`, viewerId, term]
    );

    return res.json({ users: result.rows });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/users/me — Update current user profile
router.patch('/me', requireAuth, async (req, res, next) => {
  try {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const { username, bio, avatarUrl } = parsed.data;
    const result = await query(
      `UPDATE users
       SET username   = COALESCE($1, username),
           bio        = COALESCE($2, bio),
           avatar_url = COALESCE($3, avatar_url)
       WHERE id = $4
       RETURNING id, username, email, bio, avatar_url, created_at`,
      [username ?? null, bio ?? null, avatarUrl ?? null, req.user.id]
    );

    return res.json({ user: result.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'That username is already taken.' });
    }
    return next(err);
  }
});

// GET /api/users/:username — Profile + counts + posts
router.get('/:username', optionalAuth, async (req, res, next) => {
  try {
    const viewerId = req.user?.id || null;
    const userRes = await query(
      `SELECT u.id, u.username, u.bio, u.avatar_url, u.created_at,
              (SELECT COUNT(*)::int FROM posts p WHERE p.user_id = u.id) AS posts_count,
              (SELECT COUNT(*)::int FROM follows f WHERE f.following_id = u.id) AS followers_count,
              (SELECT COUNT(*)::int FROM follows f WHERE f.follower_id = u.id) AS following_count,
              CASE WHEN $2::uuid IS NULL THEN FALSE
                   ELSE EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = $2::uuid AND f.following_id = u.id)
              END AS is_following
       FROM users u
       WHERE LOWER(u.username) = LOWER($1)
       LIMIT 1`,
      [req.params.username, viewerId]
    );

    if (userRes.rowCount === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const profile = userRes.rows[0];
    const postsRes = await query(
      `SELECT p.id, p.user_id, p.media_url, p.media_type, p.caption, p.location_tag, p.created_at,
              (SELECT COUNT(*)::int FROM likes l WHERE l.post_id = p.id) AS likes_count,
              (SELECT COUNT(*)::int FROM comments c WHERE c.post_id = p.id) AS comments_count,
              CASE WHEN $2::uuid IS NULL THEN FALSE
                   ELSE EXISTS (SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = $2::uuid)
              END AS is_liked,
              CASE WHEN $2::uuid IS NULL THEN FALSE
                   ELSE EXISTS (SELECT 1 FROM saved_posts s WHERE s.post_id = p.id AND s.user_id = $2::uuid)
              END AS is_saved
       FROM posts p
       WHERE p.user_id = $1
       ORDER BY p.created_at DESC`,
      [profile.id, viewerId]
    );

    return res.json({ user: profile, posts: postsRes.rows });
  } catch (err) {
    return next(err);
  }
});

// Follow / Unfollow
router.post('/:username/follow', requireAuth, async (req, res, next) => {
  try {
    const targetRes = await query(
      `SELECT id FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1`,
      [req.params.username]
    );
    if (targetRes.rowCount === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const targetId = targetRes.rows[0].id;
    if (targetId === req.user.id) {
      return res.status(400).json({ error: 'You cannot follow yourself.' });
    }

    await query(
      `INSERT INTO follows (follower_id, following_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [req.user.id, targetId]
    );

    const count = await query(
      `SELECT COUNT(*)::int AS followers_count FROM follows WHERE following_id = $1`,
      [targetId]
    );
    return res.json({ is_following: true, followers_count: count.rows[0].followers_count });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:username/follow', requireAuth, async (req, res, next) => {
  try {
    const targetRes = await query(
      `SELECT id FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1`,
      [req.params.username]
    );
    if (targetRes.rowCount === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const targetId = targetRes.rows[0].id;
    await query(`DELETE FROM follows WHERE follower_id = $1 AND following_id = $2`, [
      req.user.id,
      targetId,
    ]);

    const count = await query(
      `SELECT COUNT(*)::int AS followers_count FROM follows WHERE following_id = $1`,
      [targetId]
    );
    return res.json({ is_following: false, followers_count: count.rows[0].followers_count });
  } catch (err) {
    return next(err);
  }
});

// Followers list
router.get('/:username/followers', optionalAuth, async (req, res, next) => {
  try {
    const viewerId = req.user?.id || null;
    const result = await query(
      `SELECT u.id, u.username, u.bio, u.avatar_url,
              CASE WHEN $2::uuid IS NULL THEN FALSE
                   ELSE EXISTS (SELECT 1 FROM follows f2 WHERE f2.follower_id = $2::uuid AND f2.following_id = u.id)
              END AS is_following
       FROM follows f
       INNER JOIN users target ON target.id = f.following_id
       INNER JOIN users u ON u.id = f.follower_id
       WHERE LOWER(target.username) = LOWER($1)
       ORDER BY f.created_at DESC`,
      [req.params.username, viewerId]
    );
    return res.json({ users: result.rows });
  } catch (err) {
    return next(err);
  }
});

// Following list
router.get('/:username/following', optionalAuth, async (req, res, next) => {
  try {
    const viewerId = req.user?.id || null;
    const result = await query(
      `SELECT u.id, u.username, u.bio, u.avatar_url,
              CASE WHEN $2::uuid IS NULL THEN FALSE
                   ELSE EXISTS (SELECT 1 FROM follows f2 WHERE f2.follower_id = $2::uuid AND f2.following_id = u.id)
              END AS is_following
       FROM follows f
       INNER JOIN users source ON source.id = f.follower_id
       INNER JOIN users u ON u.id = f.following_id
       WHERE LOWER(source.username) = LOWER($1)
       ORDER BY f.created_at DESC`,
      [req.params.username, viewerId]
    );
    return res.json({ users: result.rows });
  } catch (err) {
    return next(err);
  }
});

export default router;
