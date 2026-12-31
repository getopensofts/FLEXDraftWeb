import React, { useMemo, useState } from 'react';
import { ChevronDown, FileDown } from 'lucide-react';
import { ELEMENT_TYPES, ElementType, ProductionEntity, Project, ScriptElement, StoryboardPanel } from '../types/models';
import { buildProjectStats, formatRuntime } from '../lib/domain';
import { exportStatsPdf } from '../exporters/exporters';

interface Props {
  project: Project;
  elements: ScriptElement[];
  panels: StoryboardPanel[];
  entities: ProductionEntity[];
  onToast: (msg: string) => void;
}

const TABS = ['Overview', 'Script', 'Storyboard', 'Shots'] as const;
const COLOR_VAR: Record<ElementType, string> = {
  SCENE_HEADING: 'var(--el-scene)',
  SHOT: 'var(--el-shot)',
  ACTION: 'var(--el-action)',
  CHARACTER: 'var(--el-character)',
  DIALOGUE: 'var(--el-dialogue)',
  PARENTHETICAL: 'var(--el-paren)',
  TRANSITION: 'var(--el-transition)',
};

export const StatsPage: React.FC<Props> = ({ project, elements, panels, entities, onToast }) => {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Overview');
  const [expandedMention, setExpandedMention] = useState<string | null>(null);
  const stats = useMemo(() => buildProjectStats(project, elements, panels, entities), [project, elements, panels, entities]);

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div className="scroll-x" style={{ borderBottom: '1px solid color-mix(in srgb, var(--outline) 45%, transparent)', flexShrink: 0 }}>
        {TABS.map((t) => (
          <button key={t} className={`chip ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>{t}</button>
        ))}
        <span style={{ flex: 1 }} />
        <button
          className="btn btn-tonal btn-sm"
          onClick={() => { exportStatsPdf(project, elements, panels, entities, tab); onToast(`Exported ${tab} Stats PDF`); }}
        >
          <FileDown size={14} /> PDF
        </button>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '12px 12px 28px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {tab === 'Overview' && (
          <>
            <div className="tile-grid">
              {[
                ['Characters', stats.characterCount],
                ['Locations', stats.scriptLocationCount],
                ['Scenes', stats.sceneCount],
                ['Shots', stats.shotCount],
                ['Dialogue lines', stats.dialogueCount],
                ['Total words', stats.totalWordCount.toLocaleString()],
                ['Pages', stats.pageCount],
                ['Est. runtime', formatRuntime(stats.estimatedRuntimeSeconds)],
              ].map(([label, value]) => (
                <div key={String(label)} className="card" style={{ padding: '10px 12px' }}>
                  <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--primary)' }}>{value}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{label}</div>
                </div>
              ))}
            </div>
            <div className="card">
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--primary)', marginBottom: 6 }}>ESTIMATED RUNTIME</div>
              <StatRow label="From the script" value={stats.pageCount > 0 ? `${stats.scriptRuntimeMinutes} min · ${stats.pageCount} pages` : 'no script yet'} />
              <StatRow label="From the storyboard" value={`${formatRuntime(stats.storyboardRuntimeSeconds)} · ${stats.panelCount} panels`} />
            </div>
            <div className="card">
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--primary)', marginBottom: 6 }}>DIALOGUE BY CHARACTER</div>
              {stats.dialoguesPerCharacter.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No dialogue written yet.</div>
              ) : (
                stats.dialoguesPerCharacter.slice(0, 5).map((c) => (
                  <StatBar key={c.name} label={c.name} count={c.lineCount} max={stats.dialoguesPerCharacter[0].lineCount} text={`${c.lineCount} lines · ${Math.round(c.share * 100)}%`} />
                ))
              )}
            </div>
          </>
        )}

        {tab === 'Script' && (
          <>
            <div className="card">
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--primary)', marginBottom: 6 }}>ELEMENT BREAKDOWN</div>
              {ELEMENT_TYPES.map((t) => (
                <div key={t.value} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 0', fontSize: 13 }}>
                  <span style={{ width: 9, height: 9, borderRadius: 99, background: COLOR_VAR[t.value] }} />
                  <span style={{ flex: 1, color: COLOR_VAR[t.value], fontWeight: 600 }}>{t.label}</span>
                  <strong>{stats.elementCounts[t.value] ?? 0}</strong>
                </div>
              ))}
            </div>
            <div className="card">
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--primary)', marginBottom: 6 }}>CHARACTER MENTIONS (ACTION & DIALOGUE)</div>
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
          </>
        )}

        {tab === 'Storyboard' && (
          <>
            <div className="tile-grid">
              {[
                ['Panels', stats.panelCount],
                ['Saved PNG / Art', stats.panelsWithArtCount],
                ['Completed', stats.completedPanelCount],
                ['Total runtime', formatRuntime(stats.panelDurationTotalSec)],
              ].map(([label, value]) => (
                <div key={String(label)} className="card" style={{ padding: '10px 12px' }}>
                  <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--primary)' }}>{value}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{label}</div>
                </div>
              ))}
            </div>
            <div className="card">
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--primary)', marginBottom: 6 }}>SHOT TYPES</div>
              {stats.panelShotTypes.length === 0 ? <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No panels yet.</div> : stats.panelShotTypes.map((e) => (
                <StatBar key={e.name} label={e.name} count={e.count} max={stats.panelShotTypes[0].count} text={`${e.count} panels`} />
              ))}
            </div>
            <div className="card">
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--primary)', marginBottom: 6 }}>CAMERA MOVEMENTS</div>
              {stats.panelMovements.length === 0 ? <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No panels yet.</div> : stats.panelMovements.map((e) => (
                <StatBar key={e.name} label={e.name} count={e.count} max={stats.panelMovements[0].count} text={`${e.count} panels`} />
              ))}
            </div>
          </>
        )}

        {tab === 'Shots' && (
          <>
            <div className="card">
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--primary)', marginBottom: 6 }}>SHOTS BY LOCATION</div>
              {stats.shotsPerLocation.length === 0 ? <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No shots yet.</div> : stats.shotsPerLocation.map((e) => (
                <StatBar key={e.name} label={e.name} count={e.count} max={stats.shotsPerLocation[0].count} text={`${e.count} shots`} />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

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
