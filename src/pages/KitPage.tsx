import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  FileDown,
  FileText,
  FolderArchive,
  Image as ImageIcon,
  Pause,
  Play,
  Plus,
  Square,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  ENTITY_CATEGORIES,
  EntityCategory,
  ProductionEntity,
  Project,
  ScriptElement,
  ScriptTag,
  StoryboardPanel,
} from '../types/models';
import { LocalImage } from '../components/LocalImage';
import { makeMediaRef, saveLocalMediaBlob } from '../storage/localMedia';
import {
  exportFdx,
  exportFlexDraftFile,
  exportMediaFolderZip,
  exportScreenplayPdf,
  exportShotsPdf,
  exportStatsPdf,
  exportStoryboardPdf,
  exportTxt,
  importMediaFolderZip,
  parseFdx,
} from '../exporters/exporters';

interface Props {
  project: Project;
  elements: ScriptElement[];
  panels: StoryboardPanel[];
  entities: ProductionEntity[];
  tags: ScriptTag[];
  onChangeEntities: (next: ProductionEntity[]) => void;
  onReplaceElements: (next: ScriptElement[]) => void;
  onToast: (msg: string) => void;
}

type KitTab = 'CAST' | 'BREAKDOWN' | 'READ' | 'EXPORT';

function voiceProfileFor(name: string): { rate: number; pitch: number } {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  const n = Math.abs(hash);
  return {
    rate: 0.92 + (n % 5) * 0.04,
    pitch: 0.8 + (n % 7) * 0.08,
  };
}

