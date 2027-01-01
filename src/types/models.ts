/**
 * Empty placeholder used when a project has no author yet. Exports must never fall back to
 * somebody else's name — they fall back to the signed-in user's full name or the app name.
 */
export const DEFAULT_AUTHOR = '';
export const APP_TITLE = 'FLEXDrafts';

/** Credit baked into builds older than this change. Treated as "no author" everywhere. */
export const LEGACY_DEFAULT_AUTHOR = 'Created by MOHIT BHAGAT';

export type ProjectFormat = 'SCREENPLAY' | 'AV_SCRIPT' | 'STAGEPLAY' | 'BEAT_SHEET';
export type AspectRatio = 'RATIO_16_9' | 'RATIO_9_16' | 'RATIO_1_1';
export type ElementType =
  | 'SCENE_HEADING'
  | 'SHOT'
  | 'ACTION'
  | 'CHARACTER'
  | 'DIALOGUE'
  | 'PARENTHETICAL'
  | 'TRANSITION';
export type ShotType = 'WIDE' | 'MEDIUM' | 'CLOSE_UP' | 'ECU' | 'OTS' | 'POV';
export type EntityCategory = 'CHARACTER' | 'LOCATION' | 'PROP' | 'WARDROBE' | 'SOUND';
export type AppTheme = 'LIGHT' | 'DARK' | 'SEPIA';
export type WorkspaceTab = 'WRITE' | 'BOARD' | 'SHOTS' | 'STATS' | 'SCREENPLAY' | 'KIT';

export const PROJECT_FORMATS: Array<{ value: ProjectFormat; label: string; badge: string }> = [
  { value: 'SCREENPLAY', label: 'Screenplay', badge: 'SCREENPLAY' },
  { value: 'AV_SCRIPT', label: 'A/V Script', badge: 'A/V' },
  { value: 'STAGEPLAY', label: 'Stageplay', badge: 'STAGE' },
  { value: 'BEAT_SHEET', label: 'Beat Sheet', badge: 'BEATS' },
];

export const ASPECT_RATIOS: Array<{ value: AspectRatio; label: string; ratio: number }> = [
  { value: 'RATIO_16_9', label: '16:9', ratio: 16 / 9 },
  { value: 'RATIO_9_16', label: '9:16', ratio: 9 / 16 },
  { value: 'RATIO_1_1', label: '1:1', ratio: 1 },
];

export const ELEMENT_TYPES: Array<{ value: ElementType; label: string; gutter: string; hint: string }> = [
  { value: 'SCENE_HEADING', label: 'Scene', gutter: 'SCN', hint: 'INT. LOCATION - DAY' },
  { value: 'SHOT', label: 'Shot', gutter: 'SHT', hint: 'Wide / Medium / Close-Up...' },
  { value: 'ACTION', label: 'Action', gutter: 'ACT', hint: 'Describe the action...' },
  { value: 'CHARACTER', label: 'Character', gutter: 'CHAR', hint: 'CHARACTER NAME' },
  { value: 'DIALOGUE', label: 'Dialogue', gutter: 'DIA', hint: 'Dialogue...' },
  { value: 'PARENTHETICAL', label: 'Paren', gutter: 'PAR', hint: '(beat)' },
  { value: 'TRANSITION', label: 'Transition', gutter: 'TRN', hint: 'CUT TO:' },
];

export const SHOT_TYPES: Array<{ value: ShotType; label: string }> = [
  { value: 'WIDE', label: 'Wide' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'CLOSE_UP', label: 'Close-Up' },
  { value: 'ECU', label: 'Extreme Close-Up' },
  { value: 'OTS', label: 'Over The Shoulder' },
  { value: 'POV', label: 'POV' },
];

export const ENTITY_CATEGORIES: Array<{ value: EntityCategory; label: string; plural: string }> = [
  { value: 'CHARACTER', label: 'Character', plural: 'Characters' },
  { value: 'LOCATION', label: 'Location', plural: 'Locations' },
  { value: 'PROP', label: 'Prop', plural: 'Props' },
  { value: 'WARDROBE', label: 'Wardrobe', plural: 'Wardrobe' },
  { value: 'SOUND', label: 'Sound', plural: 'Sound' },
];

export const CAMERA_MOVEMENTS = [
  'Static', 'Pan', 'Tilt', 'Dolly In', 'Dolly Out', 'Zoom In', 'Zoom Out',
  'Tracking', 'Crane', 'Handheld', 'Whip Pan', 'Orbit',
];

