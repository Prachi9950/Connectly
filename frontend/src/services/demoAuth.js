import { MOCK_USERS } from '../data/mockData.js';

const ACCOUNTS_KEY = 'connectly_verified_accounts_v1';
const SESSION_KEY = 'connectly_verified_session_v1';

async function sha256Hex(value) {
  const encoded = new TextEncoder().encode(value);
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashPassword(password, salt) {
  return sha256Hex(`connectly:${salt}:${password}`);
}

function readRawAccounts() {
  try {
    const parsed = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeRawAccounts(accounts) {
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // Ignore storage errors
  }
}

export async function ensureSeededAccounts() {
  const existing = readRawAccounts();
  if (existing.length > 0) return existing;

  const rohan = MOCK_USERS.find((u) => u.username === 'rohan.dev');
  const meera = MOCK_USERS.find((u) => u.username === 'meera.bakes');

  const seeded = [
    {
      id: rohan?.id || 'u-rohan',
      username: 'rohan.dev',
      email: 'rohan@connectly.app',
      bio: rohan?.bio || 'Shipping side projects at ₹0 OPEX',
      avatar_url: rohan?.avatar_url || '',
      followers_count: rohan?.followers_count ?? 936,
      following_count: rohan?.following_count ?? 128,
      salt: 'seed-rohan-01',
      password_hash: await hashPassword('Connectly@123', 'seed-rohan-01'),
      is_verified: true,
      created_at: rohan?.created_at || new Date().toISOString(),
    },
    {
      id: meera?.id || 'u-meera',
      username: 'meera.bakes',
      email: 'meera@connectly.app',
      bio: meera?.bio || 'Sourdough mornings & filter coffee',
      avatar_url: meera?.avatar_url || '',
      followers_count: meera?.followers_count ?? 2840,
      following_count: meera?.following_count ?? 310,
      salt: 'seed-meera-02',
      password_hash: await hashPassword('Meera@1234', 'seed-meera-02'),
      is_verified: true,
      created_at: meera?.created_at || new Date().toISOString(),
    },
  ];

  writeRawAccounts(seeded);
  return seeded;
}

function toSafeUser(account) {
  const {
    password_hash: _p,
    salt: _s,
    verification_code_hash: _c,
    verification_expires_at: _e,
    ...safe
  } = account;
  return safe;
}

export function getDemoSessionUser() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw);
    return session?.user || null;
  } catch {
    return null;
  }
}

export function saveDemoSession(user) {
  try {
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ user, savedAt: new Date().toISOString() })
    );
  } catch {
    // Ignore storage errors
  }
}

export function clearDemoSession() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

// Simple 1-step signup: creates account immediately and logs in
export async function demoSignup({ username, email, password }) {
  const accounts = await ensureSeededAccounts();
  const cleanUsername = username.trim();
  const cleanEmail = email.trim().toLowerCase();

  if (!/^[a-zA-Z0-9._]{3,30}$/.test(cleanUsername)) {
    throw new Error('Username must be 3–30 chars (letters, numbers, dots, or underscores).');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  if (!password || password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  const duplicate = accounts.find(
    (a) =>
      a.username.toLowerCase() === cleanUsername.toLowerCase() ||
      a.email.toLowerCase() === cleanEmail
  );
  if (duplicate) {
    throw new Error('That username or email is already registered. Try signing in.');
  }

  const salt = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const passwordHash = await hashPassword(password, salt);

  const newAccount = {
    id: `u-${Date.now()}`,
    username: cleanUsername,
    email: cleanEmail,
    bio: 'New to Connectly ✨',
    avatar_url: '',
    followers_count: 0,
    following_count: 0,
    salt,
    password_hash: passwordHash,
    is_verified: true,
    created_at: new Date().toISOString(),
  };

  writeRawAccounts([...accounts, newAccount]);
  const safeUser = toSafeUser(newAccount);
  saveDemoSession(safeUser);
  return { user: safeUser };
}

export async function demoLogin({ identifier, password }) {
  const accounts = await ensureSeededAccounts();
  const cleanId = identifier.trim().toLowerCase();

  if (!cleanId || !password) {
    throw new Error('Please enter your username/email and password.');
  }

  const account = accounts.find(
    (a) => a.username.toLowerCase() === cleanId || a.email.toLowerCase() === cleanId
  );
  if (!account) {
    throw new Error('No account found with that username or email.');
  }

  const candidateHash = await hashPassword(password, account.salt);
  if (candidateHash !== account.password_hash) {
    throw new Error('Incorrect password. Please try again.');
  }

  const safeUser = toSafeUser(account);
  saveDemoSession(safeUser);
  return { user: safeUser };
}

export async function demoUpdateProfile(currentUser, { username, bio, avatarUrl }) {
  const accounts = await ensureSeededAccounts();
  const idx = accounts.findIndex((a) => a.id === currentUser.id);
  if (idx === -1) {
    throw new Error('Account not found.');
  }

  const conflict = accounts.find(
    (a) => a.id !== currentUser.id && a.username.toLowerCase() === username.toLowerCase()
  );
  if (conflict) {
    throw new Error('That username is already taken.');
  }

  const updated = {
    ...accounts[idx],
    username,
    bio,
    avatar_url: avatarUrl,
  };
  accounts[idx] = updated;
  writeRawAccounts(accounts);

  const safeUser = toSafeUser(updated);
  saveDemoSession(safeUser);
  return { user: safeUser };
}
