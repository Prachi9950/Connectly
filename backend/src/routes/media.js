import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { createPresignedPutUrl, isR2Configured } from '../config/r2.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

const ALLOWED_TYPES = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};

const presignSchema = z.object({
  contentType: z.string().refine((val) => val in ALLOWED_TYPES, {
    message: 'Unsupported media type. Allowed: WebP, JPEG, PNG, MP4, WebM.',
  }),
  folder: z.enum(['posts', 'stories', 'avatars']).default('posts'),
  fileSizeBytes: z.number().int().positive().max(25 * 1024 * 1024).optional(),
});

/**
 * POST /api/media/presign
 * Issues a temporary 5-minute presigned PUT URL for direct browser-to-Cloudflare R2 upload.
 * Zero heavy file bytes ever pass through this Node.js server.
 */
router.post('/presign', requireAuth, async (req, res, next) => {
  try {
    const parsed = presignSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    if (!isR2Configured()) {
      return res.status(503).json({
        error: 'Cloudflare R2 storage is not configured on this server. Set R2_* env variables.',
      });
    }

    const { contentType, folder } = parsed.data;
    const ext = ALLOWED_TYPES[contentType];
    const timestamp = Date.now();
    const randomId = crypto.randomBytes(12).toString('hex');
    const key = `${folder}/${req.user.id}/${timestamp}-${randomId}.${ext}`;

    const presigned = await createPresignedPutUrl({ key, contentType });

    return res.json({
      ...presigned,
      method: 'PUT',
      headers: {
        'Content-Type': contentType,
      },
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