export const KitPage: React.FC<Props> = ({
  project,
  elements,
  panels,
  entities,
  tags,
  onChangeEntities,
  onReplaceElements,
  onToast,
}) => {
  const [tab, setTab] = useState<KitTab>('CAST');
  const [categoryFilter, setCategoryFilter] = useState<EntityCategory>('CHARACTER');
  const [editing, setEditing] = useState<ProductionEntity | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  // Table Read state
  const [readIdx, setReadIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const playingRef = useRef(false);
  const fdxInputRef = useRef<HTMLInputElement | null>(null);
  const mediaZipInputRef = useRef<HTMLInputElement | null>(null);
  const entityFileInputRef = useRef<HTMLInputElement | null>(null);
  const entityCamInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const loadVoices = () => {
      if ('speechSynthesis' in window) setVoices(window.speechSynthesis.getVoices());
    };
    loadVoices();
    if ('speechSynthesis' in window) {
      window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
      return () => {
        window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
        window.speechSynthesis.cancel();
      };
    }
  }, []);

  const readableLines = useMemo(() => {
    const sorted = [...elements].sort((a, b) => a.orderIndex - b.orderIndex);
    let currentSpeaker = 'NARRATOR';
    return sorted
      .filter((e) => e.content.trim().length > 0)
      .map((el) => {
        if (el.type === 'CHARACTER') currentSpeaker = el.content.trim().toUpperCase();
        const speaker = el.type === 'DIALOGUE' ? currentSpeaker : 'NARRATOR';
        return { el, speaker };
      });
  }, [elements]);

  const stopReading = () => {
    playingRef.current = false;
    setIsPlaying(false);
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  };

  const speakFrom = (index: number) => {
    if (!('speechSynthesis' in window)) {
      onToast('Speech synthesis is not supported in this browser.');
      return;
    }
    if (index < 0 || index >= readableLines.length) {
      stopReading();
      return;
    }
    window.speechSynthesis.cancel();
    setReadIdx(index);
    const { el, speaker } = readableLines[index];
    const text = el.type === 'CHARACTER' ? `${el.content}.` : el.content;
    const utter = new SpeechSynthesisUtterance(text);

    const matchedEntity = entities.find(
      (e) => e.category === 'CHARACTER' && e.name.trim().toUpperCase() === speaker
    );
    if (matchedEntity?.ttsVoiceName) {
      const v = voices.find((x) => x.name === matchedEntity.ttsVoiceName);
      if (v) utter.voice = v;
    }
    const profile = voiceProfileFor(speaker);
    utter.rate = profile.rate;
    utter.pitch = el.type === 'SCENE_HEADING' ? 0.92 : profile.pitch;

    utter.onend = () => {
      if (playingRef.current) speakFrom(index + 1);
    };
    utter.onerror = () => {
      if (playingRef.current) speakFrom(index + 1);
    };
    window.speechSynthesis.speak(utter);
  };

  const startReading = (fromIdx = readIdx) => {
    if (readableLines.length === 0) return;
    playingRef.current = true;
    setIsPlaying(true);
    speakFrom(fromIdx);
  };

  const filteredEntities = useMemo(
    () => entities.filter((e) => e.category === categoryFilter).sort((a, b) => a.name.localeCompare(b.name)),
    [entities, categoryFilter]
  );

  const openNewEntity = () => {
    setIsNew(true);
    setEditing({
      id: crypto.randomUUID(),
      projectId: project.id,
      category: categoryFilter,
      name: '',
      notes: '',
      imageRef: null,
      ttsVoiceName: null,
    });
  };

  const saveEntity = () => {
    if (!editing) return;
    if (!editing.name.trim()) {
      onToast('Please enter a name.');
      return;
    }
    const clean = { ...editing, name: editing.name.trim() };
    const next = isNew
      ? [...entities, clean]
      : entities.map((e) => (e.id === clean.id ? clean : e));
    onChangeEntities(next);
    setEditing(null);
    onToast(isNew ? `Added ${clean.name}` : `Updated ${clean.name}`);
  };

  const deleteEntity = (id: string) => {
    onChangeEntities(entities.filter((e) => e.id !== id));
    setEditing(null);
    onToast('Item removed');
  };

  const handleEntityPhoto = async (file: File | undefined) => {
    if (!file || !editing) return;
    const ext = file.type.includes('png') ? 'png' : 'jpg';
    const ref = makeMediaRef('images', project.id, ext);
    await saveLocalMediaBlob(ref, file);
    setEditing({ ...editing, imageRef: ref });
    setRefreshKey((k) => k + 1);
    onToast('Photo saved (auto-compressed & synced).');
  };

  const breakdownGroups = useMemo(() => {
    return ENTITY_CATEGORIES.map((cat) => {
      const items = entities.filter((e) => e.category === cat.value).map((ent) => {
        const count = tags.filter((t) => t.entityId === ent.id).length;
        return { entity: ent, count };
      });
      return { ...cat, items };
    });
  }, [entities, tags]);

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* Kit Sub-tabs */}
      <div className="scroll-x" style={{ borderBottom: '1px solid color-mix(in srgb, var(--outline) 45%, transparent)' }}>
        {(
          [
            ['CAST', 'Cast & Locations'],
            ['BREAKDOWN', 'Breakdown'],
            ['READ', 'Table Read'],
            ['EXPORT', 'Export / Import'],
          ] as Array<[KitTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            className={`chip ${tab === key ? 'active' : ''}`}
            onClick={() => { if (tab === 'READ' && key !== 'READ') stopReading(); setTab(key); }}
          >
            {label}
          </button>
        ))}
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: 14 }}>
        {/* CAST & LOCATIONS */}
        {tab === 'CAST' && (
          <div style={{ maxWidth: 920, margin: '0 auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
              <div className="scroll-x" style={{ padding: 0 }}>
                {ENTITY_CATEGORIES.map((c) => (
                  <button
                    key={c.value}
                    className={`chip ${categoryFilter === c.value ? 'active' : ''}`}
                    onClick={() => setCategoryFilter(c.value)}
                  >
                    {c.plural} ({entities.filter((e) => e.category === c.value).length})
                  </button>
                ))}
              </div>
              <button className="btn btn-primary btn-sm" onClick={openNewEntity}>
                <Plus size={15} /> Add {ENTITY_CATEGORIES.find((c) => c.value === categoryFilter)?.label}
              </button>
            </div>

            {filteredEntities.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                No {ENTITY_CATEGORIES.find((c) => c.value === categoryFilter)?.plural.toLowerCase()} yet. Characters and locations written in the script are added here automatically; tap <strong>Add</strong> to create one manually. Photos auto-compress under 500 KB and sync privately.
              </div>
            ) : (
              <div className="board-grid">
                {filteredEntities.map((ent) => (
                  <div
                    key={ent.id}
                    className="card"
                    style={{ padding: 10, cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 8 }}
                    onClick={() => { setIsNew(false); setEditing({ ...ent }); }}
                  >
                    <div style={{ width: '100%', aspectRatio: '4 / 3', borderRadius: 10, overflow: 'hidden', background: 'var(--surface-var)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <LocalImage
                        imageRef={ent.imageRef}
                        refreshKey={refreshKey}
                        alt={ent.name}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        fallback={<ImageIcon size={26} color="var(--text-muted)" style={{ opacity: 0.45 }} />}
                      />
                    </div>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>{ent.name}</div>
                      {ent.notes && (
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                          {ent.notes}
                        </div>
                      )}
                      {ent.category === 'CHARACTER' && ent.ttsVoiceName && (
                        <div style={{ fontSize: 10, color: 'var(--primary)', marginTop: 3, display: 'flex', alignItems: 'center', gap: 3 }}>
                          <Volume2 size={11} /> {ent.ttsVoiceName}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* BREAKDOWN */}
        {tab === 'BREAKDOWN' && (
          <div style={{ maxWidth: 820, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
            {breakdownGroups.map((g) => (
              <div key={g.value} className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <strong style={{ fontSize: 13, color: 'var(--primary)' }}>{g.plural.toUpperCase()}</strong>
                  <span className="badge" style={{ background: 'var(--primary-container)', color: 'var(--on-primary-container)' }}>
                    {g.items.length}
                  </span>
                </div>
                {g.items.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>None tagged yet.</div>
                ) : (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {g.items.map(({ entity, count }) => (
                      <span key={entity.id} className="chip" style={{ cursor: 'default' }}>
                        {entity.name} {count > 0 && <strong style={{ color: 'var(--primary)' }}>×{count}</strong>}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* TABLE READ */}
        {tab === 'READ' && (
          <div style={{ maxWidth: 820, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>Table Read (Browser TTS)</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  Line {readableLines.length ? readIdx + 1 : 0} of {readableLines.length} · Tap any line to jump & play
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="icon-btn" onClick={() => startReading(Math.max(0, readIdx - 1))} title="Previous line">
                  <ChevronLeft size={18} />
                </button>
                {isPlaying ? (
                  <button className="btn btn-primary btn-sm" onClick={stopReading}>
                    <Pause size={15} /> Pause
                  </button>
                ) : (
                  <button className="btn btn-primary btn-sm" onClick={() => startReading(readIdx)}>
                    <Play size={15} /> Play
                  </button>
                )}
                <button className="icon-btn" onClick={stopReading} title="Stop">
                  <Square size={16} />
                </button>
                <button className="icon-btn" onClick={() => startReading(Math.min(readableLines.length - 1, readIdx + 1))} title="Next line">
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {readableLines.map(({ el, speaker }, idx) => (
                <div
                  key={el.id}
                  onClick={() => startReading(idx)}
                  className="card"
                  style={{
                    padding: '10px 12px',
                    cursor: 'pointer',
                    borderColor: idx === readIdx ? 'var(--primary)' : undefined,
                    background: idx === readIdx ? 'var(--primary-container)' : undefined,
                  }}
                >
                  <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 2 }}>
                    {el.type === 'DIALOGUE' ? speaker : el.type.replace('_', ' ')}
                  </div>
                  <div className="script-font" style={{ fontSize: 13, fontStyle: el.type === 'DIALOGUE' ? 'italic' : 'normal' }}>
                    {el.content}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* EXPORT / IMPORT */}
        {tab === 'EXPORT' && (
          <div style={{ maxWidth: 820, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="privacy-banner">
              <FolderArchive size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <div>
                <strong>Private Cloud Sync:</strong> Your scripts and auto-compressed images/sketches (under 500 KB) sync automatically to your Cloudflare account across phone, tablet, and PC. You can still export a backup ZIP anytime below.
              </div>
            </div>

            <div className="card">
              <strong style={{ display: 'block', marginBottom: 10, fontSize: 13 }}>PDF EXPORTS</strong>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 8 }}>
                <button className="btn btn-primary" onClick={() => { exportScreenplayPdf(project, elements, entities, false); onToast('Screenplay PDF exported (with colors & alignment)'); }}>
                  <FileDown size={15} /> Screenplay PDF
                </button>
                <button className="btn btn-tonal" onClick={() => { exportScreenplayPdf(project, elements, entities, true); onToast('Watermarked PDF exported'); }}>
                  <FileDown size={15} /> PDF (Watermarked)
                </button>
                <button className="btn btn-outline" onClick={async () => { await exportStoryboardPdf(project, elements, panels); onToast('Storyboard PDF exported'); }}>
                  <FileDown size={15} /> Storyboard PDF
                </button>
                <button className="btn btn-outline" onClick={() => { exportShotsPdf(project, elements); onToast('Shots PDF exported'); }}>
                  <FileDown size={15} /> Shots PDF
                </button>
                <button className="btn btn-outline" onClick={() => { exportStatsPdf(project, elements, panels, entities); onToast('Stats PDF exported'); }}>
                  <FileDown size={15} /> Stats PDF
                </button>
              </div>
            </div>

            <div className="card">
              <strong style={{ display: 'block', marginBottom: 10, fontSize: 13 }}>SCRIPT &amp; PROJECT FORMATS</strong>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 8 }}>
                <button className="btn btn-outline" onClick={async () => { await exportFlexDraftFile(project, elements, panels, entities, tags); onToast('Exported .flexdraft project'); }}>
                  <Download size={15} /> Export .flexdraft
                </button>
                <button className="btn btn-outline" onClick={() => { exportFdx(project, elements); onToast('Exported Final Draft .fdx'); }}>
                  <FileText size={15} /> Export .fdx
                </button>
                <button className="btn btn-outline" onClick={() => { exportTxt(project, elements); onToast('Exported plain text .txt'); }}>
                  <FileText size={15} /> Export .txt
                </button>
                <button className="btn btn-outline" onClick={() => fdxInputRef.current?.click()}>
                  <Upload size={15} /> Import .fdx Script
                </button>
                <input
                  ref={fdxInputRef}
                  type="file"
                  accept=".fdx,.xml"
                  hidden
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const text = await file.text();
                      const imported = parseFdx(text, project.id);
                      if (imported.length > 0) {
                        onReplaceElements(imported);
                        onToast(`Imported ${imported.length} lines from ${file.name}`);
                      } else {
                        onToast('No script paragraphs found in .fdx file.');
                      }
                    } catch {
                      onToast('Could not read .fdx file.');
                    }
                    e.target.value = '';
                  }}
                />
              </div>
            </div>

            <div className="card">
              <strong style={{ display: 'block', marginBottom: 10, fontSize: 13 }}>MEDIA BACKUP ZIP (OPTIONAL)</strong>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 8 }}>
                <button className="btn btn-tonal" onClick={async () => { await exportMediaFolderZip(); onToast('Exported FLEXDraft-Media.zip'); }}>
                  <Download size={15} /> Export Media Folder ZIP
                </button>
                <button className="btn btn-outline" onClick={() => mediaZipInputRef.current?.click()}>
                  <Upload size={15} /> Import Media Folder ZIP
                </button>
                <input
                  ref={mediaZipInputRef}
                  type="file"
                  accept=".zip"
                  hidden
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const count = await importMediaFolderZip(file);
                      setRefreshKey((k) => k + 1);
                      onToast(`Imported ${count} media files into local folder`);
                    } catch {
                      onToast('Invalid media zip file.');
                    }
                    e.target.value = '';
                  }}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Entity Edit Modal */}
      {editing && (
        <div className="modal-backdrop" onClick={() => setEditing(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>{isNew ? 'Add' : 'Edit'} {ENTITY_CATEGORIES.find((c) => c.value === editing.category)?.label}</h3>
              <button className="icon-btn" onClick={() => setEditing(null)}><X size={20} /></button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ width: '100%', aspectRatio: '16 / 9', borderRadius: 12, overflow: 'hidden', background: 'var(--surface-var)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <LocalImage
                  imageRef={editing.imageRef}
                  refreshKey={refreshKey}
                  alt={editing.name}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  fallback={<span style={{ fontSize: 12, color: 'var(--text-muted)' }}>No photo attached</span>}
                />
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-outline btn-sm" style={{ flex: 1 }} onClick={() => entityFileInputRef.current?.click()}>
                  <ImageIcon size={14} /> Gallery
                </button>
                <button className="btn btn-outline btn-sm" style={{ flex: 1 }} onClick={() => entityCamInputRef.current?.click()}>
                  <Camera size={14} /> Camera
                </button>
                <input ref={entityFileInputRef} type="file" accept="image/*" hidden onChange={(e) => { void handleEntityPhoto(e.target.files?.[0]); e.target.value = ''; }} />
                <input ref={entityCamInputRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void handleEntityPhoto(e.target.files?.[0]); e.target.value = ''; }} />
              </div>

              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}>NAME</label>
                <input
                  className="input"
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  placeholder="Enter name..."
                />
              </div>

              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}>NOTES</label>
                <textarea
                  className="textarea"
                  rows={3}
                  value={editing.notes}
                  onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                  placeholder="Traits, costume, location details..."
                />
              </div>

              {editing.category === 'CHARACTER' && voices.length > 0 && (
                <div>
                  <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}>TABLE READ VOICE</label>
                  <select
                    className="select"
                    value={editing.ttsVoiceName ?? ''}
                    onChange={(e) => setEditing({ ...editing, ttsVoiceName: e.target.value || null })}
                  >
                    <option value="">Auto voice</option>
                    {voices.map((v) => (
                      <option key={v.name} value={v.name}>{v.name} ({v.lang})</option>
                    ))}
                  </select>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
                {!isNew ? (
                  <button className="btn btn-danger btn-sm" onClick={() => deleteEntity(editing.id)}>
                    <Trash2 size={14} /> Delete
                  </button>
                ) : <span />}
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn btn-outline btn-sm" onClick={() => setEditing(null)}>Cancel</button>
                  <button className="btn btn-primary btn-sm" onClick={saveEntity}>Save</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
