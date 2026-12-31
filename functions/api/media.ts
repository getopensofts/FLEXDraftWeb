import {
  D1Database,
  Env,
  R2BucketLike,
  getAuthUser,
  jsonResponse,
  sanitizeImageRef,
} from '../_lib/auth';

export const MAX_FILE_BYTES = 500 * 1024; // 500 KB strict hard cap
export const MAX_USER_BYTES = 50 * 1024 * 1024; // 50 MB per user
export const MAX_GLOBAL_BYTES = Math.floor(8.5 * 1024 * 1024 * 1024); // 8.5 GB safety cap (inside 10 GB free tier)

const ALLOWED_TYPES = new Set(['image/webp', 'image/jpeg', 'image/jpg', 'image/png']);

async function sha256BytesHex(bytes: Uint8Array): Promise<string> {
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function extForContentType(ct: string): string {
  if (ct.includes('webp')) return 'webp';
  if (ct.includes('png')) return 'png';
  return 'jpg';
}

function projectIdFromRef(ref: string): string {
  const parts = ref.split('/').filter(Boolean);
  return parts.length >= 2 ? parts[1] : 'general';
}

/** Deletes an R2 object ONLY when no remaining media_objects rows reference it. */
export async function deleteR2IfUnreferenced(
  db: D1Database,
  bucket: R2BucketLike | undefined,
  r2Key: string | null | undefined
) {
  if (!bucket || !r2Key || !r2Key.startsWith('user-media/')) return;
  const remaining = await db
    .prepare('SELECT COUNT(*) AS cnt FROM media_objects WHERE r2_key = ?')
    .bind(r2Key)
    .first<{ cnt: number }>();
  if ((remaining?.cnt ?? 0) === 0) {
    await bucket.delete(r2Key).catch(() => undefined);
  }
}

export const onRequestGet = async ({ request, env }: { request: Request; env: Env }) => {
  if (!env.DB || !env.MEDIA_BUCKET) {
    return jsonResponse({ error: 'Cloud media storage not configured.' }, 503);
  }
  const user = await getAuthUser(request, env.DB);
  if (!user) return jsonResponse({ error: 'Not authenticated.' }, 401);

  const url = new URL(request.url);
  const ref = sanitizeImageRef(url.searchParams.get('ref'));
  if (!ref) return jsonResponse({ error: 'Missing or invalid ref.' }, 400);

  const row = await env.DB
    .prepare('SELECT r2_key, content_type, size_bytes FROM media_objects WHERE user_id = ? AND image_ref = ? LIMIT 1')
    .bind(user.id, ref)
    .first<{ r2_key: string; content_type: string; size_bytes: number }>();

  if (!row) return jsonResponse({ error: 'Media not found.' }, 404);

  const obj = await env.MEDIA_BUCKET.get(row.r2_key);
  if (!obj || !obj.body) return jsonResponse({ error: 'Media object missing.' }, 404);

  return new Response(obj.body, {
    status: 200,
    headers: {
      'Content-Type': obj.httpMetadata?.contentType || row.content_type || 'image/webp',
      'Content-Length': String(obj.size || row.size_bytes),
      'Cache-Control': 'private, max-age=31536000, immutable',
    },
  });
};

export const onRequestPut = async ({ request, env }: { request: Request; env: Env }) => {
  if (!env.DB || !env.MEDIA_BUCKET) {
    return jsonResponse({ error: 'Cloud media storage not configured.' }, 503);
  }
  const user = await getAuthUser(request, env.DB);
  if (!user) return jsonResponse({ error: 'Not authenticated.' }, 401);

  const url = new URL(request.url);
  const ref = sanitizeImageRef(url.searchParams.get('ref'));
  if (!ref || ref.includes('..')) {
    return jsonResponse({ error: 'Missing or invalid media ref.' }, 400);
  }

  const contentLengthHeader = Number(request.headers.get('Content-Length') || '0');
  if (contentLengthHeader > MAX_FILE_BYTES) {
    return jsonResponse(
      { error: `Image exceeds 500 KB limit (${Math.round(contentLengthHeader / 1024)} KB).` },
      413
    );
  }

  const rawType = (request.headers.get('Content-Type') || 'image/webp').split(';')[0].trim().toLowerCase();
  if (!ALLOWED_TYPES.has(rawType)) {
    return jsonResponse({ error: 'Only WebP, JPEG, and PNG images are allowed.' }, 415);
  }
  const contentType = rawType === 'image/jpg' ? 'image/jpeg' : rawType;

  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength === 0) {
    return jsonResponse({ error: 'Empty image payload.' }, 400);
  }
  if (bytes.byteLength > MAX_FILE_BYTES) {
    return jsonResponse(
      { error: `Compressed image is ${Math.round(bytes.byteLength / 1024)} KB (limit is 500 KB).` },
      413
    );
  }

  const sha256 = await sha256BytesHex(bytes);
  const projectId = sanitizeImageRef(url.searchParams.get('projectId')) || projectIdFromRef(ref);

  // Deduplicate per user: reuse existing R2 object if exact same compressed bytes already exist
  const sameHashRow = await env.DB
    .prepare('SELECT r2_key, content_type, size_bytes FROM media_objects WHERE user_id = ? AND sha256 = ? LIMIT 1')
    .bind(user.id, sha256)
    .first<{ r2_key: string; content_type: string; size_bytes: number }>();

  const existingRefRow = await env.DB
    .prepare('SELECT r2_key, sha256, size_bytes FROM media_objects WHERE user_id = ? AND image_ref = ? LIMIT 1')
    .bind(user.id, ref)
    .first<{ r2_key: string; sha256: string; size_bytes: number }>();

  const now = Date.now();
  if (existingRefRow && existingRefRow.sha256 === sha256) {
    return jsonResponse({ ok: true, deduped: true, sizeBytes: existingRefRow.size_bytes });
  }

  let r2Key: string;
  let storedBytes = bytes.byteLength;
  let deduped = false;

  if (sameHashRow) {
    r2Key = sameHashRow.r2_key;
    storedBytes = sameHashRow.size_bytes;
    deduped = true;
  } else {
    // Check per-user unique storage quota (50 MB) and global free-tier safety cap (8.5 GB)
    const userUsage = await env.DB
      .prepare(
        `SELECT COALESCE(SUM(size_bytes), 0) AS used
         FROM (SELECT r2_key, MAX(size_bytes) AS size_bytes FROM media_objects WHERE user_id = ? GROUP BY r2_key)`
      )
      .bind(user.id)
      .first<{ used: number }>();

    if ((userUsage?.used ?? 0) + bytes.byteLength > MAX_USER_BYTES) {
      return jsonResponse({ error: 'Cloud media quota (50 MB) reached. Image kept locally on device.' }, 403);
    }

    const globalUsage = await env.DB
      .prepare(
        `SELECT COALESCE(SUM(size_bytes), 0) AS used
         FROM (SELECT r2_key, MAX(size_bytes) AS size_bytes FROM media_objects GROUP BY r2_key)`
      )
      .first<{ used: number }>();

    if ((globalUsage?.used ?? 0) + bytes.byteLength > MAX_GLOBAL_BYTES) {
      return jsonResponse({ error: 'Cloud media safety cap reached. Image kept locally on device.' }, 507);
    }

    const ext = extForContentType(contentType);
    r2Key = `user-media/${user.id}/${sha256}.${ext}`;
    await env.MEDIA_BUCKET.put(r2Key, bytes, {
      httpMetadata: { contentType },
    });
  }

  await env.DB
    .prepare(
      `INSERT INTO media_objects (user_id, project_id, image_ref, r2_key, sha256, size_bytes, content_type, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, image_ref) DO UPDATE SET
         project_id = excluded.project_id,
         r2_key = excluded.r2_key,
         sha256 = excluded.sha256,
         size_bytes = excluded.size_bytes,
         content_type = excluded.content_type,
         updated_at = excluded.updated_at`
    )
    .bind(user.id, projectId, ref, r2Key, sha256, storedBytes, contentType, now)
    .run();

  // Cleanup replaced R2 blob if nothing else references it
  if (existingRefRow && existingRefRow.r2_key !== r2Key) {
    await deleteR2IfUnreferenced(env.DB, env.MEDIA_BUCKET, existingRefRow.r2_key);
  }

  return jsonResponse({ ok: true, deduped, sizeBytes: storedBytes }, 200);
};

export const onRequestDelete = async ({ request, env }: { request: Request; env: Env }) => {
  if (!env.DB) return jsonResponse({ error: 'Cloud database not configured.' }, 503);
  const user = await getAuthUser(request, env.DB);
  if (!user) return jsonResponse({ error: 'Not authenticated.' }, 401);

  const url = new URL(request.url);
  const ref = sanitizeImageRef(url.searchParams.get('ref'));
  if (!ref) return jsonResponse({ error: 'Missing ref.' }, 400);

  const row = await env.DB
    .prepare('SELECT r2_key FROM media_objects WHERE user_id = ? AND image_ref = ? LIMIT 1')
    .bind(user.id, ref)
    .first<{ r2_key: string }>();

  await env.DB
    .prepare('DELETE FROM media_objects WHERE user_id = ? AND image_ref = ?')
    .bind(user.id, ref)
    .run();

  if (row) {
    await deleteR2IfUnreferenced(env.DB, env.MEDIA_BUCKET, row.r2_key);
  }
  return jsonResponse({ ok: true });
};
