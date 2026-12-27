import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';

const router = Router();

const createPostSchema = z.object({
  mediaUrl: z.string().url('A valid media URL is required.'),
  mediaType: z.enum(['image', 'video']).default('image'),
  caption: z.string().max(2200).default(''),
  locationTag: z.string().trim().max(120).optional().nullable(),
});

const createCommentSchema = z.object({
  body: z.string().trim().min(1, 'Comment cannot be empty.').max(1000),
  parentId: z.string().uuid().optional().nullable(),
});

const updateCommentSchema = z.object({
  body: z.string().trim().min(1, 'Comment cannot be empty.').max(1000),
});

// GET /api/posts — Paginated home feed
router.get('/', optionalAuth, async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 50);
    const offset = Math.max(Number(req.query.offset) || 0, 0);
    const viewerId = req.user?.id || null;

    const result = await query(
      `SELECT p.id, p.user_id, p.media_url, p.media_type, p.caption, p.location_tag, p.shares_count, p.created_at,
              u.username, u.avatar_url,
              (SELECT COUNT(*)::int FROM likes l WHERE l.post_id = p.id) AS likes_count,
              (SELECT COUNT(*)::int FROM comments c WHERE c.post_id = p.id) AS comments_count,
              CASE WHEN $1::uuid IS NULL THEN FALSE
                   ELSE EXISTS (SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = $1::uuid)
              END AS is_liked,
              CASE WHEN $1::uuid IS NULL THEN FALSE
                   ELSE EXISTS (SELECT 1 FROM saved_posts s WHERE s.post_id = p.id AND s.user_id = $1::uuid)
              END AS is_saved,
              CASE WHEN $1::uuid IS NULL THEN FALSE
                   ELSE EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = $1::uuid AND f.following_id = p.user_id)
              END AS is_following
       FROM posts p
       INNER JOIN users u ON u.id = p.user_id
       ORDER BY p.created_at DESC
       LIMIT $2 OFFSET $3`,
      [viewerId, limit, offset]
    );

    return res.json({ posts: result.rows, limit, offset });
  } catch (err) {
    return next(err);
  }
});

// GET /api/posts/saved — Bookmarked posts for current user
router.get('/saved', requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT p.id, p.user_id, p.media_url, p.media_type, p.caption, p.location_tag, p.shares_count, p.created_at,
              u.username, u.avatar_url,
              (SELECT COUNT(*)::int FROM likes l WHERE l.post_id = p.id) AS likes_count,
              (SELECT COUNT(*)::int FROM comments c WHERE c.post_id = p.id) AS comments_count,
              EXISTS (SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = $1) AS is_liked,
              TRUE AS is_saved
       FROM saved_posts sp
       INNER JOIN posts p ON p.id = sp.post_id
       INNER JOIN users u ON u.id = p.user_id
       WHERE sp.user_id = $1
       ORDER BY sp.created_at DESC`,
      [req.user.id]
    );

    return res.json({ posts: result.rows });
  } catch (err) {
    return next(err);
  }
});

// POST /api/posts — Save metadata + Cloudflare R2 public CDN URL
router.post('/', requireAuth, async (req, res, next) => {
  try {
    const parsed = createPostSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const { mediaUrl, mediaType, caption, locationTag } = parsed.data;
    const cleanLocation = locationTag && locationTag.length > 0 ? locationTag : null;

    const result = await query(
      `INSERT INTO posts (user_id, media_url, media_type, caption, location_tag)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, user_id, media_url, media_type, caption, location_tag, created_at`,
      [req.user.id, mediaUrl, mediaType, caption, cleanLocation]
    );

    const userRes = await query(`SELECT username, avatar_url FROM users WHERE id = $1`, [req.user.id]);
    const post = {
      ...result.rows[0],
      username: userRes.rows[0]?.username,
      avatar_url: userRes.rows[0]?.avatar_url || '',
      likes_count: 0,
      comments_count: 0,
      is_liked: false,
      is_saved: false,
      is_following: false,
    };

    return res.status(201).json({ post });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/posts/:id
router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `DELETE FROM posts WHERE id = $1 AND user_id = $2 RETURNING id`,
      [req.params.id, req.user.id]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Post not found or not owned by you.' });
    }
    return res.json({ ok: true, id: req.params.id });
  } catch (err) {
    return next(err);
  }
});

// Like / Unlike
router.post('/:id/like', requireAuth, async (req, res, next) => {
  try {
    await query(
      `INSERT INTO likes (user_id, post_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [req.user.id, req.params.id]
    );
    const count = await query(`SELECT COUNT(*)::int AS likes_count FROM likes WHERE post_id = $1`, [
      req.params.id,
    ]);
    return res.json({ is_liked: true, likes_count: count.rows[0].likes_count });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id/like', requireAuth, async (req, res, next) => {
  try {
    await query(`DELETE FROM likes WHERE user_id = $1 AND post_id = $2`, [req.user.id, req.params.id]);
    const count = await query(`SELECT COUNT(*)::int AS likes_count FROM likes WHERE post_id = $1`, [
      req.params.id,
    ]);
    return res.json({ is_liked: false, likes_count: count.rows[0].likes_count });
  } catch (err) {
    return next(err);
  }
});

