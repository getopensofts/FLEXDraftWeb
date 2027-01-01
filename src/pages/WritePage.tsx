import React, { useMemo, useRef, useState } from 'react';
import { Check, Copy, FileDown, Redo2, Tag, Trash2, Undo2 } from 'lucide-react';
import {
  ELEMENT_TYPES,
  ENTITY_CATEGORIES,
  ElementType,
  EntityCategory,
  ProductionEntity,
  Project,
  SHOT_TYPES,
  ScriptElement,
  ScriptTag,
  elementMeta,
} from '../types/models';
import {
  collectKnownCharacterNames,
  findCharacterMatches,
  nextElementType,
  renumberScenes,
  sceneLocationPart,
  scenePrefixOf,
  titleCaseCharacter,
} from '../lib/domain';
import { exportScreenplayPdf } from '../exporters/exporters';

interface Props {
  project: Project;
  elements: ScriptElement[];
  entities: ProductionEntity[];
  tags: ScriptTag[];
  fontSize: number;
  saving: boolean;
  onChangeElements: (next: ScriptElement[]) => void;
  onAddTag: (elementId: string, category: EntityCategory, name: string, taggedText: string) => void;
  onToast: (msg: string) => void;
}

const COLOR_VAR: Record<ElementType, string> = {
  SCENE_HEADING: 'var(--el-scene)',
  SHOT: 'var(--el-shot)',
  ACTION: 'var(--el-action)',
  CHARACTER: 'var(--el-character)',
  DIALOGUE: 'var(--el-dialogue)',
  PARENTHETICAL: 'var(--el-paren)',
  TRANSITION: 'var(--el-transition)',
};

const TIMES_OF_DAY = ['DAY', 'NIGHT', 'DAWN', 'DUSK', 'SUNSET', 'LATER', 'MOMENTS LATER', 'CONTINUOUS'];

const ELEMENT_PADDING: Record<ElementType, { start: number; end: number }> = {
  SCENE_HEADING: { start: 0, end: 0 },
  SHOT: { start: 0, end: 0 },
  ACTION: { start: 0, end: 0 },
  DIALOGUE: { start: 48, end: 48 },
  PARENTHETICAL: { start: 48, end: 48 },
  CHARACTER: { start: 0, end: 0 },
  TRANSITION: { start: 0, end: 0 },
};

const SCENE_START_RE = /^(INT\.|EXT\.|INT\/EXT\.|INT\.\/EXT\.)/i;
const SHOT_START_RE = /^(wide|medium|close[- ]?up|extreme close[- ]?up|long|establishing|two|over[- ]the[- ]shoulder|pov|tracking|pan|tilt|zoom|dolly|drone|aerial|macro|cutaway|insert|full|medium wide|medium close[- ]?up|.*?)\s+shot\s*-/i;

const detectActionAutoType = (raw: string): ElementType | null => {
  const trimmedStart = raw.trimStart();
  if (!trimmedStart) return null;
  if (SCENE_START_RE.test(trimmedStart)) return 'SCENE_HEADING';
  if (SHOT_START_RE.test(trimmedStart)) return 'SHOT';
  return null;
};

