import {
  Env,
  createSession,
  jsonResponse,
  sessionCookieHeader,
  verifyPassword,
} from '../../_lib/auth';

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
  if (!username || !password) {
    return jsonResponse({ error: 'Enter both username and password.' }, 400);
  }

  const row = await env.DB
    .prepare(
      'SELECT id, username, full_name, password_hash, password_salt, created_at FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1'
    )
    .bind(username)
    .first<{
      id: string;
      username: string;
      full_name: string | null;
      password_hash: string;
      password_salt: string;
      created_at: number;
    }>();

  if (!row) {
    return jsonResponse({ error: 'Invalid username or password.' }, 401);
  }

  const valid = await verifyPassword(password, row.password_hash, row.password_salt);
  if (!valid) {
    return jsonResponse({ error: 'Invalid username or password.' }, 401);
  }

  const token = await createSession(env.DB, row.id);
  return jsonResponse(
    {
      user: {
        id: row.id,
        username: row.username,
        fullName: (row.full_name ?? '').trim(),
        createdAt: row.created_at,
      },
      token,
    },
    200,
    { 'Set-Cookie': sessionCookieHeader(token, request.url) }
  );
};
