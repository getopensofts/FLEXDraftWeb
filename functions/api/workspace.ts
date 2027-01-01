import { Env, getAuthUser, jsonResponse } from '../_lib/auth';

export const onRequestGet = async ({ request, env }: { request: Request; env: Env }) => {
  if (!env.DB) {
    return jsonResponse({ error: 'Cloud database not configured yet.' }, 503);
  }
  const user = await getAuthUser(request, env.DB);
  if (!user) {
    return jsonResponse({ error: 'Not authenticated.' }, 401);
  }

  const [projectsRes, elementsRes, panelsRes, entitiesRes, tagsRes] = await Promise.all([
    env.DB
      .prepare('SELECT id, title, format, aspect_ratio, author_name, genre, team, created_at, updated_at FROM projects WHERE user_id = ? ORDER BY updated_at DESC')
      .bind(user.id)
      .all<Record<string, unknown>>(),
    env.DB
      .prepare('SELECT id, project_id, order_index, type, content, scene_number FROM script_elements WHERE user_id = ? ORDER BY project_id, order_index ASC')
      .bind(user.id)
      .all<Record<string, unknown>>(),
    env.DB
      .prepare('SELECT id, project_id, linked_scene_id, order_index, shot_type, camera_movement, image_ref, description, duration_sec, is_completed, canvas_x, canvas_y, scene_data FROM storyboard_panels WHERE user_id = ? ORDER BY project_id, order_index ASC')
      .bind(user.id)
      .all<Record<string, unknown>>(),
    env.DB
      .prepare('SELECT id, project_id, category, name, notes, image_ref, tts_voice_name FROM production_entities WHERE user_id = ? ORDER BY project_id, category ASC, name ASC')
      .bind(user.id)
      .all<Record<string, unknown>>(),
    env.DB
      .prepare('SELECT id, project_id, element_id, entity_id, tagged_text FROM script_tags WHERE user_id = ?')
      .bind(user.id)
      .all<Record<string, unknown>>(),
  ]);

  return jsonResponse({
    user,
    projects: (projectsRes.results ?? []).map((p) => ({
      id: p.id,
      title: p.title,
      format: p.format,
      aspectRatio: p.aspect_ratio,
      authorName: p.author_name ?? '',
      genre: p.genre ?? '',
      team: p.team ?? '',
      createdAt: p.created_at,
      updatedAt: p.updated_at,
    })),
    elements: (elementsRes.results ?? []).map((e) => ({
      id: e.id,
      projectId: e.project_id,
      orderIndex: e.order_index,
      type: e.type,
      content: e.content,
      sceneNumber: e.scene_number ?? null,
    })),
    panels: (panelsRes.results ?? []).map((p) => ({
      id: p.id,
      projectId: p.project_id,
      linkedSceneId: p.linked_scene_id ?? null,
      orderIndex: p.order_index,
      shotType: p.shot_type,
      cameraMovement: p.camera_movement,
      imageRef: p.image_ref ?? null,
      description: p.description ?? '',
      durationSec: p.duration_sec ?? 3,
      isCompleted: Boolean(p.is_completed),
      canvasX: p.canvas_x ?? null,
      canvasY: p.canvas_y ?? null,
      sceneData: p.scene_data ?? null,
    })),
    entities: (entitiesRes.results ?? []).map((e) => ({
      id: e.id,
      projectId: e.project_id,
      category: e.category,
      name: e.name,
      notes: e.notes ?? '',
      imageRef: e.image_ref ?? null,
      ttsVoiceName: e.tts_voice_name ?? null,
    })),
    tags: (tagsRes.results ?? []).map((t) => ({
      id: t.id,
      projectId: t.project_id,
      elementId: t.element_id,
      entityId: t.entity_id,
      taggedText: t.tagged_text,
    })),
  });
};
