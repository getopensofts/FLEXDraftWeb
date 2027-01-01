import {
  ElementType,
  ProductionEntity,
  Project,
  ScriptElement,
  StoryboardPanel,
  shotTypeLabel,
} from '../types/models';

export const SCENE_PREFIXES = ['INT./EXT.', 'INT.', 'EXT.'];

export function scenePrefixOf(raw: string): string | null {
  const text = raw.trim();
  for (const prefix of SCENE_PREFIXES) {
    if (text.toUpperCase().startsWith(prefix)) return prefix;
  }
  const u = text.toUpperCase();
  if (u === 'INT') return 'INT.';
  if (u === 'EXT') return 'EXT.';
  if (u === 'INT/EXT' || u === 'INT/EXT.' || u === 'INT./EXT') return 'INT./EXT.';
  return null;
}

export function sceneLocationPart(raw: string): string {
  let text = raw.trim();
  for (const prefix of SCENE_PREFIXES) {
    if (text.toUpperCase().startsWith(prefix)) {
      text = text.slice(prefix.length);
      break;
    }
  }
  text = text.trim();
  if (!text || scenePrefixOf(text) !== null) return '';
  const idx = text.indexOf(' - ');
  const loc = idx >= 0 ? text.slice(0, idx) : text;
  return loc.trim().toUpperCase();
}

export interface ScriptEntitySeed {
  category: 'CHARACTER' | 'LOCATION';
  name: string;
}

/**
 * Characters and locations that appear in the script. Used to keep Kit in sync
 * automatically: every CHARACTER cue becomes a Character, every SCENE_HEADING location
 * becomes a Location (without duplicates inside the script itself).
 */
export function extractScriptEntities(elements: ScriptElement[]): ScriptEntitySeed[] {
  const seen = new Set<string>();
  const result: ScriptEntitySeed[] = [];
  const push = (category: 'CHARACTER' | 'LOCATION', raw: string) => {
    const name = raw.trim().toUpperCase();
    if (!name) return;
    const key = `${category}:${name}`;
    if (seen.has(key)) return;
    seen.add(key);
    result.push({ category, name });
  };
  [...elements]
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .forEach((el) => {
      if (el.type === 'CHARACTER') push('CHARACTER', el.content);
      else if (el.type === 'SCENE_HEADING') push('LOCATION', sceneLocationPart(el.content));
    });
  return result;
}

