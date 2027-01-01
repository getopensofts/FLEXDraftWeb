import { AppSettings, AuthUser, WorkspaceSnapshot } from '../types/models';

const SETTINGS_KEY = 'flexdrafts_settings_v1';
const CACHE_KEY_PREFIX = 'flexdrafts_workspace_';

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { theme: 'LIGHT', fontSize: 15 };
    const parsed = JSON.parse(raw);
    return {
      theme: ['LIGHT', 'DARK', 'SEPIA'].includes(parsed.theme) ? parsed.theme : 'LIGHT',
      fontSize: typeof parsed.fontSize === 'number' ? Math.min(24, Math.max(11, parsed.fontSize)) : 15,
    };
  } catch {
    return { theme: 'LIGHT', fontSize: 15 };
  }
}

export function saveSettings(settings: AppSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore quota errors
  }
}

export function emptyWorkspace(): WorkspaceSnapshot {
  return { projects: [], elements: [], panels: [], entities: [], tags: [] };
}

export function loadCachedWorkspace(key: string): WorkspaceSnapshot {
  try {
    const raw = localStorage.getItem(CACHE_KEY_PREFIX + key);
    if (!raw) return emptyWorkspace();
    const parsed = JSON.parse(raw);
    return {
      projects: parsed.projects ?? [],
      elements: parsed.elements ?? [],
      panels: (parsed.panels ?? []).map((p: Record<string, unknown>) => ({
        ...p,
        sceneData: typeof p.sceneData === 'string' ? p.sceneData : null,
      })),
      entities: parsed.entities ?? [],
      tags: parsed.tags ?? [],
    };
  } catch {
    return emptyWorkspace();
  }
}

export function saveCachedWorkspace(key: string, data: WorkspaceSnapshot) {
  try {
    localStorage.setItem(CACHE_KEY_PREFIX + key, JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
}

export interface ApiHealth {
  ok: boolean;
  cloudConfigured: boolean;
  message?: string;
}

export async function checkCloudHealth(): Promise<ApiHealth> {
  try {
    const res = await fetch('/api/health', { credentials: 'include' });
    if (!res.ok) return { ok: false, cloudConfigured: false };
    return (await res.json()) as ApiHealth;
  } catch {
    return { ok: false, cloudConfigured: false };
  }
}

export async function apiMe(): Promise<AuthUser | null> {
  const res = await fetch('/api/auth/me', { credentials: 'include' });
  if (!res.ok) return null;
  const data = (await res.json()) as { user: AuthUser | null };
  return data.user ?? null;
}

export async function apiRegister(
  username: string,
  password: string,
  fullName: string
): Promise<AuthUser> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, fullName: fullName.trim() }),
  });
  const data = (await res.json()) as { user?: AuthUser; error?: string };
  if (!res.ok || !data.user) throw new Error(data.error || 'Could not create account.');
  return data.user;
}

/** Persists the account owner's full name so new projects and exports are credited to them. */
export async function apiUpdateFullName(fullName: string): Promise<AuthUser> {
  const res = await fetch('/api/auth/profile', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fullName: fullName.trim() }),
  });
  const data = (await res.json()) as { user?: AuthUser; error?: string };
  if (!res.ok || !data.user) throw new Error(data.error || 'Could not save your full name.');
  return data.user;
}

export async function apiLogin(username: string, password: string): Promise<AuthUser> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = (await res.json()) as { user?: AuthUser; error?: string };
  if (!res.ok || !data.user) throw new Error(data.error || 'Invalid username or password.');
  return data.user;
}

export async function apiLogout(): Promise<void> {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => undefined);
}

export async function apiFetchWorkspace(): Promise<WorkspaceSnapshot & { user: AuthUser }> {
  const res = await fetch('/api/workspace', { credentials: 'include' });
  if (!res.ok) throw new Error('Could not load cloud workspace.');
  return (await res.json()) as WorkspaceSnapshot & { user: AuthUser };
}

export async function apiSyncProject(
  projectId: string,
  snapshot: WorkspaceSnapshot
): Promise<void> {
  const project = snapshot.projects.find((p) => p.id === projectId);
  if (!project) return;
  const payload = {
    project,
    elements: snapshot.elements.filter((e) => e.projectId === projectId),
    panels: snapshot.panels
      .filter((p) => p.projectId === projectId)
      // Strictly send ONLY imageRef (local key), never image bytes!
      .map((p) => ({
        id: p.id,
        linkedSceneId: p.linkedSceneId,
        orderIndex: p.orderIndex,
        shotType: p.shotType,
        cameraMovement: p.cameraMovement,
        imageRef: p.imageRef,
        description: p.description,
        durationSec: p.durationSec,
        isCompleted: p.isCompleted,
        canvasX: p.canvasX,
        canvasY: p.canvasY,
        sceneData: p.sceneData ?? null,
      })),
    entities: snapshot.entities
      .filter((e) => e.projectId === projectId)
      .map((e) => ({
        id: e.id,
        category: e.category,
        name: e.name,
        notes: e.notes,
        imageRef: e.imageRef,
        ttsVoiceName: e.ttsVoiceName,
      })),
    tags: snapshot.tags.filter((t) => t.projectId === projectId),
  };

  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Cloud sync failed');
}

export async function apiDeleteProject(projectId: string): Promise<void> {
  await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
    credentials: 'include',
  });
}
