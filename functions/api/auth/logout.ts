import {
  Env,
  clearSessionCookieHeader,
  extractSessionToken,
  jsonResponse,
  sha256Hex,
} from '../../_lib/auth';

export const onRequestPost = async ({ request, env }: { request: Request; env: Env }) => {
  if (env.DB) {
    const token = extractSessionToken(request);
    if (token) {
      const tokenHash = await sha256Hex(token);
      await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    }
  }
  return jsonResponse({ ok: true }, 200, { 'Set-Cookie': clearSessionCookieHeader(request.url) });
};
