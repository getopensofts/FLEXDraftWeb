import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, FileDown, X } from 'lucide-react';
import { ELEMENT_TYPES, ElementType, ProductionEntity, Project, ScriptElement, StoryboardPanel } from '../types/models';
import { buildProjectStats, formatRuntime, NameCount } from '../lib/domain';
import { exportCharacterDialoguePdf, exportStatsPdf } from '../exporters/exporters';

interface Props {
  project: Project;
  elements: ScriptElement[];
  panels: StoryboardPanel[];
  entities: ProductionEntity[];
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

/**
 * The Stats tab: one scrollable page grouped into sections (snapshot, runtime, script,
 * storyboard, shots). Every number appears exactly once — sections only add detail that is not
 * already in the tiles above — and the whole page exports as one PDF.
 */
export const StatsPage: React.FC<Props> = ({ project, elements, panels, entities, onToast }) => {
  const [expandedMention, setExpandedMention] = useState<string | null>(null);
  const [selectedCharName, setSelectedCharName] = useState<string | null>(null);
  const stats = useMemo(() => buildProjectStats(project, elements, panels, entities), [project, elements, panels, entities]);
  const selectedChar = useMemo(
    () => stats.dialoguesPerCharacter.find((c) => c.name === selectedCharName) ?? null,
    [stats, selectedCharName]
  );

  const shotsByScene = useMemo<NameCount[]>(() => {
    const counts = new Map<string, number>();
    stats.shots.forEach((s) => {
      const key = s.sceneHeading || 'Not inside a scene yet';
      counts.set(key, (counts.get(key) ?? 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [stats]);

  const charactersUnderShots = useMemo<NameCount[]>(() => {
    const counts = new Map<string, number>();
    stats.shots.forEach((s) => s.speakers.forEach((sp) => counts.set(sp.name, (counts.get(sp.name) ?? 0) + sp.dialogueCount)));
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [stats]);

  const shotsWithDialogue = stats.shots.filter((s) => s.dialogueCount > 0).length;

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div
        style={{
          borderBottom: '1px solid color-mix(in srgb, var(--outline) 45%, transparent)',
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '8px 12px',
        }}
      >
        <span style={{ flex: 1, fontSize: 12, color: 'var(--text-muted)' }}>
          One page · nothing repeated · exports as a single PDF
        </span>
        <button
          className="btn btn-tonal btn-sm"
          onClick={() => { exportStatsPdf(project, elements, panels, entities); onToast('Stats PDF exported'); }}
        >
          <FileDown size={14} /> PDF
        </button>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '12px 12px 28px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <SectionTitle>Production snapshot</SectionTitle>
        <div className="tile-grid">
          {[
            ['Scenes', stats.sceneCount],
            ['Shots', stats.shotCount],
            ['Panels', stats.panelCount],
            ['Pages', stats.pageCount],
            ['Characters', stats.characterCount],
            ['Locations', stats.scriptLocationCount],
          ].map(([label, value]) => (
            <div key={String(label)} className="card" style={{ padding: '10px 12px' }}>
              <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--primary)' }}>{value}</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{label}</div>
            </div>
          ))}
        </div>

        <SectionTitle>Runtime &amp; pacing</SectionTitle>
        <div className="card">
          <StatRow
            label="Script estimate"
            value={stats.pageCount > 0 ? `${stats.scriptRuntimeMinutes} min · ${stats.pageCount} pages` : 'no script yet'}
          />
          <StatRow
            label="Storyboard total"
            value={`${formatRuntime(stats.storyboardRuntimeSeconds)} · ${stats.panelCount} panels`}
          />
          <StatRow label="Average per panel" value={`${stats.panelDurationAvgSec}s`} />
        </div>

        <SectionTitle>Script</SectionTitle>
        <div className="card">
          <CardHead>Element breakdown</CardHead>
          {ELEMENT_TYPES.map((t) => (
            <div key={t.value} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 0', fontSize: 13 }}>
              <span style={{ width: 9, height: 9, borderRadius: 99, background: COLOR_VAR[t.value] }} />
              <span style={{ flex: 1, color: COLOR_VAR[t.value], fontWeight: 600 }}>{t.label}</span>
              <strong>{stats.elementCounts[t.value] ?? 0}</strong>
            </div>
          ))}
        </div>
        <div className="card">
          <CardHead>Dialogue by character</CardHead>
          {stats.dialoguesPerCharacter.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No dialogue written yet.</div>
          ) : (
            <>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
                Tap a character name to preview their dialogues and export PDF.
              </div>
              {stats.dialoguesPerCharacter.map((c) => (
                <div
                  key={c.name}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedCharName(c.name)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedCharName(c.name); } }}
                  style={{ cursor: 'pointer', borderRadius: 8, padding: '2px 4px', margin: '0 -4px', display: 'flex', alignItems: 'center', gap: 4 }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <StatBar
                      label={c.name}
                      count={c.lineCount}
                      max={stats.dialoguesPerCharacter[0].lineCount}
                      text={`${c.lineCount} lines · ${Math.round(c.share * 100)}%`}
                    />
                  </div>
                  <ChevronRight size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                </div>
              ))}
            </>
          )}
        </div>
        <div className="card">
          <CardHead>Locations in script</CardHead>
          {stats.scenesPerLocation.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No scene headings yet.</div>
          ) : (
            stats.scenesPerLocation.map((l) => (
              <StatBar
                key={l.name}
                label={l.name}
                count={l.count}
                max={stats.scenesPerLocation[0].count}
                text={`${l.count} scene${l.count === 1 ? '' : 's'}`}
              />
            ))
          )}
        </div>
        <div className="card">
          <CardHead>Character appearances (action &amp; dialogue)</CardHead>
          {stats.characterMentions.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No character names mentioned in action or dialogue yet.</div>
          ) : (
            stats.characterMentions.map((m) => {
              const open = expandedMention === m.name;
              return (
                <div key={m.name} style={{ padding: '6px 0', borderBottom: '1px solid color-mix(in srgb, var(--outline) 35%, transparent)', cursor: 'pointer' }} onClick={() => setExpandedMention(open ? null : m.name)}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <strong style={{ flex: 1, color: 'var(--el-character)' }}>{m.name}</strong>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{m.totalCount} ({m.actionCount} act · {m.dialogueCount} dia)</span>
                    <ChevronDown size={15} style={{ transform: open ? 'rotate(180deg)' : 'none' }} />
                  </div>
                  {open && (
                    <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 5 }}>
                      {m.lines.map((l, i) => (
                        <div key={i} style={{ display: 'flex', gap: 6, fontSize: 12, alignItems: 'flex-start' }}>
                          <span className="badge" style={{ background: `color-mix(in srgb, ${l.type === 'DIALOGUE' ? 'var(--el-dialogue)' : 'var(--el-action)'} 16%, transparent)`, color: l.type === 'DIALOGUE' ? 'var(--el-dialogue)' : 'var(--el-action)' }}>
                            {l.type === 'DIALOGUE' ? 'DIA' : 'ACT'}
                          </span>
                          <div style={{ flex: 1 }}>
                            {l.sceneNumber && <span style={{ fontSize: 10, color: 'var(--text-muted)', marginRight: 5 }}>Sc.{l.sceneNumber}</span>}
                            <span style={{ fontStyle: l.type === 'DIALOGUE' ? 'italic' : 'normal', color: l.type === 'DIALOGUE' ? 'var(--el-dialogue)' : 'var(--el-action)' }}>{l.text}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <SectionTitle>Storyboard &amp; camera</SectionTitle>
        <div className="card">
          <CardHead>Progress</CardHead>
          <StatRow label="Completed" value={`${stats.completedPanelCount} of ${stats.panelCount}`} />
          <StatRow label="Saved PNG / Art" value={`${stats.panelsWithArtCount} of ${stats.panelCount}`} />
        </div>
        <div className="card">
          <CardHead>Shot types</CardHead>
          {stats.panelShotTypes.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No panels yet.</div>
          ) : (
            stats.panelShotTypes.map((e) => (
              <StatBar key={e.name} label={e.name} count={e.count} max={stats.panelShotTypes[0].count} text={`${e.count} panels`} />
            ))
          )}
        </div>
        <div className="card">
          <CardHead>Camera movements</CardHead>
          {stats.panelMovements.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No panels yet.</div>
          ) : (
            stats.panelMovements.map((e) => (
              <StatBar key={e.name} label={e.name} count={e.count} max={stats.panelMovements[0].count} text={`${e.count} panels`} />
            ))
          )}
        </div>

        <SectionTitle>Shots</SectionTitle>
        <div className="card">
          <CardHead>Coverage</CardHead>
          <StatRow label="Shots with dialogue" value={`${shotsWithDialogue} of ${stats.shotCount}`} />
          <StatRow label="Locations covered" value={`${stats.shotsPerLocation.length} of ${stats.scriptLocationCount}`} />
        </div>
        <div className="card">
          <CardHead>Shots by location</CardHead>
          {stats.shotsPerLocation.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No shots yet.</div>
          ) : (
            stats.shotsPerLocation.map((e) => (
              <StatBar key={e.name} label={e.name} count={e.count} max={stats.shotsPerLocation[0].count} text={`${e.count} shots`} />
            ))
          )}
        </div>
        <div className="card">
          <CardHead>Shots by scene</CardHead>
          {shotsByScene.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No shots yet.</div>
          ) : (
            shotsByScene.map((e) => (
              <StatBar key={e.name} label={e.name} count={e.count} max={shotsByScene[0].count} text={`${e.count} shots`} />
            ))
          )}
        </div>
        <div className="card">
          <CardHead>Characters under shots</CardHead>
          {charactersUnderShots.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No dialogue under any shot yet.</div>
          ) : (
            charactersUnderShots.map((e) => (
              <StatBar key={e.name} label={e.name} count={e.count} max={charactersUnderShots[0].count} text={`${e.count} lines`} />
            ))
          )}
        </div>
      </div>

      {selectedChar && (
        <div className="modal-backdrop" onClick={() => setSelectedCharName(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ display: 'flex', flexDirection: 'column', maxHeight: '85dvh' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--el-character)' }}>{selectedChar.name}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {selectedChar.lineCount} line{selectedChar.lineCount === 1 ? '' : 's'} · {selectedChar.wordCount} word{selectedChar.wordCount === 1 ? '' : 's'} · {Math.round(selectedChar.share * 100)}% of script
                </div>
              </div>
              <button className="icon-btn" onClick={() => setSelectedCharName(null)} aria-label="Close"><X size={18} /></button>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, padding: '4px 0' }}>
              {selectedChar.lines.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No dialogue lines found.</div>
              ) : (
                selectedChar.lines.map((line, i) => {
                  const prev = i > 0 ? selectedChar.lines[i - 1] : null;
                  const sceneKey = `${line.sceneNumber ?? ''}::${line.sceneHeading ?? ''}`;
                  const prevKey = prev ? `${prev.sceneNumber ?? ''}::${prev.sceneHeading ?? ''}` : '__NONE__';
                  const showScene = sceneKey !== prevKey;
                  return (
                    <React.Fragment key={i}>
                      {showScene && (
                        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--el-scene)', borderTop: i > 0 ? '1px solid color-mix(in srgb, var(--outline) 40%, transparent)' : 'none', paddingTop: i > 0 ? 8 : 0 }}>
                          {line.sceneHeading
                            ? `${line.sceneNumber ? `SC.${line.sceneNumber} — ` : ''}${line.sceneHeading}`
                            : 'NOT INSIDE A SCENE YET'}
                        </div>
                      )}
                      <div style={{ paddingLeft: 8 }}>
                        {line.parenthetical && (
                          <div style={{ fontSize: 11, color: 'var(--el-paren)', fontStyle: 'italic' }}>
                            ({line.parenthetical})
                          </div>
                        )}
                        <div style={{ fontSize: 13, color: 'var(--el-dialogue)', fontStyle: 'italic', lineHeight: 1.4 }}>
                          <span style={{ fontStyle: 'normal', fontWeight: 700, color: 'var(--text-muted)', marginRight: 6 }}>{i + 1}.</span>
                          {line.text}
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12, paddingTop: 10, borderTop: '1px solid color-mix(in srgb, var(--outline) 40%, transparent)' }}>
              <button className="btn btn-outline btn-sm" onClick={() => setSelectedCharName(null)}>Close</button>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => {
                  exportCharacterDialoguePdf(project, selectedChar);
                  onToast(`Exported ${selectedChar.name} dialogue PDF`);
                }}
              >
                <FileDown size={14} /> Export PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const SectionTitle: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 0.4, color: 'var(--primary)', padding: '10px 2px 0' }}>
    {children}
  </div>
);

const CardHead: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--primary)', marginBottom: 6 }}>{children}</div>
);

const StatRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '3px 0' }}>
    <span>{label}</span>
    <strong style={{ color: 'var(--primary)' }}>{value}</strong>
  </div>
);

const StatBar: React.FC<{ label: string; count: number; max: number; text: string }> = ({ label, count, max, text }) => (
  <div style={{ margin: '6px 0' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
      <span>{label}</span>
      <strong style={{ color: 'var(--primary)' }}>{text}</strong>
    </div>
    <div className="stat-bar-track">
      <div className="stat-bar-fill" style={{ width: `${max > 0 ? Math.min(100, (count / max) * 100) : 0}%` }} />
    </div>
  </div>
);
