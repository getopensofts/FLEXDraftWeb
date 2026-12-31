import { D1PreparedStatement, Env, getAuthUser, jsonResponse, sanitizeImageRef } from '../../_lib/auth';

interface SyncPayload {
  project: {
    id: string;
    title: string;
    format: string;
    aspectRatio: string;
    authorName?: string;
    createdAt: number;
    updatedAt: number;
  };
  elements: Array<{
    id: string;
    orderIndex: number;
    type: string;
    content: string;
    sceneNumber?: number | null;
  }>;
  panels: Array<{
    id: string;
    linkedSceneId?: string | null;
    orderIndex: number;
    shotType: string;
    cameraMovement: string;
    imageRef?: string | null;
    description: string;
    durationSec: number;
    isCompleted: boolean;
    canvasX?: number | null;
    canvasY?: number | null;
  }>;
  entities: Array<{
    id: string;
    category: string;
    name: string;
    notes: string;
    imageRef?: string | null;
    ttsVoiceName?: string | null;
  }>;
  tags: Array<{
    id: string;
    elementId: string;
    entityId: string;
    taggedText: string;
  }>;
}

export const onRequestPut = async ({
  request,
  env,
  params,
}: {
  request: Request;
  env: Env;
  params: { id: string };
}) => {
  if (!env.DB) return jsonResponse({ error: 'Cloud database not configured.' }, 503);
  const user = await getAuthUser(request, env.DB);
  if (!user) return jsonResponse({ error: 'Not authenticated.' }, 401);

  const projectId = params.id;
  let body: SyncPayload;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON payload.' }, 400);
  }
  if (!body.project || body.project.id !== projectId) {
    return jsonResponse({ error: 'Project ID mismatch.' }, 400);
  }

  // Prevent overwriting another user's project if the ID already exists.
  const owner = await env.DB
    .prepare('SELECT user_id FROM projects WHERE id = ? LIMIT 1')
    .bind(projectId)
    .first<{ user_id: string }>();
  if (owner && owner.user_id !== user.id) {
    return jsonResponse({ error: 'Forbidden.' }, 403);
  }

  const stmts: D1PreparedStatement[] = [
    env.DB
      .prepare(
        `INSERT INTO projects (id, user_id, title, format, aspect_ratio, author_name, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           title = excluded.title,
           format = excluded.format,
           aspect_ratio = excluded.aspect_ratio,
           author_name = excluded.author_name,
           updated_at = excluded.updated_at`
      )
      .bind(
        projectId,
        user.id,
        String(body.project.title || 'Untitled').slice(0, 120),
        String(body.project.format || 'SCREENPLAY'),
        String(body.project.aspectRatio || 'RATIO_16_9'),
        String(body.project.authorName || 'Created by MOHIT BHAGAT').slice(0, 120),
        Number(body.project.createdAt) || Date.now(),
        Number(body.project.updatedAt) || Date.now()
      ),
    env.DB.prepare('DELETE FROM script_tags WHERE project_id = ? AND user_id = ?').bind(projectId, user.id),
    env.DB.prepare('DELETE FROM script_elements WHERE project_id = ? AND user_id = ?').bind(projectId, user.id),
    env.DB.prepare('DELETE FROM storyboard_panels WHERE project_id = ? AND user_id = ?').bind(projectId, user.id),
    env.DB.prepare('DELETE FROM production_entities WHERE project_id = ? AND user_id = ?').bind(projectId, user.id),
  ];

  for (const el of body.elements ?? []) {
    stmts.push(
      env.DB
        .prepare(
          'INSERT INTO script_elements (id, user_id, project_id, order_index, type, content, scene_number) VALUES (?, ?, ?, ?, ?, ?, ?)'
        )
        .bind(el.id, user.id, projectId, el.orderIndex, el.type, el.content ?? '', el.sceneNumber ?? null)
    );
  }

  for (const p of body.panels ?? []) {
    stmts.push(
      env.DB
        .prepare(
          `INSERT INTO storyboard_panels
             (id, user_id, project_id, linked_scene_id, order_index, shot_type, camera_movement, image_ref, description, duration_sec, is_completed, canvas_x, canvas_y)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          p.id,
          user.id,
          projectId,
          p.linkedSceneId ?? null,
          p.orderIndex,
          p.shotType || 'MEDIUM',
          p.cameraMovement || 'Static',
          sanitizeImageRef(p.imageRef),
          p.description ?? '',
          Math.max(1, Number(p.durationSec) || 3),
          p.isCompleted ? 1 : 0,
          typeof p.canvasX === 'number' && Number.isFinite(p.canvasX) ? p.canvasX : null,
          typeof p.canvasY === 'number' && Number.isFinite(p.canvasY) ? p.canvasY : null
        )
    );
  }

  for (const ent of body.entities ?? []) {
    stmts.push(
      env.DB
        .prepare(
          `INSERT INTO production_entities
             (id, user_id, project_id, category, name, notes, image_ref, tts_voice_name)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          ent.id,
          user.id,
          projectId,
          ent.category || 'PROP',
          ent.name ?? '',
          ent.notes ?? '',
          sanitizeImageRef(ent.imageRef),
          ent.ttsVoiceName ?? null
        )
    );
  }

  for (const t of body.tags ?? []) {
    stmts.push(
      env.DB
        .prepare(
          'INSERT INTO script_tags (id, user_id, project_id, element_id, entity_id, tagged_text) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .bind(t.id, user.id, projectId, t.elementId, t.entityId, t.taggedText ?? '')
    );
  }

  await env.DB.batch(stmts);
  return jsonResponse({ ok: true, syncedAt: Date.now() });
};

export const onRequestDelete = async ({
  request,
  env,
  params,
}: {
  request: Request;
  env: Env;
  params: { id: string };
}) => {
  if (!env.DB) return jsonResponse({ error: 'Cloud database not configured.' }, 503);
  const user = await getAuthUser(request, env.DB);
  if (!user) return jsonResponse({ error: 'Not authenticated.' }, 401);

  await env.DB
    .prepare('DELETE FROM projects WHERE id = ? AND user_id = ?')
    .bind(params.id, user.id)
    .run();

  return jsonResponse({ ok: true });
};
