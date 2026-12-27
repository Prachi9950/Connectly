import { env } from '../config/env.js';

/**
 * Optional Cloudflare Turnstile CAPTCHA verification middleware.
 * When TURNSTILE_SECRET_KEY is not configured, acts as a pass-through placeholder
 * so local development works seamlessly without external keys.
 */
export async function verifyTurnstile(req, res, next) {
  if (!env.turnstileSecretKey) {
    return next();
  }

  const token = req.body?.turnstileToken;
  if (!token || typeof token !== 'string') {
    return res.status(400).json({ error: 'CAPTCHA verification token is required.' });
  }

  try {
    const formData = new URLSearchParams({
      secret: env.turnstileSecretKey,
      response: token,
      remoteip: req.ip || '',
    });

    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formData.toString(),
    });

    const result = await response.json();
    if (!result.success) {
      return res.status(403).json({ error: 'CAPTCHA verification failed. Please retry.' });
    }

    return next();
  } catch (err) {
    console.error('[turnstile] Verification error:', err.message);
    return res.status(502).json({ error: 'Unable to verify CAPTCHA at this time.' });
  }
}
