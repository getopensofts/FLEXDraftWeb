import { Env, jsonResponse } from '../_lib/auth';

export const onRequestGet = async ({ env }: { env: Env }) => {
  if (!env.DB) {
    return jsonResponse({ ok: false, cloudConfigured: false, message: 'D1 database binding "DB" is not configured yet.' });
  }
  try {
    await env.DB.prepare('SELECT 1').first();
    return jsonResponse({ ok: true, cloudConfigured: true });
  } catch (err) {
    return jsonResponse({
      ok: false,
      cloudConfigured: false,
      message: err instanceof Error ? err.message : 'Database schema not initialized',
    });
  }
};
