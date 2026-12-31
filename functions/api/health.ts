import { Env, jsonResponse } from '../_lib/auth';

export const onRequestGet = async ({ env }: { env: Env }) => {
  if (!env.DB) {
    return jsonResponse({
      ok: false,
      cloudConfigured: false,
      mediaConfigured: false,
      message: 'D1 database binding "DB" is not configured yet.',
    });
  }
  return jsonResponse({
    ok: true,
    cloudConfigured: true,
    mediaConfigured: Boolean(env.MEDIA_BUCKET),
  });
};