export const WritePage: React.FC<Props> = ({
  project,
  elements,
  entities,
  fontSize,
  saving,
  onChangeElements,
  onAddTag,
  onToast,
}) => {
  const [focusedId, setFocusedId] = useState<string | null>(elements[0]?.id ?? null);
  const [undoStack, setUndoStack] = useState<ScriptElement[][]>([]);
  const [redoStack, setRedoStack] = useState<ScriptElement[][]>([]);
  const [tagModal, setTagModal] = useState<{ elementId: string; text: string } | null>(null);
  const [tagCategory, setTagCategory] = useState<EntityCategory>('PROP');
  const [tagName, setTagName] = useState('');
  const [tagText, setTagText] = useState('');
  const inputRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});

  const sorted = useMemo(() => [...elements].sort((a, b) => a.orderIndex - b.orderIndex), [elements]);
  const focused = sorted.find((e) => e.id === focusedId) ?? null;

  const knownChars = useMemo(() => collectKnownCharacterNames(entities, sorted), [entities, sorted]);
  const kitLocations = useMemo(
    () => Array.from(new Set(entities.filter((e) => e.category === 'LOCATION').map((e) => e.name.trim().toUpperCase()).filter(Boolean))),
    [entities]
  );

  const commit = (next: ScriptElement[], focusTarget?: string) => {
    setUndoStack((prev) => [...prev.slice(-59), sorted]);
    setRedoStack([]);
    const renum = renumberScenes(next);
    onChangeElements(renum);
    if (focusTarget) {
      setFocusedId(focusTarget);
      requestAnimationFrame(() => inputRefs.current[focusTarget]?.focus());
    }
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, sorted]);
    onChangeElements(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, sorted]);
    onChangeElements(next);
  };

  const formatLineContent = (type: ElementType, raw: string): string => {
    if (type === 'SCENE_HEADING' || type === 'CHARACTER' || type === 'TRANSITION' || type === 'SHOT') {
      return raw.toUpperCase();
    }
    if (type === 'PARENTHETICAL') {
      return raw.replace(/[()]/g, '').toLowerCase();
    }
    return raw;
  };

  const handleUpdateLine = (id: string, value: string) => {
    const clean = value.replace(/\n/g, ' ');
    const current = sorted.find((el) => el.id === id);
    if (!current) return;
    let nextType = current.type;
    let nextContent = formatLineContent(current.type, clean);
    if (current.type === 'ACTION') {
      const detected = detectActionAutoType(nextContent);
      if (detected) {
        nextType = detected;
        nextContent = nextContent.toUpperCase();
      }
    }
    const next = sorted.map((el) =>
      el.id === id ? { ...el, type: nextType, content: nextContent } : el
    );
    if (nextType !== current.type) {
      // Keep the typed Action line as its own undo entry so Undo reverts the automatic
      // type switch cleanly without losing the text.
      const preConversion = renumberScenes(
        sorted.map((el) => (el.id === id ? { ...el, type: current.type, content: formatLineContent(current.type, clean) } : el))
      );
      setUndoStack((prev) => [...prev.slice(-59), preConversion]);
      setRedoStack([]);
    }
    onChangeElements(renumberScenes(next));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>, el: ScriptElement, idx: number) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const trimmed = el.content.trim();
      const isCharacterCue = el.type === 'ACTION' && trimmed.length > 0 && knownChars.some((name) => name.toLowerCase() === trimmed.toLowerCase());
      const isBlankShot = el.type === 'SHOT' && !trimmed;
      const sourceType = isCharacterCue ? 'CHARACTER' : isBlankShot ? 'ACTION' : el.type;
      const base = isCharacterCue
        ? sorted.map((item) => (item.id === el.id ? { ...item, type: 'CHARACTER' as ElementType, content: trimmed.toUpperCase() } : item))
        : isBlankShot
          ? sorted.map((item) => (item.id === el.id ? { ...item, type: 'ACTION' as ElementType } : item))
          : sorted;
      const nextType = nextElementType(sourceType);
      const newId = crypto.randomUUID();
      const copy = [...base];
      copy.splice(idx + 1, 0, {
        id: newId,
        projectId: project.id,
        orderIndex: idx + 1,
        type: nextType,
        content: '',
        sceneNumber: null,
      });
      commit(copy, newId);
    } else if (e.key === 'Backspace' && el.content === '' && sorted.length > 1) {
      e.preventDefault();
      const prevEl = sorted[Math.max(0, idx - 1)];
      commit(sorted.filter((x) => x.id !== el.id), prevEl?.id);
    }
  };

  const handlePill = (type: ElementType) => {
    const idx = sorted.findIndex((e) => e.id === focusedId);
    const cur = idx >= 0 ? sorted[idx] : null;
    if (cur && !cur.content.trim()) {
      const next = sorted.map((e) => (e.id === cur.id ? { ...e, type, content: formatLineContent(type, e.content) } : e));
      commit(next, cur.id);
    } else {
      const newId = crypto.randomUUID();
      const copy = [...sorted];
      copy.splice(idx >= 0 ? idx + 1 : copy.length, 0, {
        id: newId,
        projectId: project.id,
        orderIndex: 0,
        type,
        content: '',
        sceneNumber: null,
      });
      commit(copy, newId);
    }
  };

  const copyTagged = async () => {
    const text = sorted
      .filter((e) => e.content.trim())
      .map((e) => `[${e.type === 'SCENE_HEADING' ? 'SCENE' : e.type}] ${e.content.trim()}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      onToast('Copied script with tags');
    } catch {
      onToast('Could not access clipboard');
    }
  };

  const renderHighlighted = (el: ScriptElement) => {
    const color = COLOR_VAR[el.type];
    const isChar = el.type === 'CHARACTER';
    const isDialogue = el.type === 'DIALOGUE';
    const isBold = el.type === 'SCENE_HEADING' || el.type === 'SHOT' || isChar;
    if (!el.content) {
      return <span style={{ opacity: 0.42, color }}>{elementMeta(el.type).hint}</span>;
    }
    const content = el.type === 'PARENTHETICAL' ? `(${el.content.toLowerCase()})` : el.content;
    if ((el.type === 'ACTION' || isDialogue) && knownChars.length > 0) {
      const matches = findCharacterMatches(content, knownChars);
      if (matches.length > 0) {
        const parts: React.ReactNode[] = [];
        let cursor = 0;
        matches.forEach((m, i) => {
          if (m.start > cursor) parts.push(<span key={`t${i}`}>{content.slice(cursor, m.start)}</span>);
          parts.push(
            <strong
              key={`c${i}`}
              style={{
                color: 'var(--el-character)',
                fontWeight: 700,
                fontStyle: isDialogue ? 'italic' : 'normal',
              }}
            >
              {titleCaseCharacter(content.slice(m.start, m.end))}
            </strong>
          );
          cursor = m.end;
        });
        if (cursor < content.length) parts.push(<span key="tail">{content.slice(cursor)}</span>);
        return <span style={{ color, fontWeight: isBold ? 700 : 400, fontStyle: isDialogue ? 'italic' : 'normal' }}>{parts}</span>;
      }
    }
    return <span style={{ color, fontWeight: isBold ? 700 : 400, fontStyle: isDialogue ? 'italic' : 'normal' }}>{content}</span>;
  };

  const sceneCount = sorted.filter((e) => e.type === 'SCENE_HEADING').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      {/* Status Toolbar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderBottom: '1px solid color-mix(in srgb, var(--outline) 45%, transparent)', flexShrink: 0 }}>
        <Check size={14} style={{ color: 'var(--primary)' }} />
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{saving ? 'Syncing text…' : 'Saved'}</span>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 11, color: 'var(--text-muted)', marginRight: 4 }}>{sceneCount} scene{sceneCount === 1 ? '' : 's'}</span>
        <button className="icon-btn" onClick={handleUndo} disabled={undoStack.length === 0} title="Undo"><Undo2 size={17} /></button>
        <button className="icon-btn" onClick={handleRedo} disabled={redoStack.length === 0} title="Redo"><Redo2 size={17} /></button>
        <button className="icon-btn" onClick={copyTagged} title="Copy with tags"><Copy size={16} /></button>
        <button
          className="btn btn-tonal btn-sm"
          onClick={() => { exportScreenplayPdf(project, sorted, entities, false); onToast('Exported colored Screenplay PDF'); }}
        >
          <FileDown size={14} /> PDF
        </button>
      </div>

      {/* Unified Script Sheet */}
      <div className="editor-scroll">
        <div className="editor-page">
          {sorted.map((el, idx) => {
            const isFocused = el.id === focusedId;
            const color = COLOR_VAR[el.type];
            const align =
              el.type === 'TRANSITION'
                ? 'right'
                : el.type === 'CHARACTER' || el.type === 'DIALOGUE' || el.type === 'PARENTHETICAL'
                  ? 'center'
                  : 'left';
            const isDialogue = el.type === 'DIALOGUE';
            const isParen = el.type === 'PARENTHETICAL';
            const padding = ELEMENT_PADDING[el.type];
            const displayValue = isParen ? el.content.toLowerCase() : el.content;
            const label = el.type === 'SCENE_HEADING' ? (el.sceneNumber ? `S${el.sceneNumber}` : 'SCN') : elementMeta(el.type).gutter;

            return (
              <div
                key={el.id}
                className="editor-row"
                style={{ background: isFocused ? `color-mix(in srgb, ${color} 9%, transparent)` : 'transparent' }}
              >
                <button
                  type="button"
                  className="editor-gutter"
                  style={{
                    color,
                    background: isFocused ? `color-mix(in srgb, ${color} 16%, transparent)` : 'transparent',
                  }}
                  onClick={() => {
                    setFocusedId(el.id);
                    requestAnimationFrame(() => inputRefs.current[el.id]?.focus());
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setTagName(el.content.slice(0, 48));
                    setTagText(el.content);
                    setTagModal({ elementId: el.id, text: el.content });
                  }}
                  title="Tap to focus"
                >
                  {label}
                </button>

                <div
                  className="editor-content"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    cursor: 'text',
                    boxSizing: 'border-box',
                    paddingLeft: padding.start,
                    paddingRight: padding.end,
                    textAlign: align,
                  }}
                  onClick={() => {
                    setFocusedId(el.id);
                    requestAnimationFrame(() => inputRefs.current[el.id]?.focus());
                  }}
                >
                  {isFocused && (el.type === 'ACTION' || isDialogue) ? (
                    <div className="editor-input-wrap" style={{ position: 'relative', width: '100%' }}>
                      <div
                        aria-hidden="true"
                        className="script-font editor-input-mirror"
                        style={{
                          boxSizing: 'border-box',
                          width: '100%',
                          padding: '4px 0',
                          minHeight: fontSize * 1.6,
                          fontSize,
                          lineHeight: 1.4,
                          letterSpacing: 0,
                          fontKerning: 'none',
                          fontVariantLigatures: 'none',
                          textAlign: align,
                          fontWeight: 400,
                          fontStyle: isDialogue ? 'italic' : 'normal',
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                          pointerEvents: 'none',
                        }}
                      >
                        {renderHighlighted(el)}
                      </div>
                      <textarea
                        ref={(node) => { inputRefs.current[el.id] = node; }}
                        className="editor-line-input script-font"
                        rows={1}
                        value={displayValue}
                        spellCheck={false}
                        onFocus={() => setFocusedId(el.id)}
                        onChange={(e) => handleUpdateLine(el.id, e.target.value)}
                        onKeyDown={(e) => handleKeyDown(e, el, idx)}
                        style={{
                          position: 'absolute',
                          inset: 0,
                          width: '100%',
                          height: '100%',
                          boxSizing: 'border-box',
                          margin: 0,
                          padding: '4px 0',
                          fontSize,
                          lineHeight: 1.4,
                          letterSpacing: 0,
                          fontKerning: 'none',
                          fontVariantLigatures: 'none',
                          color: 'transparent',
                          WebkitTextFillColor: 'transparent',
                          caretColor: color,
                          textAlign: align,
                          fontWeight: 400,
                          fontStyle: isDialogue ? 'italic' : 'normal',
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                        }}
                      />
                    </div>
                  ) : isFocused ? (
                    <textarea
                      ref={(node) => { inputRefs.current[el.id] = node; }}
                      className="editor-line-input script-font"
                      rows={Math.max(1, Math.ceil((el.content.length + 1) / 58))}
                      value={displayValue}
                      placeholder={elementMeta(el.type).hint}
                      onFocus={() => setFocusedId(el.id)}
                      onChange={(e) => handleUpdateLine(el.id, e.target.value)}
                      onKeyDown={(e) => handleKeyDown(e, el, idx)}
                      style={{
                        width: '100%',
                        fontSize,
                        color,
                        textAlign: align,
                        fontWeight: el.type === 'SCENE_HEADING' || el.type === 'CHARACTER' || el.type === 'SHOT' ? 700 : 400,
                        fontStyle: isDialogue ? 'italic' : 'normal',
                      }}
                    />
                  ) : (
                    <div
                      className="script-font"
                      style={{
                        padding: '4px 0',
                        minHeight: fontSize * 1.6,
                        fontSize,
                        lineHeight: 1.4,
                        textAlign: align,
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                      }}
                    >
                      {renderHighlighted(el)}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Contextual Suggestions + Sticky Element Pill Bar */}
      <div className="editor-bottom-bar">
        {focused?.type === 'SHOT' && !focused.content.trim() && (
          <div className="scroll-x" style={{ paddingBottom: 2 }}>
            {SHOT_TYPES.map((s) => (
              <button
                key={s.value}
                className="chip active"
                onClick={() => commit(sorted.map((e) => (e.id === focused.id ? { ...e, content: s.label.toUpperCase() } : e)), focused.id)}
              >
                {s.label}
              </button>
            ))}
          </div>
        )}
        {focused?.type === 'SCENE_HEADING' && (
          <div className="scroll-x" style={{ paddingBottom: 2 }}>
            {!focused.content.trim()
              ? ['INT.', 'EXT.', 'INT./EXT.'].map((p) => (
                <button key={p} className="chip active" onClick={() => commit(sorted.map((e) => (e.id === focused.id ? { ...e, content: `${p} ` } : e)), focused.id)}>
                  {p}
                </button>
              ))
              : scenePrefixOf(focused.content) && !sceneLocationPart(focused.content)
                ? kitLocations.map((loc) => (
                  <button key={loc} className="chip active" onClick={() => commit(sorted.map((e) => (e.id === focused.id ? { ...e, content: `${e.content.trim()} ${loc} - ` } : e)), focused.id)}>
                    {loc}
                  </button>
                ))
                : TIMES_OF_DAY.map((t) => (
                  <button key={t} className="chip" onClick={() => commit(sorted.map((e) => (e.id === focused.id ? { ...e, content: `${e.content.replace(/\s*-\s*$/, '')} - ${t}` } : e)), focused.id)}>
                    {t}
                  </button>
                ))}
          </div>
        )}
        {focused?.type === 'CHARACTER' && knownChars.length > 0 && (
          <div className="scroll-x" style={{ paddingBottom: 2 }}>
            {knownChars.slice(0, 12).map((name) => (
              <button key={name} className="chip active" onClick={() => commit(sorted.map((e) => (e.id === focused.id ? { ...e, content: name } : e)), focused.id)}>
                {name}
              </button>
            ))}
          </div>
        )}
        <div className="scroll-x">
          {ELEMENT_TYPES.map((t) => (
            <button
              key={t.value}
              type="button"
              className="pill"
              style={{
                background: `color-mix(in srgb, ${COLOR_VAR[t.value]} 15%, transparent)`,
                color: COLOR_VAR[t.value],
              }}
              onClick={() => handlePill(t.value)}
            >
              [{t.label}]
            </button>
          ))}
          <button
            type="button"
            className="pill"
            disabled={!focused}
            style={{ background: 'var(--tertiary-container)', color: 'var(--text)' }}
            onClick={() => {
              if (!focused) return;
              setTagName(focused.content.slice(0, 48));
              setTagText(focused.content);
              setTagModal({ elementId: focused.id, text: focused.content });
            }}
          >
            <Tag size={12} style={{ marginRight: 4, verticalAlign: -1 }} />[Tag]
          </button>
        </div>
      </div>

      {tagModal && (
        <div className="modal-backdrop" onClick={() => setTagModal(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 8px' }}>Tag for Pre-Production</h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
              {ENTITY_CATEGORIES.map((c) => (
                <button key={c.value} className={`chip ${tagCategory === c.value ? 'active' : ''}`} onClick={() => setTagCategory(c.value)}>
                  {c.label}
                </button>
              ))}
            </div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>
              Name
              <input className="input" style={{ marginTop: 4, marginBottom: 10 }} value={tagName} onChange={(e) => setTagName(e.target.value)} />
            </label>
            <label style={{ fontSize: 12, fontWeight: 600 }}>
              Tagged Text
              <textarea className="textarea" rows={2} style={{ marginTop: 4 }} value={tagText} onChange={(e) => setTagText(e.target.value)} />
            </label>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 }}>
              <button
                className="btn btn-ghost"
                style={{ color: 'var(--error)' }}
                onClick={() => {
                  if (sorted.length > 1) commit(sorted.filter((x) => x.id !== tagModal.elementId));
                  setTagModal(null);
                }}
              >
                <Trash2 size={15} /> Delete line
              </button>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-outline" onClick={() => setTagModal(null)}>Cancel</button>
                <button
                  className="btn btn-primary"
                  disabled={!tagName.trim()}
                  onClick={() => {
                    onAddTag(tagModal.elementId, tagCategory, tagName.trim(), tagText.trim() || tagName.trim());
                    setTagModal(null);
                  }}
                >
                  Save Tag
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
