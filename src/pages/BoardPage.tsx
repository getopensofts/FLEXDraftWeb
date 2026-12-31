import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eraser,
  FileDown,
  Film,
  ImagePlus,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  CAMERA_MOVEMENTS,
  Project,
  SHOT_TYPES,
  ScriptElement,
  ShotType,
  StoryboardPanel,
  formatRatioLabel,
  formatRatioValue,
  shotTypeLabel,
} from '../types/models';
import { buildDialogueByScene, formatRuntime } from '../lib/domain';
import { deleteLocalMediaBlob, getLocalMediaBlob, makeMediaRef, saveLocalMediaBlob } from '../storage/localMedia';
import { LocalImage } from '../components/LocalImage';
import { exportStoryboardPdf } from '../exporters/exporters';

interface Props {
  project: Project;
  elements: ScriptElement[];
  panels: StoryboardPanel[];
  onChangePanels: (next: StoryboardPanel[]) => void;
  onToast: (msg: string) => void;
}

const PEN_COLORS = ['#111111', '#D32F2F', '#1565C0', '#2E7D32', '#F9A825', '#6A1B9A', '#00838F', '#FFFFFF'];

export const BoardPage: React.FC<Props> = ({ project, elements, panels, onChangePanels, onToast }) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showAnimatic, setShowAnimatic] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const sortedPanels = useMemo(() => [...panels].sort((a, b) => a.orderIndex - b.orderIndex), [panels]);
  const headings = useMemo(
    () => new Map(elements.filter((e) => e.type === 'SCENE_HEADING').map((e) => [e.id, e])),
    [elements]
  );
  const dialogueByScene = useMemo(() => buildDialogueByScene(elements), [elements]);

  const syncScenes = () => {
    const linked = new Set(sortedPanels.map((p) => p.linkedSceneId).filter(Boolean));
    const missing = elements
      .filter((e) => e.type === 'SCENE_HEADING' && !linked.has(e.id))
      .sort((a, b) => a.orderIndex - b.orderIndex);
    if (missing.length === 0) {
      onToast('Every scene already has a panel');
      return;
    }
    let nextIdx = sortedPanels.length;
    const added: StoryboardPanel[] = missing.map((h) => ({
      id: crypto.randomUUID(),
      projectId: project.id,
      linkedSceneId: h.id,
      orderIndex: nextIdx++,
      shotType: 'MEDIUM',
      cameraMovement: 'Static',
      imageRef: null,
      description: '',
      durationSec: 3,
      isCompleted: false,
      canvasX: null,
      canvasY: null,
    }));
    onChangePanels([...sortedPanels, ...added]);
    onToast(`Added ${added.length} panel${added.length === 1 ? '' : 's'} from script`);
  };

  const addStandalonePanel = () => {
    const next: StoryboardPanel = {
      id: crypto.randomUUID(),
      projectId: project.id,
      linkedSceneId: null,
      orderIndex: sortedPanels.length,
      shotType: 'MEDIUM',
      cameraMovement: 'Static',
      imageRef: null,
      description: '',
      durationSec: 3,
      isCompleted: false,
      canvasX: null,
      canvasY: null,
    };
    onChangePanels([...sortedPanels, next]);
    onToast(`Added storyboard panel #${sortedPanels.length + 1}`);
  };

  const movePanel = (from: number, to: number) => {
    if (to < 0 || to >= sortedPanels.length || from === to) return;
    const copy = [...sortedPanels];
    const [moved] = copy.splice(from, 1);
    copy.splice(to, 0, moved);
    onChangePanels(copy.map((p, i) => ({ ...p, orderIndex: i })));
  };

  const ratio = formatRatioValue(project.aspectRatio);
  const doneCount = sortedPanels.filter((p) => p.isCompleted).length;
  const totalSec = sortedPanels.reduce((s, p) => s + p.durationSec, 0);
  const editingPanel = sortedPanels.find((p) => p.id === editingId) ?? null;

  return (
    <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '10px 12px 28px' }}>
      <div className="scroll-x" style={{ padding: '0 0 8px' }}>
        <button className="btn btn-tonal btn-sm" onClick={addStandalonePanel}><Plus size={15} /> Panel</button>
        <button className="btn btn-tonal btn-sm" onClick={syncScenes}><RefreshCw size={14} /> Sync Scenes</button>
        <button className="btn btn-tonal btn-sm" disabled={sortedPanels.length === 0} onClick={() => setShowAnimatic(true)}><Play size={14} /> Animatic</button>
        <button
          className="btn btn-tonal btn-sm"
          disabled={sortedPanels.length === 0}
          onClick={async () => { await exportStoryboardPdf(project, elements, sortedPanels); onToast('Exported Storyboard PDF'); }}
        >
          <FileDown size={14} /> PDF
        </button>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', marginBottom: 10 }}>
        <span>{sortedPanels.length} panels · independent order (images stay local on this device)</span>
        <span>{doneCount} done · {formatRuntime(totalSec)} · {formatRatioLabel(project.aspectRatio)}</span>
      </div>

      {sortedPanels.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 34 }}>
          <Film size={40} style={{ color: 'var(--primary)', opacity: 0.65 }} />
          <h3 style={{ margin: '10px 0 4px' }}>Your storyboard starts here</h3>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: 0 }}>
            Tap <strong>Sync Scenes</strong> to pull scene headings from Write, or <strong>+ Panel</strong> to add standalone frames.
          </p>
        </div>
      ) : (
        <div className="board-grid">
          {sortedPanels.map((p, idx) => {
            const scene = p.linkedSceneId ? headings.get(p.linkedSceneId) : undefined;
            return (
              <div key={p.id} className="card" style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', cursor: 'pointer' }} onClick={() => setEditingId(p.id)}>
                <div style={{ position: 'relative', width: '100%', aspectRatio: String(ratio), background: 'var(--surface-var)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <LocalImage
                    imageRef={p.imageRef}
                    refreshKey={refreshTick}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    fallback={<Film size={28} style={{ color: 'var(--text-muted)', opacity: 0.45 }} />}
                  />
                  <span style={{ position: 'absolute', top: 6, left: 6, background: 'rgba(0,0,0,0.62)', color: '#fff', fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 6 }}>
                    #{idx + 1}
                  </span>
                  {p.isCompleted && (
                    <span style={{ position: 'absolute', bottom: 6, left: 6, background: 'var(--primary)', color: 'var(--on-primary)', fontSize: 9, fontWeight: 700, padding: '2px 6px', borderRadius: 999 }}>
                      DONE
                    </span>
                  )}
                  <div style={{ position: 'absolute', top: 4, right: 4, display: 'flex', gap: 2 }} onClick={(e) => e.stopPropagation()}>
                    <button className="icon-btn" style={{ width: 26, height: 26, background: 'rgba(0,0,0,0.52)', color: '#fff' }} disabled={idx === 0} onClick={() => movePanel(idx, idx - 1)} title="Move earlier">
                      <ChevronLeft size={14} />
                    </button>
                    <button className="icon-btn" style={{ width: 26, height: 26, background: 'rgba(0,0,0,0.52)', color: '#fff' }} disabled={idx === sortedPanels.length - 1} onClick={() => movePanel(idx, idx + 1)} title="Move later">
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
                <div style={{ padding: '8px 10px' }}>
                  <div style={{ fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {scene?.content.trim() || 'Unlinked panel'}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--el-shot)', fontWeight: 600 }}>
                    {shotTypeLabel(p.shotType)} · {p.cameraMovement}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {p.description || 'Tap to sketch or add notes'}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 5, fontSize: 11, fontWeight: 700 }}>
                    <span>{p.durationSec}s</span>
                    {p.isCompleted && <CheckCircle2 size={14} style={{ color: 'var(--primary)' }} />}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editingPanel && (
        <PanelEditorModal
          project={project}
          panel={editingPanel}
          sceneHeading={editingPanel.linkedSceneId ? headings.get(editingPanel.linkedSceneId)?.content ?? null : null}
          onSave={(updated) => {
            onChangePanels(sortedPanels.map((p) => (p.id === updated.id ? updated : p)));
            setRefreshTick((t) => t + 1);
          }}
          onDelete={async () => {
            await deleteLocalMediaBlob(editingPanel.imageRef);
            onChangePanels(sortedPanels.filter((p) => p.id !== editingPanel.id).map((p, i) => ({ ...p, orderIndex: i })));
            setEditingId(null);
            onToast('Panel deleted');
          }}
          onClose={() => setEditingId(null)}
          onToast={onToast}
        />
      )}

      {showAnimatic && sortedPanels.length > 0 && (
        <AnimaticModal
          panels={sortedPanels}
          aspectRatio={project.aspectRatio}
          headings={headings}
          dialogueByScene={dialogueByScene}
          onClose={() => setShowAnimatic(false)}
        />
      )}
    </div>
  );
};

const PanelEditorModal: React.FC<{
  project: Project;
  panel: StoryboardPanel;
  sceneHeading: string | null;
  onSave: (p: StoryboardPanel) => void;
  onDelete: () => void;
  onClose: () => void;
  onToast: (msg: string) => void;
}> = ({ project, panel, sceneHeading, onSave, onDelete, onClose, onToast }) => {
  const [draft, setDraft] = useState<StoryboardPanel>(panel);
  const [penColor, setPenColor] = useState(PEN_COLORS[0]);
  const [lineWidth, setLineWidth] = useState(4);
  const [eraser, setEraser] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const historyRef = useRef<ImageData[]>([]);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const ratio = formatRatioValue(project.aspectRatio);
  const canvasW = ratio < 1 ? 540 : 800;
  const canvasH = Math.round(canvasW / ratio);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, c.width, c.height);
    if (panel.imageRef) {
      getLocalMediaBlob(panel.imageRef).then((blob) => {
        if (!blob) return;
        const img = new Image();
        const url = URL.createObjectURL(blob);
        img.onload = () => {
          const scale = Math.min(c.width / img.width, c.height / img.height);
          const w = img.width * scale;
          const h = img.height * scale;
          ctx.drawImage(img, (c.width - w) / 2, (c.height - h) / 2, w, h);
          URL.revokeObjectURL(url);
        };
        img.src = url;
      });
    }
  }, [panel.imageRef]);

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvasW,
      y: ((e.clientY - rect.top) / rect.height) * canvasH,
    };
  };

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    historyRef.current.push(ctx.getImageData(0, 0, c.width, c.height));
    if (historyRef.current.length > 20) historyRef.current.shift();
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const { x, y } = getPos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.strokeStyle = eraser ? '#FFFFFF' : penColor;
    ctx.lineWidth = lineWidth * 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineTo(x + 0.1, y + 0.1);
    ctx.stroke();
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const endDraw = () => { drawingRef.current = false; };

  const undoStroke = () => {
    const c = canvasRef.current;
    const ctx = c?.getContext('2d');
    const prev = historyRef.current.pop();
    if (ctx && prev) ctx.putImageData(prev, 0, 0);
  };

  const clearCanvas = () => {
    const c = canvasRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    historyRef.current.push(ctx.getImageData(0, 0, c.width, c.height));
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, c.width, c.height);
  };

  const savePng = async () => {
    const c = canvasRef.current;
    if (!c) return;
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
    if (!blob) return;
    const refKey = makeMediaRef('storyboard', project.id, 'png');
    await saveLocalMediaBlob(refKey, blob);
    const updated = { ...draft, imageRef: refKey };
    setDraft(updated);
    onSave(updated);
    onToast('Sketch saved locally on this device (not uploaded to cloud)');
  };

  const handleImportImage = async (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
    const refKey = makeMediaRef('images', project.id, ext);
    await saveLocalMediaBlob(refKey, file);
    const updated = { ...draft, imageRef: refKey };
    setDraft(updated);
    onSave(updated);
    // Draw imported image onto canvas preview too
    const c = canvasRef.current;
    const ctx = c?.getContext('2d');
    if (c && ctx) {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, c.width, c.height);
        const s = Math.min(c.width / img.width, c.height / img.height);
        ctx.drawImage(img, (c.width - img.width * s) / 2, (c.height - img.height * s) / 2, img.width * s, img.height * s);
        URL.revokeObjectURL(url);
      };
      img.src = url;
    }
    onToast('Image saved locally in your device media folder');
  };

  const updateMeta = (patch: Partial<StoryboardPanel>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    onSave(next);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 620 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 10 }}>
          <div style={{ flex: 1 }}>
            <h3 style={{ margin: 0 }}>Panel Editor</h3>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{sceneHeading || 'Standalone panel'}</div>
          </div>
          <button className="icon-btn" style={{ color: 'var(--error)' }} onClick={onDelete} title="Delete panel"><Trash2 size={18} /></button>
          <button className="icon-btn" onClick={onClose}><X size={20} /></button>
        </div>

        <canvas
          ref={canvasRef}
          width={canvasW}
          height={canvasH}
          onPointerDown={startDraw}
          onPointerMove={moveDraw}
          onPointerUp={endDraw}
          onPointerCancel={endDraw}
          style={{
            width: '100%',
            aspectRatio: String(ratio),
            background: '#fff',
            borderRadius: 12,
            border: '1px solid var(--outline)',
            touchAction: 'none',
            cursor: 'crosshair',
          }}
        />

        <div className="scroll-x" style={{ padding: '8px 0' }}>
          <button className={`chip ${!eraser ? 'active' : ''}`} onClick={() => setEraser(false)}>Pen</button>
          <button className={`chip ${eraser ? 'active' : ''}`} onClick={() => setEraser(true)}><Eraser size={13} /> Eraser</button>
          {PEN_COLORS.map((c) => (
            <button
              key={c}
              onClick={() => { setPenColor(c); setEraser(false); }}
              style={{
                width: 26, height: 26, borderRadius: 999, background: c, flexShrink: 0,
                border: !eraser && penColor === c ? '2.5px solid var(--primary)' : '1px solid var(--outline)',
              }}
            />
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Stroke</span>
          <input type="range" min={1} max={14} value={lineWidth} onChange={(e) => setLineWidth(Number(e.target.value))} style={{ flex: 1 }} />
          <button className="icon-btn" onClick={undoStroke} title="Undo"><Undo2 size={16} /></button>
          <button className="icon-btn" onClick={clearCanvas} title="Clear"><RotateCcw size={16} /></button>
          <button className="btn btn-primary btn-sm" onClick={savePng}><Save size={14} /> Save PNG</button>
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && handleImportImage(e.target.files[0])} />
          <button className="btn btn-outline btn-sm" style={{ flex: 1 }} onClick={() => fileRef.current?.click()}>
            <ImagePlus size={14} /> Gallery / PC
          </button>
          <label className="btn btn-outline btn-sm" style={{ flex: 1, cursor: 'pointer' }}>
            <Camera size={14} /> Camera
            <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => e.target.files?.[0] && handleImportImage(e.target.files[0])} />
          </label>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
          <label style={{ fontSize: 11, fontWeight: 600 }}>
            Shot Type
            <select className="select" style={{ marginTop: 4 }} value={draft.shotType} onChange={(e) => updateMeta({ shotType: e.target.value as ShotType })}>
              {SHOT_TYPES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </label>
          <label style={{ fontSize: 11, fontWeight: 600 }}>
            Camera Movement
            <select className="select" style={{ marginTop: 4 }} value={draft.cameraMovement} onChange={(e) => updateMeta({ cameraMovement: e.target.value })}>
              {CAMERA_MOVEMENTS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>Duration:</span>
          <button className="btn btn-outline btn-sm" onClick={() => updateMeta({ durationSec: Math.max(1, draft.durationSec - 1) })}>−</button>
          <strong style={{ minWidth: 28, textAlign: 'center', color: 'var(--primary)' }}>{draft.durationSec}s</strong>
          <button className="btn btn-outline btn-sm" onClick={() => updateMeta({ durationSec: Math.min(120, draft.durationSec + 1) })}>+</button>
          <span style={{ flex: 1 }} />
          <button className={`chip ${draft.isCompleted ? 'active' : ''}`} onClick={() => updateMeta({ isCompleted: !draft.isCompleted })}>
            <CheckCircle2 size={13} /> {draft.isCompleted ? 'Done' : 'Mark done'}
          </button>
        </div>

        <label style={{ fontSize: 11, fontWeight: 600 }}>
          Notes / Visual Action
          <textarea
            className="textarea"
            rows={2}
            style={{ marginTop: 4 }}
            value={draft.description}
            placeholder="Describe framing, beat, or lighting cue…"
            onChange={(e) => updateMeta({ description: e.target.value })}
          />
        </label>

        <button className="btn btn-primary" style={{ width: '100%', marginTop: 12 }} onClick={onClose}>Done</button>
      </div>
    </div>
  );
};

export const AnimaticModal: React.FC<{
  panels: StoryboardPanel[];
  aspectRatio: Project['aspectRatio'];
  headings: Map<string, ScriptElement>;
  dialogueByScene: Record<string, Array<{ speaker: string; text: string }>>;
  onClose: () => void;
}> = ({ panels, aspectRatio, headings, dialogueByScene, onClose }) => {
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const cur = panels[Math.min(idx, panels.length - 1)];
  const durMs = Math.max(1, cur.durationSec) * 1000;

  useEffect(() => { setElapsed(0); }, [idx]);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      setElapsed((prev) => {
        if (prev + 50 >= durMs) {
          if (idx < panels.length - 1) setIdx((i) => i + 1);
          else setPlaying(false);
          return durMs;
        }
        return prev + 50;
      });
    }, 50);
    return () => clearInterval(t);
  }, [playing, idx, durMs, panels.length]);

  const lines = (cur.linkedSceneId && dialogueByScene[cur.linkedSceneId]) || [];
  const frac = Math.min(1, elapsed / durMs);
  const activeLine = lines.length > 0 ? lines[Math.min(lines.length - 1, Math.floor(frac * lines.length))] : null;

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 300, background: '#07080C', color: '#fff', display: 'flex', flexDirection: 'column', padding: '12px 16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <button className="icon-btn" style={{ color: '#fff' }} onClick={onClose}><X size={22} /></button>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 700 }}>Animatic Player</div>
          <div style={{ fontSize: 12, opacity: 0.7 }}>Panel {idx + 1} of {panels.length} · {formatRuntime(panels.reduce((s, p) => s + p.durationSec, 0))}</div>
        </div>
        <strong style={{ color: '#F2BD73' }}>{cur.durationSec}s</strong>
      </div>
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 0, padding: 12 }}>
        <div style={{ position: 'relative', maxWidth: '100%', maxHeight: '100%', aspectRatio: String(formatRatioValue(aspectRatio)), height: 'min(70vh, 100%)', background: '#15171F', borderRadius: 10, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <LocalImage
            imageRef={cur.imageRef}
            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            fallback={<div style={{ textAlign: 'center', opacity: 0.7 }}><Film size={44} /><div>{shotTypeLabel(cur.shotType)} · {cur.cameraMovement}</div></div>}
          />
          {activeLine && (
            <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'rgba(0,0,0,0.68)', padding: '8px 12px', textAlign: 'center' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#F2BD73' }}>{activeLine.speaker.toUpperCase()}</div>
              <div style={{ fontSize: 14 }}>{activeLine.text}</div>
            </div>
          )}
        </div>
      </div>
      <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 4 }}>{(cur.linkedSceneId && headings.get(cur.linkedSceneId)?.content) || ''}</div>
      <div style={{ height: 5, background: 'rgba(255,255,255,0.2)', borderRadius: 3, overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${frac * 100}%`, background: '#F2BD73' }} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 18, padding: '12px 0' }}>
        <button className="icon-btn" style={{ color: '#fff' }} disabled={idx === 0} onClick={() => setIdx((i) => Math.max(0, i - 1))}><ChevronLeft size={26} /></button>
        <button className="btn" style={{ width: 56, height: 56, borderRadius: 999, background: '#F2BD73', color: '#1B1F3B' }} onClick={() => { if (!playing && idx === panels.length - 1 && elapsed >= durMs) { setIdx(0); setPlaying(true); } else setPlaying((p) => !p); }}>
          {playing ? <Pause size={26} /> : <Play size={26} />}
        </button>
        <button className="icon-btn" style={{ color: '#fff' }} disabled={idx === panels.length - 1} onClick={() => setIdx((i) => Math.min(panels.length - 1, i + 1))}><ChevronRight size={26} /></button>
      </div>
    </div>
  );
};
