import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileDown,
  Film,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  Project,
  ScriptElement,
  ShotType,
  StoryboardPanel,
  formatRatioLabel,
  formatRatioValue,
  shotTypeLabel,
} from '../types/models';
import {
  buildDialogueByScene,
  formatRuntime,
  resolveSceneHeadingForLink,
  syncScriptPanels,
} from '../lib/domain';
import {
  deleteLocalMediaBlob,
  makeMediaRef,
  saveLocalMediaBlob,
} from '../storage/localMedia';
import { LocalImage } from '../components/LocalImage';
import { exportStoryboardPdf } from '../exporters/exporters';

interface Props {
  project: Project;
  elements: ScriptElement[];
  panels: StoryboardPanel[];
  onChangePanels: (next: StoryboardPanel[]) => void;
  onToast: (msg: string) => void;
}

export const BoardPage: React.FC<Props> = ({ project, elements, panels, onChangePanels, onToast }) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showAnimatic, setShowAnimatic] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const sortedPanels = useMemo(() => [...panels].sort((a, b) => a.orderIndex - b.orderIndex), [panels]);
  const dialogueByScene = useMemo(() => buildDialogueByScene(elements), [elements]);

  const syncScenes = () => {
    const added = syncScriptPanels(elements, sortedPanels, project.id);
    if (added.length === 0) {
      onToast('Every shot already has a panel');
      return;
    }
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
      sceneData: null,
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

  const deletePanel = async (panel: StoryboardPanel) => {
    if (
      panel.imageRef &&
      !sortedPanels.some((other) => other.id !== panel.id && other.imageRef === panel.imageRef)
    ) {
      await deleteLocalMediaBlob(panel.imageRef).catch(() => undefined);
    }
    const remaining = sortedPanels
      .filter((p) => p.id !== panel.id)
      .map((p, i) => ({ ...p, orderIndex: i }));
    onChangePanels(remaining);
    if (editingId === panel.id) setEditingId(null);
    onToast('Panel deleted');
  };

  const ratio = formatRatioValue(project.aspectRatio);
  const doneCount = sortedPanels.filter((p) => p.isCompleted).length;
  const totalSec = sortedPanels.reduce((s, p) => s + p.durationSec, 0);
  const editingIndex = sortedPanels.findIndex((p) => p.id === editingId);
  const editingPanel = editingIndex >= 0 ? sortedPanels[editingIndex] : null;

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
        <span>{sortedPanels.length} panels · independent order</span>
        <span>{doneCount} done · {formatRuntime(totalSec)} · {formatRatioLabel(project.aspectRatio)}</span>
      </div>

      {sortedPanels.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 34 }}>
          <Film size={40} style={{ color: 'var(--primary)', opacity: 0.65 }} />
          <h3 style={{ margin: '10px 0 4px' }}>Your storyboard starts here</h3>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: 0 }}>
            Scenes and shots from Write are synced automatically; tap <strong>Sync Scenes</strong> to catch up, or <strong>+ Panel</strong> to add standalone frames.
          </p>
        </div>
      ) : (
        <div className="board-grid">
          {sortedPanels.map((p, idx) => {
            const scene = resolveSceneHeadingForLink(p.linkedSceneId, elements);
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
                    <button className="icon-btn" style={{ width: 26, height: 26, background: 'rgba(0,0,0,0.52)', color: '#fff' }} onClick={() => void deletePanel(p)} title="Delete panel">
                      <Trash2 size={14} />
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
        <StoryboardBuilderModal
          project={project}
          elements={elements}
          panels={sortedPanels}
          startIndex={editingIndex}
          onSave={(next, close) => {
            onChangePanels(next);
            setRefreshTick((t) => t + 1);
            if (close) setEditingId(null);
          }}
          onClose={() => setEditingId(null)}
          onToast={onToast}
        />
      )}

      {showAnimatic && sortedPanels.length > 0 && (
        <AnimaticModal
          panels={sortedPanels}
          aspectRatio={project.aspectRatio}
          elements={elements}
          dialogueByScene={dialogueByScene}
          onClose={() => setShowAnimatic(false)}
        />
      )}
    </div>
  );
};

function builderRatio(aspectRatio: Project['aspectRatio']): string {
  if (aspectRatio === 'RATIO_9_16') return '360 640';
  if (aspectRatio === 'RATIO_1_1') return '480 480';
  return '640 360';
}

