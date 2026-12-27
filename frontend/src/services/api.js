const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:4000/api').replace(/\/+$/, '');
export const MOCK_FALLBACK_ENABLED =
  String(import.meta.env.VITE_ENABLE_MOCK_FALLBACK ?? 'true').toLowerCase() !== 'false';
export const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || '';

const TOKEN_KEY = 'connectly_jwt';

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors in restricted browsing contexts
  }
}

export async function apiRequest(path, { method = 'GET', body, token } = {}) {
  const authToken = token ?? getStoredToken();
  const headers = { 'Content-Type': 'application/json' };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || `Request failed (${response.status})`);
      error.status = response.status;
      throw error;
    }
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Direct-to-Cloudflare R2 upload workflow:
 * 1) Request 5-minute presigned PUT URL from /api/media/presign
 * 2) Upload compressed WebP bytes directly from browser to R2 (0 server RAM)
 * 3) Return public CDN URL
 */
export async function uploadToR2Direct({ file, contentType, folder = 'posts', onProgress }) {
  onProgress?.('presigning');
  const presign = await apiRequest('/media/presign', {
    method: 'POST',
    body: {
      contentType,
      folder,
      fileSizeBytes: file.size,
    },
  });

  onProgress?.('uploading');
  const putRes = await fetch(presign.uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': contentType,
    },
    body: file,
  });

  if (!putRes.ok) {
    throw new Error(`Direct R2 upload failed (${putRes.status}).`);
  }

  return {
    publicUrl: presign.publicUrl,
    key: presign.key,
    expiresIn: presign.expiresIn,
  };
}
