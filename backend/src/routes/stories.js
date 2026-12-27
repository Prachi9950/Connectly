import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

const createStorySchema = z.object({
  mediaUrl: z.string().url('A valid media URL is required.'),
  mediaType: z.enum(['image', 'video']).default('image'),
});

// GET /api/stories — Active stories only (not expired)
router.get('/', async (_req, res, next) => {
  try {
    const result = await query(
      `SELECT s.id, s.user_id, s.media_url, s.media_type, s.created_at, s.expires_at,
              u.username, u.avatar_url
       FROM stories s
       INNER JOIN users u ON u.id = s.user_id
       WHERE s.expires_at > NOW()
       ORDER BY s.created_at DESC`
    );
    return res.json({ stories: result.rows });
  } catch (err) {
    return next(err);
  }
});

// POST /api/stories — Auto-expires after 24 hours
router.post('/', requireAuth, async (req, res, next) => {
  try {
    const parsed = createStorySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const result = await query(
      `INSERT INTO stories (user_id, media_url, media_type, expires_at)
       VALUES ($1, $2, $3, NOW() + INTERVAL '24 hours')
       RETURNING id, user_id, media_url, media_type, created_at, expires_at`,
      [req.user.id, parsed.data.mediaUrl, parsed.data.mediaType]
    );

    const userRes = await query(`SELECT username, avatar_url FROM users WHERE id = $1`, [req.user.id]);
    return res.status(201).json({
      story: {
        ...result.rows[0],
        username: userRes.rows[0]?.username,
        avatar_url: userRes.rows[0]?.avatar_url || '',
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `DELETE FROM stories WHERE id = $1 AND user_id = $2 RETURNING id`,
      [req.params.id, req.user.id]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Story not found or not owned by you.' });
    }
    return res.json({ ok: true, id: req.params.id });
  } catch (err) {
    return next(err);
  }
});

export default router;