export interface AuthUser {
  id: string;
  username: string;
  /** Full name captured at account creation; prefills the Author field of new projects. */
  fullName?: string;
  createdAt: number;
}

export interface Project {
  id: string;
  title: string;
  format: ProjectFormat;
  aspectRatio: AspectRatio;
  authorName: string;
  /** Free-text credit printed on the title page (e.g. "Drama"). */
  genre: string;
  /** Free-text credit printed on the title page (e.g. "Northside Films"). */
  team: string;
  createdAt: number;
  updatedAt: number;
}

export interface ScriptElement {
  id: string;
  projectId: string;
  orderIndex: number;
  type: ElementType;
  content: string;
  sceneNumber: number | null;
}

export interface StoryboardPanel {
  id: string;
  projectId: string;
  linkedSceneId: string | null;
  orderIndex: number;
  shotType: ShotType;
  cameraMovement: string;
  /** Synced private R2 media key (auto-compressed WebP <= 500 KB). */
  imageRef: string | null;
  description: string;
  durationSec: number;
  isCompleted: boolean;
  canvasX: number | null;
  canvasY: number | null;
  /** Editable Storyboard Builder elements stored as JSON; null for legacy/unsaved panels. */
  sceneData: string | null;
}

export interface ProductionEntity {
  id: string;
  projectId: string;
  category: EntityCategory;
  name: string;
  notes: string;
  /** Synced private R2 media key (auto-compressed WebP <= 500 KB). */
  imageRef: string | null;
  ttsVoiceName: string | null;
}

export interface ScriptTag {
  id: string;
  projectId: string;
  elementId: string;
  entityId: string;
  taggedText: string;
}

export interface WorkspaceSnapshot {
  projects: Project[];
  elements: ScriptElement[];
  panels: StoryboardPanel[];
  entities: ProductionEntity[];
  tags: ScriptTag[];
}

export interface AppSettings {
  theme: AppTheme;
  fontSize: number;
}

export const formatRatioValue = (ar: AspectRatio): number =>
  ASPECT_RATIOS.find((r) => r.value === ar)?.ratio ?? 16 / 9;

export const formatRatioLabel = (ar: AspectRatio): string =>
  ASPECT_RATIOS.find((r) => r.value === ar)?.label ?? '16:9';

export const formatProjectLabel = (f: ProjectFormat): string =>
  PROJECT_FORMATS.find((p) => p.value === f)?.label ?? 'Screenplay';

/** True when a stored author credit is the legacy hard-coded developer name. */
export const isLegacyAuthor = (name: string | null | undefined): boolean =>
  (name ?? '').trim() === LEGACY_DEFAULT_AUTHOR;

/**
 * Author credit printed on exports. Never leaks the legacy hard-coded name — returns an
 * empty string when no real author is known so callers can fall back to the app name.
 */
export const exportAuthor = (p: Pick<Project, 'authorName'>): string => {
  const name = (p.authorName ?? '').trim();
  return !name || name === LEGACY_DEFAULT_AUTHOR ? '' : name;
};

/** "FLEXDrafts · <author>", or plain "FLEXDrafts" when no author is known. */
export const exportCredit = (p: Pick<Project, 'authorName'>): string => {
  const name = exportAuthor(p);
  return name ? `FLEXDrafts · ${name}` : 'FLEXDrafts';
};

/**
 * Cleans a project loaded from cache, cloud sync or an old backup: fills the optional credits
 * and swaps the stale hard-coded developer name for `owner` (the signed-in user's full name).
 */
export const normalizeProject = (raw: Partial<Project>, owner = ''): Project => ({
  id: raw.id ?? crypto.randomUUID(),
  title: raw.title ?? 'Untitled Project',
  format: raw.format ?? 'SCREENPLAY',
  aspectRatio: raw.aspectRatio ?? 'RATIO_16_9',
  authorName: isLegacyAuthor(raw.authorName)
    ? owner.trim()
    : (raw.authorName ?? '').trim(),
  genre: (raw.genre ?? '').trim(),
  team: (raw.team ?? '').trim(),
  createdAt: raw.createdAt ?? Date.now(),
  updatedAt: raw.updatedAt ?? Date.now(),
});

export const shotTypeLabel = (s: ShotType): string =>
  SHOT_TYPES.find((x) => x.value === s)?.label ?? 'Medium';

export const elementMeta = (t: ElementType) =>
  ELEMENT_TYPES.find((x) => x.value === t) ?? ELEMENT_TYPES[2];