export function formatRuntime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function formatTimestamp(ms: number): string {
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function titleCaseCharacter(raw: string): string {
  if (!raw) return raw;
  let out = '';
  let capNext = true;
  for (const ch of raw) {
    if (/[a-zA-Z]/.test(ch)) {
      out += capNext ? ch.toUpperCase() : ch.toLowerCase();
      capNext = false;
    } else {
      out += ch;
      capNext = /\s|\.|-|\//.test(ch);
    }
  }
  return out;
}

export function collectKnownCharacterNames(
  entities: ProductionEntity[],
  elements: ScriptElement[]
): string[] {
  const set = new Set<string>();
  entities
    .filter((e) => e.category === 'CHARACTER')
    .forEach((e) => {
      const n = e.name.trim().toUpperCase();
      if (n.length >= 2) set.add(n);
    });
  elements
    .filter((e) => e.type === 'CHARACTER')
    .forEach((e) => {
      const n = e.content.trim().toUpperCase();
      if (n.length >= 2) set.add(n);
    });
  return Array.from(set).sort((a, b) => b.length - a.length);
}

export interface CharacterMatchRange {
  start: number;
  end: number;
  canonicalName: string;
}

export function findCharacterMatches(
  line: string,
  sortedNamesUpper: string[]
): CharacterMatchRange[] {
  if (!line || sortedNamesUpper.length === 0) return [];
  const upper = line.toUpperCase();
  const occupied = new Array<boolean>(line.length).fill(false);
  const matches: CharacterMatchRange[] = [];
  const isWord = (c: string) => /[A-Za-z0-9_]/.test(c);

  for (const name of sortedNamesUpper) {
    let from = 0;
    while (from <= upper.length - name.length) {
      const idx = upper.indexOf(name, from);
      if (idx < 0) break;
      const end = idx + name.length;
      const leftOk = idx === 0 || !isWord(upper[idx - 1]);
      const rightOk = end === upper.length || !isWord(upper[end]);
      let busy = false;
      for (let i = idx; i < end; i++) {
        if (occupied[i]) { busy = true; break; }
      }
      if (leftOk && rightOk && !busy) {
        for (let i = idx; i < end; i++) occupied[i] = true;
        matches.push({ start: idx, end, canonicalName: name });
        from = end;
      } else {
        from = idx + 1;
      }
    }
  }
  return matches.sort((a, b) => a.start - b.start);
}

export function renumberScenes(elements: ScriptElement[]): ScriptElement[] {
  let count = 0;
  return elements.map((el, idx) => {
    if (el.type === 'SCENE_HEADING') {
      count += 1;
      return { ...el, orderIndex: idx, sceneNumber: count };
    }
    return { ...el, orderIndex: idx, sceneNumber: null };
  });
}

export function nextElementType(type: ElementType): ElementType {
  switch (type) {
    case 'CHARACTER':
    case 'PARENTHETICAL': return 'DIALOGUE';
    case 'SCENE_HEADING':
    case 'DIALOGUE':
    case 'ACTION':
    case 'SHOT': return 'ACTION';
    case 'TRANSITION': return 'SCENE_HEADING';
  }
}

export interface DialogueLine {
  speaker: string;
  text: string;
}

export function buildDialogueByScene(elements: ScriptElement[]): Record<string, DialogueLine[]> {
  const result: Record<string, DialogueLine[]> = {};
  let sceneId: string | null = null;
  let speaker = '';
  let paren: string | null = null;
  for (const el of [...elements].sort((a, b) => a.orderIndex - b.orderIndex)) {
    if (el.type === 'SCENE_HEADING') {
      sceneId = el.id;
      result[el.id] = result[el.id] ?? [];
      speaker = '';
      paren = null;
    } else if (el.type === 'CHARACTER') {
      if (el.content.trim()) speaker = el.content.trim();
    } else if (el.type === 'PARENTHETICAL') {
      paren = el.content.trim() || null;
    } else if (el.type === 'DIALOGUE') {
      if (sceneId && el.content.trim()) {
        const line = paren ? `(${paren}) ${el.content.trim()}` : el.content.trim();
        result[sceneId].push({ speaker: speaker || 'VOICE', text: line });
      }
      paren = null;
    }
  }
  return result;
}

/**
 * Resolves the scene heading owning a storyboard panel link. Panels may link either to a
 * SCENE_HEADING or to a SHOT inside that scene; shot-linked panels use the nearest preceding
 * scene heading for cards, dialogue, animatic and PDFs.
 */
export function resolveSceneHeadingForLink(
  linkedId: string | null | undefined,
  elements: ScriptElement[]
): ScriptElement | undefined {
  if (!linkedId) return undefined;
  const sorted = [...elements].sort((a, b) => a.orderIndex - b.orderIndex);
  const index = sorted.findIndex((e) => e.id === linkedId);
  if (index < 0) return undefined;
  const linked = sorted[index];
  if (linked.type === 'SCENE_HEADING') return linked;
  if (linked.type === 'SHOT') {
    for (let i = index; i >= 0; i -= 1) {
      if (sorted[i].type === 'SCENE_HEADING') return sorted[i];
    }
  }
  return undefined;
}

/**
 * Adds missing synced storyboard panels: one per SHOT element, falling back to one per
 * SCENE_HEADING for scenes with no shot lines. Existing panels are never modified. When a
 * legacy scene-linked panel already exists for a scene, it represents that scene's first
 * shot so no duplicate first frame is created.
 */
export function syncScriptPanels(
  elements: ScriptElement[],
  panels: StoryboardPanel[],
  projectId: string
): StoryboardPanel[] {
  const sortedElements = [...elements]
    .filter((e) => e.projectId === projectId)
    .sort((a, b) => a.orderIndex - b.orderIndex);
  const projectPanels = panels
    .filter((p) => p.projectId === projectId)
    .sort((a, b) => a.orderIndex - b.orderIndex);
  const linked = new Set(projectPanels.map((p) => p.linkedSceneId).filter(Boolean) as string[]);
  let nextIndex = projectPanels.reduce((max, p) => Math.max(max, p.orderIndex), -1) + 1;
  const added: StoryboardPanel[] = [];

  type Block = { heading: ScriptElement | null; items: ScriptElement[] };
  const blocks: Block[] = [];
  let current: Block | null = null;
  for (const el of sortedElements) {
    if (el.type === 'SCENE_HEADING') {
      current = { heading: el, items: [el] };
      blocks.push(current);
    } else if (current) {
      current.items.push(el);
    } else {
      const preamble = blocks[0];
      if (preamble && preamble.heading === null) preamble.items.push(el);
      else blocks.push({ heading: null, items: [el] });
    }
  }

  const addPanel = (linkedId: string) => {
    if (linked.has(linkedId)) return;
    linked.add(linkedId);
    added.push({
      id: crypto.randomUUID(),
      projectId,
      linkedSceneId: linkedId,
      orderIndex: nextIndex++,
      shotType: 'MEDIUM',
      cameraMovement: 'Static',
      imageRef: null,
      description: '',
      durationSec: 3,
      isCompleted: false,
      canvasX: null,
      canvasY: null,
      sceneData: null,
    });
  };

  for (const block of blocks) {
    const shots = block.items.filter((e) => e.type === 'SHOT');
    const headingId = block.heading?.id ?? null;
    if (!headingId) {
      shots.forEach((shot) => addPanel(shot.id));
      continue;
    }
    const headingHasPanel = linked.has(headingId);
    if (shots.length > 0) {
      shots.forEach((shot, index) => {
        if (index === 0 && headingHasPanel) return;
        addPanel(shot.id);
      });
    } else if (!headingHasPanel) {
      addPanel(headingId);
    }
  }
  return added;
}

export interface ShotSpeaker {
  name: string;
  dialogueCount: number;
}

export interface ShotListItem {
  id: string;
  index: number;
  label: string;
  sceneHeading: string | null;
  sceneNumber: number | null;
  location: string;
  detail: string | null;
  dialogueCount: number;
  speakers: ShotSpeaker[];
}

export function buildShotList(elements: ScriptElement[]): ShotListItem[] {
  const sorted = [...elements].sort((a, b) => a.orderIndex - b.orderIndex);
  const shots: Array<{
    id: string;
    label: string;
    sceneHeading: string | null;
    sceneNumber: number | null;
    detail: string | null;
    speakers: Map<string, number>;
    dialogueCount: number;
  }> = [];
  let current: (typeof shots)[number] | null = null;
  let sceneHeading: string | null = null;
  let sceneNumber: number | null = null;
  let character: string | null = null;

  for (const el of sorted) {
    if (el.type === 'SCENE_HEADING') {
      sceneHeading = el.content.trim() || null;
      sceneNumber = el.sceneNumber;
      current = null;
      character = null;
    } else if (el.type === 'CHARACTER') {
      character = el.content.trim().toUpperCase() || null;
    } else if (el.type === 'DIALOGUE') {
      if (current && el.content.trim()) {
        current.dialogueCount += 1;
        const name = character || 'OTHER';
        current.speakers.set(name, (current.speakers.get(name) ?? 0) + 1);
      }
    } else if (el.type === 'ACTION') {
      if (current && !current.detail && el.content.trim()) {
        current.detail = el.content.trim();
      }
    } else if (el.type === 'SHOT') {
      const label = el.content.trim();
      if (label) {
        current = {
          id: el.id,
          label,
          sceneHeading,
          sceneNumber,
          detail: null,
          speakers: new Map(),
          dialogueCount: 0,
        };
        shots.push(current);
        character = null;
      }
    }
  }

  return shots.map((s, idx) => ({
    id: s.id,
    index: idx,
    label: s.label,
    sceneHeading: s.sceneHeading,
    sceneNumber: s.sceneNumber,
    location: (s.sceneHeading ? sceneLocationPart(s.sceneHeading) : '') || 'No scene yet',
    detail: s.detail,
    dialogueCount: s.dialogueCount,
    speakers: Array.from(s.speakers.entries()).map(([name, dialogueCount]) => ({ name, dialogueCount })),
  }));
}

export interface CharacterMentionLine {
  sceneNumber: number | null;
  type: ElementType;
  text: string;
}

export interface CharacterMentionStat {
  name: string;
  actionCount: number;
  dialogueCount: number;
  totalCount: number;
  lines: CharacterMentionLine[];
}

export interface NameCount {
  name: string;
  count: number;
}

export interface ProjectStats {
  project: Project;
  characterCount: number;
  speakingCharacterCount: number;
  kitLocationCount: number;
  scriptLocationCount: number;
  sceneCount: number;
  shotCount: number;
  dialogueCount: number;
  dialogueWordCount: number;
  actionLineCount: number;
  totalLineCount: number;
  totalWordCount: number;
  pageCount: number;
  scriptRuntimeMinutes: number;
  storyboardRuntimeSeconds: number;
  estimatedRuntimeSeconds: number;
  elementCounts: Record<ElementType, number>;
  dialoguesPerCharacter: Array<{
    name: string;
    lineCount: number;
    wordCount: number;
    share: number;
    lines: Array<{
      sceneNumber: number | null;
      sceneHeading: string | null;
      parenthetical: string | null;
      text: string;
    }>;
  }>;
  characterMentions: CharacterMentionStat[];
  scenesPerLocation: NameCount[];
  panelCount: number;
  panelsWithArtCount: number;
  completedPanelCount: number;
  panelDurationTotalSec: number;
  panelDurationAvgSec: number;
  panelShotTypes: NameCount[];
  panelMovements: NameCount[];
  shotsPerLocation: NameCount[];
  mostUsedLocation: string | null;
  shots: ShotListItem[];
}

function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

function sortCounts(map: Map<string, number>): NameCount[] {
  return Array.from(map.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function buildProjectStats(
  project: Project,
  elements: ScriptElement[],
  panels: StoryboardPanel[],
  entities: ProductionEntity[]
): ProjectStats {
  const sorted = [...elements].sort((a, b) => a.orderIndex - b.orderIndex);
  const elementCounts: Record<ElementType, number> = {
    SCENE_HEADING: 0, SHOT: 0, ACTION: 0, CHARACTER: 0, DIALOGUE: 0, PARENTHETICAL: 0, TRANSITION: 0,
  };
  sorted.forEach((e) => { elementCounts[e.type] = (elementCounts[e.type] ?? 0) + 1; });

  let speaker: string | null = null;
  let currentSceneNumber: number | null = null;
  let currentSceneHeading: string | null = null;
  let currentParenthetical: string | null = null;
  let dialogueCount = 0;
  let dialogueWordCount = 0;
  let actionLineCount = 0;
  let totalWordCount = 0;
  const speakerLines = new Map<string, number>();
  const speakerWords = new Map<string, number>();
  const speakerDialogueLines = new Map<string, Array<{
    sceneNumber: number | null;
    sceneHeading: string | null;
    parenthetical: string | null;
    text: string;
  }>>();

  for (const el of sorted) {
    const content = el.content.trim();
    if (content) totalWordCount += countWords(content);
    if (el.type === 'SCENE_HEADING') {
      currentSceneNumber = el.sceneNumber ?? null;
      currentSceneHeading = content || null;
      speaker = null;
      currentParenthetical = null;
    } else if (el.type === 'CHARACTER') {
      speaker = content.toUpperCase() || null;
      currentParenthetical = null;
    } else if (el.type === 'PARENTHETICAL') {
      const cleaned = content.replace(/^[(\s]+|[)\s]+$/g, '');
      currentParenthetical = cleaned || null;
    } else if (el.type === 'DIALOGUE' && content) {
      const words = countWords(content);
      dialogueCount += 1;
      dialogueWordCount += words;
      const name = speaker || 'OTHER';
      speakerLines.set(name, (speakerLines.get(name) ?? 0) + 1);
      speakerWords.set(name, (speakerWords.get(name) ?? 0) + words);
      const list = speakerDialogueLines.get(name) ?? [];
      list.push({
        sceneNumber: currentSceneNumber,
        sceneHeading: currentSceneHeading,
        parenthetical: currentParenthetical,
        text: content,
      });
      speakerDialogueLines.set(name, list);
      currentParenthetical = null;
    } else if (el.type === 'ACTION' && content) {
      actionLineCount += 1;
      currentParenthetical = null;
    } else {
      currentParenthetical = null;
    }
  }

  const dialoguesPerCharacter = Array.from(speakerLines.entries())
    .map(([name, lineCount]) => ({
      name,
      lineCount,
      wordCount: speakerWords.get(name) ?? 0,
      share: dialogueCount > 0 ? lineCount / dialogueCount : 0,
      lines: speakerDialogueLines.get(name) ?? [],
    }))
    .sort((a, b) => b.lineCount - a.lineCount || a.name.localeCompare(b.name));

  const sceneLocs = new Map<string, number>();
  sorted.filter((e) => e.type === 'SCENE_HEADING').forEach((e) => {
    const loc = sceneLocationPart(e.content);
    if (loc) sceneLocs.set(loc, (sceneLocs.get(loc) ?? 0) + 1);
  });
  const scenesPerLocation = sortCounts(sceneLocs);

  const shots = buildShotList(sorted);
  const shotLocs = new Map<string, number>();
  shots.forEach((s) => shotLocs.set(s.location, (shotLocs.get(s.location) ?? 0) + 1));
  const shotsPerLocation = sortCounts(shotLocs);

  // Character mentions in Action & Dialogue
  const knownChars = collectKnownCharacterNames(entities, sorted);
  const mentionMap = new Map<string, CharacterMentionLine[]>();
  let curSceneNum: number | null = null;
  let seenScenes = 0;
  for (const el of sorted) {
    if (el.type === 'SCENE_HEADING') {
      seenScenes += 1;
      curSceneNum = el.sceneNumber ?? seenScenes;
    } else if ((el.type === 'ACTION' || el.type === 'DIALOGUE') && el.content.trim() && knownChars.length > 0) {
      const matches = findCharacterMatches(el.content.trim(), knownChars);
      const unique = new Set(matches.map((m) => m.canonicalName));
      unique.forEach((canonical) => {
        const list = mentionMap.get(canonical) ?? [];
        list.push({ sceneNumber: curSceneNum, type: el.type, text: el.content.trim() });
        mentionMap.set(canonical, list);
      });
    }
  }
  const characterMentions: CharacterMentionStat[] = Array.from(mentionMap.entries())
    .map(([canonical, lines]) => ({
      name: titleCaseCharacter(canonical),
      actionCount: lines.filter((l) => l.type === 'ACTION').length,
      dialogueCount: lines.filter((l) => l.type === 'DIALOGUE').length,
      totalCount: lines.length,
      lines,
    }))
    .sort((a, b) => b.totalCount - a.totalCount || a.name.localeCompare(b.name));

  const shotTypesMap = new Map<string, number>();
  const movesMap = new Map<string, number>();
  panels.forEach((p) => {
    const sl = shotTypeLabel(p.shotType);
    shotTypesMap.set(sl, (shotTypesMap.get(sl) ?? 0) + 1);
    const mv = p.cameraMovement.trim() || 'Static';
    movesMap.set(mv, (movesMap.get(mv) ?? 0) + 1);
  });

  const panelDurationTotalSec = panels.reduce((acc, p) => acc + (p.durationSec || 0), 0);
  const pageCount = totalWordCount > 0 ? Math.max(1, Math.ceil(totalWordCount / 300)) : 0;

  return {
    project,
    characterCount: entities.filter((e) => e.category === 'CHARACTER').length,
    speakingCharacterCount: speakerLines.size,
    kitLocationCount: entities.filter((e) => e.category === 'LOCATION').length,
    scriptLocationCount: sceneLocs.size,
    sceneCount: elementCounts.SCENE_HEADING,
    shotCount: shots.length,
    dialogueCount,
    dialogueWordCount,
    actionLineCount,
    totalLineCount: sorted.length,
    totalWordCount,
    pageCount,
    scriptRuntimeMinutes: pageCount,
    storyboardRuntimeSeconds: panelDurationTotalSec,
    estimatedRuntimeSeconds: pageCount > 0 ? pageCount * 60 : panelDurationTotalSec,
    elementCounts,
    dialoguesPerCharacter,
    characterMentions,
    scenesPerLocation,
    panelCount: panels.length,
    panelsWithArtCount: panels.filter((p) => Boolean(p.imageRef)).length,
    completedPanelCount: panels.filter((p) => p.isCompleted).length,
    panelDurationTotalSec,
    panelDurationAvgSec: panels.length > 0 ? Math.round(panelDurationTotalSec / panels.length) : 0,
    panelShotTypes: sortCounts(shotTypesMap),
    panelMovements: sortCounts(movesMap),
    shotsPerLocation,
    mostUsedLocation: scenesPerLocation[0]?.name ?? null,
    shots,
  };
}

export function safeFileBase(title: string): string {
  return title.trim().replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'FLEXDrafts';
}