// Save / Unsave (Bookmark)
router.post('/:id/save', requireAuth, async (req, res, next) => {
  try {
    await query(
      `INSERT INTO saved_posts (user_id, post_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [req.user.id, req.params.id]
    );
    return res.json({ is_saved: true });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id/save', requireAuth, async (req, res, next) => {
  try {
    await query(`DELETE FROM saved_posts WHERE user_id = $1 AND post_id = $2`, [
      req.user.id,
      req.params.id,
    ]);
    return res.json({ is_saved: false });
  } catch (err) {
    return next(err);
  }
});

// Share counter
router.post('/:id/share', async (req, res, next) => {
  try {
    const result = await query(
      `UPDATE posts SET shares_count = shares_count + 1 WHERE id = $1 RETURNING shares_count`,
      [req.params.id]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Post not found.' });
    }
    return res.json({ shares_count: result.rows[0].shares_count });
  } catch (err) {
    return next(err);
  }
});

// Comments
router.get('/:id/comments', optionalAuth, async (req, res, next) => {
  try {
    const viewerId = req.user?.id || null;
    const result = await query(
      `SELECT c.id, c.post_id, c.user_id, c.parent_id, c.body, c.created_at, c.updated_at,
              u.username, u.avatar_url,
              (SELECT COUNT(*)::int FROM comment_likes cl WHERE cl.comment_id = c.id) AS likes_count,
              CASE WHEN $2::uuid IS NULL THEN FALSE
                   ELSE EXISTS (SELECT 1 FROM comment_likes cl WHERE cl.comment_id = c.id AND cl.user_id = $2::uuid)
              END AS is_liked
       FROM comments c
       INNER JOIN users u ON u.id = c.user_id
       WHERE c.post_id = $1
       ORDER BY c.created_at ASC`,
      [req.params.id, viewerId]
    );
    return res.json({ comments: result.rows });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/comments', requireAuth, async (req, res, next) => {
  try {
    const parsed = createCommentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const result = await query(
      `INSERT INTO comments (post_id, user_id, parent_id, body)
       VALUES ($1, $2, $3, $4)
       RETURNING id, post_id, user_id, parent_id, body, created_at, updated_at`,
      [req.params.id, req.user.id, parsed.data.parentId ?? null, parsed.data.body]
    );
    const userRes = await query(`SELECT username, avatar_url FROM users WHERE id = $1`, [req.user.id]);

    return res.status(201).json({
      comment: {
        ...result.rows[0],
        username: userRes.rows[0]?.username,
        avatar_url: userRes.rows[0]?.avatar_url || '',
        likes_count: 0,
        is_liked: false,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:postId/comments/:commentId', requireAuth, async (req, res, next) => {
  try {
    const parsed = updateCommentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const result = await query(
      `UPDATE comments
       SET body = $1, updated_at = NOW()
       WHERE id = $2 AND post_id = $3 AND user_id = $4
       RETURNING id, post_id, user_id, parent_id, body, created_at, updated_at`,
      [parsed.data.body, req.params.commentId, req.params.postId, req.user.id]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Comment not found or not owned by you.' });
    }
    return res.json({ comment: result.rows[0] });
  } catch (err) {
    return next(err);
  }
});

router.post('/:postId/comments/:commentId/like', requireAuth, async (req, res, next) => {
  try {
    await query(
      `INSERT INTO comment_likes (user_id, comment_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [req.user.id, req.params.commentId]
    );
    const count = await query(
      `SELECT COUNT(*)::int AS likes_count FROM comment_likes WHERE comment_id = $1`,
      [req.params.commentId]
    );
    return res.json({ is_liked: true, likes_count: count.rows[0].likes_count });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:postId/comments/:commentId/like', requireAuth, async (req, res, next) => {
  try {
    await query(
      `DELETE FROM comment_likes WHERE user_id = $1 AND comment_id = $2`,
      [req.user.id, req.params.commentId]
    );
    const count = await query(
      `SELECT COUNT(*)::int AS likes_count FROM comment_likes WHERE comment_id = $1`,
      [req.params.commentId]
    );
    return res.json({ is_liked: false, likes_count: count.rows[0].likes_count });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:postId/comments/:commentId', requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `DELETE FROM comments WHERE id = $1 AND post_id = $2 AND user_id = $3 RETURNING id`,
      [req.params.commentId, req.params.postId, req.user.id]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Comment not found or not owned by you.' });
    }
    return res.json({ ok: true, id: req.params.commentId });
  } catch (err) {
    return next(err);
  }
});

export default router;
