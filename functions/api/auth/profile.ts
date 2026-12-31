import { Env, getAuthUser, jsonResponse } from '../../_lib/auth';

/**
 * Saves the account owner's full name. It prefills the Author field of every new project and is
 * what gets printed on exported title pages / footers instead of any hard-coded developer name.
 */
export const onRequestPost = async ({ request, env }: { request: Request; env: Env }) => {
  if (!env.DB) return jsonResponse({ error: 'Cloud database not configured yet.' }, 503);
  const user = await getAuthUser(request, env.DB);
  if (!user) return jsonResponse({ error: 'Not authenticated.' }, 401);

  let body: { fullName?: string };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid request body.' }, 400);
  }

  const fullName = (body.fullName ?? '').trim().slice(0, 80);
  if (!fullName) {
    return jsonResponse({ error: 'Full name cannot be empty.' }, 400);
  }

  await env.DB
    .prepare('UPDATE users SET full_name = ? WHERE id = ?')
    .bind(fullName, user.id)
    .run();

  return jsonResponse({ user: { ...user, fullName } });
};
