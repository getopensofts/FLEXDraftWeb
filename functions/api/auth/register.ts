import {
  Env,
  createSession,
  hashPassword,
  jsonResponse,
  sessionCookieHeader,
} from '../../_lib/auth';

const USERNAME_RE = /^[a-zA-Z0-9._-]{3,32}$/;

export const onRequestPost = async ({ request, env }: { request: Request; env: Env }) => {
  if (!env.DB) {
    return jsonResponse({ error: 'Cloud database not configured yet.' }, 503);
  }
  let body: { username?: string; password?: string };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid request body.' }, 400);
  }

  const username = (body.username ?? '').trim();
  const password = body.password ?? '';

  if (!USERNAME_RE.test(username)) {
    return jsonResponse(
      { error: 'Username must be 3–32 characters (letters, numbers, dot, dash, underscore).' },
      400
    );
  }
  if (password.length < 6) {
    return jsonResponse({ error: 'Password must be at least 6 characters.' }, 400);
  }

  const existing = await env.DB
    .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1')
    .bind(username)
    .first<{ id: string }>();

  if (existing) {
    return jsonResponse({ error: 'That username is already taken. Please choose a unique name.' }, 409);
  }

  const userId = crypto.randomUUID();
  const now = Date.now();
  const { hash, salt } = await hashPassword(password);

  await env.DB
    .prepare('INSERT INTO users (id, username, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(userId, username, hash, salt, now)
    .run();

  const token = await createSession(env.DB, userId);
  return jsonResponse(
    { user: { id: userId, username, createdAt: now }, token },
    201,
    { 'Set-Cookie': sessionCookieHeader(token, request.url) }
  );
};
