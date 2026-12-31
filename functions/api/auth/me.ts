import { Env, getAuthUser, jsonResponse } from '../../_lib/auth';

export const onRequestGet = async ({ request, env }: { request: Request; env: Env }) => {
  if (!env.DB) {
    return jsonResponse({ error: 'Cloud database not configured yet.' }, 503);
  }
  const user = await getAuthUser(request, env.DB);
  if (!user) {
    return jsonResponse({ user: null }, 200);
  }
  return jsonResponse({ user }, 200);
};