function buildBuilderConfig(
  project: Project,
  elements: ScriptElement[],
  panels: StoryboardPanel[],
  startIndex: number
) {
  return {
    ratio: builderRatio(project.aspectRatio),
    startIndex,
    elements: elements.map((e) => ({
      id: e.id,
      type: e.type,
      content: e.content,
      orderIndex: e.orderIndex,
    })),
    frames: panels.map((p) => ({
      id: p.id,
      linkedId: p.linkedSceneId,
      sceneHeading: resolveSceneHeadingForLink(p.linkedSceneId, elements)?.content?.trim() || '',
      shotType: p.shotType,
      cameraMovement: p.cameraMovement,
      description: p.description,
      hasImage: Boolean(p.imageRef),
      sceneData: p.sceneData ?? null,
    })),
  };
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [meta, body] = dataUrl.split(',');
  const mime = /data:([^;]+)/.exec(meta)?.[1] || 'image/png';
  const binary = atob(body || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

const StoryboardBuilderModal: React.FC<{
  project: Project;
  elements: ScriptElement[];
  panels: StoryboardPanel[];
  startIndex: number;
  onSave: (nextPanels: StoryboardPanel[], close: boolean) => void;
  onClose: () => void;
  onToast: (msg: string) => void;
}> = ({ project, elements, panels, startIndex, onSave, onClose, onToast }) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [config] = useState(() => buildBuilderConfig(project, elements, panels, startIndex));
  const panelsRef = useRef(panels);
  panelsRef.current = panels;
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'close') {
        onCloseRef.current();
        return;
      }
      if (msg.type !== 'save' || !Array.isArray(msg.updates)) return;
      try {
        const latest = panelsRef.current;
        const byId = new Map(latest.map((p) => [p.id, p]));
        let next = [...latest];
        for (const update of msg.updates as Array<Record<string, unknown>>) {
          const panelId = typeof update.panelId === 'string' ? update.panelId : '';
          const existing = byId.get(panelId);
          if (!existing) continue;
          let imageRef = existing.imageRef;
          const pngDataUrl = typeof update.pngDataUrl === 'string' ? update.pngDataUrl : null;
          if (pngDataUrl && pngDataUrl.startsWith('data:image/')) {
            const blob = dataUrlToBlob(pngDataUrl);
            const newRef = makeMediaRef('storyboard', project.id, 'png');
            await saveLocalMediaBlob(newRef, blob);
            imageRef = newRef;
            if (
              existing.imageRef &&
              existing.imageRef !== newRef &&
              !latest.some((p) => p.id !== existing.id && p.imageRef === existing.imageRef)
            ) {
              await deleteLocalMediaBlob(existing.imageRef).catch(() => undefined);
            }
          }
          const updated: StoryboardPanel = {
            ...existing,
            imageRef,
            sceneData: typeof update.sceneData === 'string' ? update.sceneData : existing.sceneData,
            shotType:
              typeof update.shotType === 'string' ? (update.shotType as ShotType) : existing.shotType,
            cameraMovement:
              typeof update.cameraMovement === 'string' && update.cameraMovement
                ? update.cameraMovement
                : existing.cameraMovement,
            description:
              typeof update.description === 'string' ? update.description : existing.description,
          };
          byId.set(updated.id, updated);
          next = next.map((p) => (p.id === updated.id ? updated : p));
        }
        panelsRef.current = next;
        onSaveRef.current(next, Boolean(msg.close));
        if (msg.close) onCloseRef.current();
        onToastRef.current('Storyboard saved');
      } catch {
        onToastRef.current('Could not save storyboard');
        if (msg.close) onCloseRef.current();
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [project.id]);

  useEffect(() => {
    if (!loaded) return;
    iframeRef.current?.contentWindow?.postMessage({ type: 'builder-open', config }, '*');
  }, [loaded, config]);

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 500, background: '#eef1ef' }}>
      <iframe
        ref={iframeRef}
        title="Storyboard builder"
        src={`${import.meta.env.BASE_URL}storyboard-builder.html`}
        onLoad={() => setLoaded(true)}
        style={{ width: '100%', height: '100%', border: 0, display: 'block', background: '#eef1ef' }}
      />
    </div>
  );
};

export const AnimaticModal: React.FC<{
  panels: StoryboardPanel[];
  aspectRatio: Project['aspectRatio'];
  elements: ScriptElement[];
  dialogueByScene: Record<string, Array<{ speaker: string; text: string }>>;
  onClose: () => void;
}> = ({ panels, aspectRatio, elements, dialogueByScene, onClose }) => {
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

  const curScene = resolveSceneHeadingForLink(cur.linkedSceneId, elements);
  const lines = (curScene && dialogueByScene[curScene.id]) || [];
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
      <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 4 }}>{curScene?.content || ''}</div>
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
