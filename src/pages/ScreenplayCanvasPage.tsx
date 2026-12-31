import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Clapperboard,
  Image as ImageIcon,
  LayoutGrid,
  Minus,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  Project,
  ScriptElement,
  StoryboardPanel,
  formatRatioValue,
  shotTypeLabel,
} from '../types/models';
import { buildDialogueByScene, sceneLocationPart } from '../lib/domain';
import { LocalImage } from '../components/LocalImage';

interface Props {
  project: Project;
  elements: ScriptElement[];
  panels: StoryboardPanel[];
  onChangePanels: (next: StoryboardPanel[]) => void;
  onToast: (msg: string) => void;
}

const NODE_W = 212;
const NODE_IMG_H = 120;
const NODE_H = 176;
const COL_STEP = 286;
const ROW_STEP = 248;
const GRID_COLS = 3;
const PAD_X = 72;
const PAD_Y = 72;
const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2.6;

function slotPos(index: number): { x: number; y: number } {
  const row = Math.floor(index / GRID_COLS);
  const rawCol = index % GRID_COLS;
  // Snake layout so arrows flow cleanly left-to-right then right-to-left
  const col = row % 2 === 0 ? rawCol : GRID_COLS - 1 - rawCol;
  return {
    x: PAD_X + col * COL_STEP,
    y: PAD_Y + row * ROW_STEP,
  };
}

function defaultPos(panel: StoryboardPanel, index: number): { x: number; y: number } {
  if (typeof panel.canvasX === 'number' && typeof panel.canvasY === 'number') {
    return { x: panel.canvasX, y: panel.canvasY };
  }
  return slotPos(index);
}

export const ScreenplayCanvasPage: React.FC<Props> = ({
  project,
  elements,
  panels,
  onChangePanels,
  onToast,
}) => {
  const sorted = useMemo(
    () => [...panels].sort((a, b) => a.orderIndex - b.orderIndex),
    [panels]
  );

  const scenesById = useMemo(
    () => new Map(elements.filter((e) => e.type === 'SCENE_HEADING').map((e) => [e.id, e])),
    [elements]
  );

  const dialogueByScene = useMemo(() => buildDialogueByScene(elements), [elements]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(0.92);
  const [pan, setPan] = useState({ x: 20, y: 20 });
  const [detailId, setDetailId] = useState<string | null>(null);

  // Dragging state
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [hoverTargetId, setHoverTargetId] = useState<string | null>(null);

  // Multi-touch pinch state
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; zoom: number; midX: number; midY: number; panX: number; panY: number } | null>(null);
  const panStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const nodeDragRef = useRef<{
    id: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);

  const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

  const positions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    sorted.forEach((p, idx) => {
      const base = defaultPos(p, idx);
      if (draggingId === p.id) {
        map.set(p.id, { x: base.x + dragOffset.x, y: base.y + dragOffset.y });
      } else {
        map.set(p.id, base);
      }
    });
    return map;
  }, [sorted, draggingId, dragOffset]);

  // Fit canvas to view on mount when panels exist
  useEffect(() => {
    const el = containerRef.current;
    if (!el || sorted.length === 0) return;
    const rect = el.getBoundingClientRect();
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    sorted.forEach((p, idx) => {
      const pos = defaultPos(p, idx);
      minX = Math.min(minX, pos.x);
      minY = Math.min(minY, pos.y);
      maxX = Math.max(maxX, pos.x + NODE_W);
      maxY = Math.max(maxY, pos.y + NODE_H);
    });
    const contentW = Math.max(NODE_W, maxX - minX + 120);
    const contentH = Math.max(NODE_H, maxY - minY + 120);
    const fitZ = clampZoom(Math.min(1.05, rect.width / contentW, rect.height / contentH));
    setZoom(fitZ);
    setPan({
      x: (rect.width - (maxX + minX) * fitZ) / 2,
      y: Math.max(24, (rect.height - (maxY + minY) * fitZ) / 2),
    });
    // Only auto-fit when project changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  // Non-passive wheel zoom so desktop trackpad pinch / wheel smoothly zooms around cursor
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cursorX = e.clientX - rect.left;
      const cursorY = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      setZoom((prevZoom) => {
        const nextZoom = clampZoom(prevZoom * factor);
        const worldX = (cursorX - pan.x) / prevZoom;
        const worldY = (cursorY - pan.y) / prevZoom;
        setPan({ x: cursorX - worldX * nextZoom, y: cursorY - worldY * nextZoom });
        return nextZoom;
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [pan.x, pan.y]);

  const autoArrange = () => {
    const arranged = sorted.map((p, idx) => {
      const pos = slotPos(idx);
      return { ...p, orderIndex: idx, canvasX: pos.x, canvasY: pos.y };
    });
    onChangePanels(arranged);
    setZoom(0.9);
    setPan({ x: 16, y: 16 });
    onToast('Auto-arranged sequence canvas');
  };

  const resetView = () => {
    const el = containerRef.current;
    if (!el || sorted.length === 0) {
      setZoom(0.92);
      setPan({ x: 20, y: 20 });
      return;
    }
    const rect = el.getBoundingClientRect();
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    sorted.forEach((p, idx) => {
      const pos = defaultPos(p, idx);
      minX = Math.min(minX, pos.x);
      minY = Math.min(minY, pos.y);
      maxX = Math.max(maxX, pos.x + NODE_W);
      maxY = Math.max(maxY, pos.y + NODE_H);
    });
    const contentW = Math.max(NODE_W, maxX - minX + 120);
    const contentH = Math.max(NODE_H, maxY - minY + 120);
    const fitZ = clampZoom(Math.min(1.05, rect.width / contentW, rect.height / contentH));
    setZoom(fitZ);
    setPan({
      x: (rect.width - (maxX + minX) * fitZ) / 2,
      y: Math.max(24, (rect.height - (maxY + minY) * fitZ) / 2),
    });
  };

  const adjustZoomBy = (factor: number) => {
    const el = containerRef.current;
    if (!el) {
      setZoom((z) => clampZoom(z * factor));
      return;
    }
    const rect = el.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    setZoom((prev) => {
      const next = clampZoom(prev * factor);
      const wx = (cx - pan.x) / prev;
      const wy = (cy - pan.y) / prev;
      setPan({ x: cx - wx * next, y: cy - wy * next });
      return next;
    });
  };

  const findSwapTarget = (sourceId: string, worldX: number, worldY: number): string | null => {
    const cx = worldX + NODE_W / 2;
    const cy = worldY + NODE_H / 2;
    let bestId: string | null = null;
    let bestDist = Infinity;
    sorted.forEach((p, idx) => {
      if (p.id === sourceId) return;
      const pos = defaultPos(p, idx);
      const inside =
        cx >= pos.x - 16 &&
        cx <= pos.x + NODE_W + 16 &&
        cy >= pos.y - 16 &&
        cy <= pos.y + NODE_H + 16;
      if (inside) {
        const dx = cx - (pos.x + NODE_W / 2);
        const dy = cy - (pos.y + NODE_H / 2);
        const d = Math.hypot(dx, dy);
        if (d < bestDist) {
          bestDist = d;
          bestId = p.id;
        }
      }
    });
    return bestId;
  };

  // Canvas pointer handlers (pan & pinch zoom)
  const onCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-node-card="true"]')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      pinchStartRef.current = {
        dist: Math.max(10, dist),
        zoom,
        midX: (p1.x + p2.x) / 2,
        midY: (p1.y + p2.y) / 2,
        panX: pan.x,
        panY: pan.y,
      };
      panStartRef.current = null;
    } else if (pointersRef.current.size === 1) {
      panStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
      pinchStartRef.current = null;
    }
  };

  const onCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2 && pinchStartRef.current) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const st = pinchStartRef.current;
      const nextZoom = clampZoom(st.zoom * (dist / st.dist));
      const el = containerRef.current;
      const rect = el ? el.getBoundingClientRect() : { left: 0, top: 0 };
      const midX = (p1.x + p2.x) / 2 - rect.left;
      const midY = (p1.y + p2.y) / 2 - rect.top;
      const origMidX = st.midX - rect.left;
      const origMidY = st.midY - rect.top;
      const worldX = (origMidX - st.panX) / st.zoom;
      const worldY = (origMidY - st.panY) / st.zoom;
      setZoom(nextZoom);
      setPan({ x: midX - worldX * nextZoom, y: midY - worldY * nextZoom });
      return;
    }

    if (panStartRef.current && pointersRef.current.size === 1) {
      const dx = e.clientX - panStartRef.current.x;
      const dy = e.clientY - panStartRef.current.y;
      setPan({ x: panStartRef.current.panX + dx, y: panStartRef.current.panY + dy });
    }
  };

  const onCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchStartRef.current = null;
    if (pointersRef.current.size === 0) panStartRef.current = null;
  };

  // Node drag / swap / tap handlers
  const onNodePointerDown = (e: React.PointerEvent<HTMLDivElement>, panel: StoryboardPanel, idx: number) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const base = defaultPos(panel, idx);
    nodeDragRef.current = {
      id: panel.id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: base.x,
      startY: base.y,
      moved: false,
    };
    setDraggingId(panel.id);
    setDragOffset({ x: 0, y: 0 });
    setHoverTargetId(null);
  };

  const onNodePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = nodeDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dxPx = e.clientX - drag.startClientX;
    const dyPx = e.clientY - drag.startClientY;
    if (!drag.moved && Math.hypot(dxPx, dyPx) > 6) drag.moved = true;
    if (!drag.moved) return;
    const dx = dxPx / zoom;
    const dy = dyPx / zoom;
    setDragOffset({ x: dx, y: dy });
    const target = findSwapTarget(drag.id, drag.startX + dx, drag.startY + dy);
    setHoverTargetId(target);
  };

  const onNodePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = nodeDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = (e.clientX - drag.startClientX) / zoom;
    const dy = (e.clientY - drag.startClientY) / zoom;
    const moved = drag.moved;
    const targetId = moved ? findSwapTarget(drag.id, drag.startX + dx, drag.startY + dy) : null;
    nodeDragRef.current = null;
    setDraggingId(null);
    setDragOffset({ x: 0, y: 0 });
    setHoverTargetId(null);

    if (!moved) {
      setDetailId(drag.id);
      return;
    }

    if (targetId) {
      // Swap sequence order AND canvas slots so arrows stay cleanly wired
      const idxA = sorted.findIndex((p) => p.id === drag.id);
      const idxB = sorted.findIndex((p) => p.id === targetId);
      if (idxA >= 0 && idxB >= 0 && idxA !== idxB) {
        const next = [...sorted];
        const a = next[idxA];
        const b = next[idxB];
        const posA = defaultPos(a, idxA);
        const posB = defaultPos(b, idxB);
        next[idxA] = { ...b, orderIndex: idxA, canvasX: posA.x, canvasY: posA.y };
        next[idxB] = { ...a, orderIndex: idxB, canvasX: posB.x, canvasY: posB.y };
        onChangePanels(next);
        onToast(`Swapped #${idxA + 1} ↔ #${idxB + 1} (sequence updated, script untouched)`);
      }
      return;
    }

    // Reposition node freely on open canvas
    const next = sorted.map((p) =>
      p.id === drag.id
        ? { ...p, canvasX: Math.round(drag.startX + dx), canvasY: Math.round(drag.startY + dy) }
        : p
    );
    onChangePanels(next);
  };

  // Compute curved Bezier arrow links from #1 -> #2 -> #3 ...
  const arrows = useMemo(() => {
    const paths: Array<{ key: string; d: string; color: string }> = [];
    for (let i = 0; i < sorted.length - 1; i++) {
      const from = sorted[i];
      const to = sorted[i + 1];
      const p1 = positions.get(from.id);
      const p2 = positions.get(to.id);
      if (!p1 || !p2) continue;

      const c1x = p1.x + NODE_W / 2;
      const c1y = p1.y + NODE_H / 2;
      const c2x = p2.x + NODE_W / 2;
      const c2y = p2.y + NODE_H / 2;
      const dx = c2x - c1x;
      const dy = c2y - c1y;

      let sx = c1x, sy = c1y, ex = c2x, ey = c2y;
      let cx1 = c1x, cy1 = c1y, cx2 = c2x, cy2 = c2y;

      if (Math.abs(dx) >= Math.abs(dy)) {
        if (dx >= 0) {
          sx = p1.x + NODE_W; sy = c1y;
          ex = p2.x; ey = c2y;
          const pull = Math.max(44, Math.abs(ex - sx) * 0.45);
          cx1 = sx + pull; cy1 = sy;
          cx2 = ex - pull; cy2 = ey;
        } else {
          sx = p1.x; sy = c1y;
          ex = p2.x + NODE_W; ey = c2y;
          const pull = Math.max(44, Math.abs(ex - sx) * 0.45);
          cx1 = sx - pull; cy1 = sy;
          cx2 = ex + pull; cy2 = ey;
        }
      } else {
        if (dy >= 0) {
          sx = c1x; sy = p1.y + NODE_H;
          ex = c2x; ey = p2.y;
          const pull = Math.max(40, Math.abs(ey - sy) * 0.45);
          cx1 = sx; cy1 = sy + pull;
          cx2 = ex; cy2 = ey - pull;
        } else {
          sx = c1x; sy = p1.y;
          ex = c2x; ey = p2.y + NODE_H;
          const pull = Math.max(40, Math.abs(ey - sy) * 0.45);
          cx1 = sx; cy1 = sy - pull;
          cx2 = ex; cy2 = ey + pull;
        }
      }

      paths.push({
        key: `${from.id}-${to.id}`,
        d: `M ${sx} ${sy} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${ex} ${ey}`,
        color: from.isCompleted ? '#2D7A4F' : '#0E7E8C',
      });
    }
    return paths;
  }, [sorted, positions]);

  const detailIdx = detailId ? sorted.findIndex((p) => p.id === detailId) : -1;
  const detailPanel = detailIdx >= 0 ? sorted[detailIdx] : null;
  const detailScene = detailPanel?.linkedSceneId ? scenesById.get(detailPanel.linkedSceneId) : undefined;
  const detailDialogues = detailScene ? dialogueByScene[detailScene.id] ?? [] : [];

  const toggleDone = (panelId: string) => {
    const next = sorted.map((p) =>
      p.id === panelId ? { ...p, isCompleted: !p.isCompleted } : p
    );
    onChangePanels(next);
  };

  if (sorted.length === 0) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 28, textAlign: 'center' }}>
        <div style={{ maxWidth: 360 }}>
          <Clapperboard size={44} color="var(--primary)" style={{ opacity: 0.75, marginBottom: 10 }} />
          <h3 style={{ margin: '0 0 6px' }}>No screenplay nodes yet</h3>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Open <strong>Board</strong> and add panels or tap <strong>Sync Scenes</strong> to generate storyboard cards. They will appear here as a draggable node sequence just like DaVinci Resolve.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, position: 'relative' }}>
      {/* Top Canvas Toolbar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '8px 14px', borderBottom: '1px solid color-mix(in srgb, var(--outline) 45%, transparent)', flexWrap: 'wrap' }}>
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          <strong>{sorted.length}</strong> nodes · Drag card onto another to <strong>swap sequence</strong> · Drag empty space to reposition · Tap for details
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn btn-outline btn-sm" onClick={autoArrange}>
            <LayoutGrid size={14} /> Arrange
          </button>
          <button className="btn btn-outline btn-sm" onClick={resetView}>
            <RotateCcw size={14} /> Fit
          </button>
        </div>
      </div>

      {/* Dotted Open Node Canvas */}
      <div
        ref={containerRef}
        onPointerDown={onCanvasPointerDown}
        onPointerMove={onCanvasPointerMove}
        onPointerUp={onCanvasPointerUp}
        onPointerCancel={onCanvasPointerUp}
        style={{
          flex: 1,
          position: 'relative',
          overflow: 'hidden',
          touchAction: 'none',
          cursor: panStartRef.current ? 'grabbing' : 'grab',
          backgroundColor: 'color-mix(in srgb, var(--bg) 92%, var(--surface-var))',
          backgroundImage: 'radial-gradient(color-mix(in srgb, var(--outline) 65%, transparent) 1.25px, transparent 1.25px)',
          backgroundSize: `${Math.max(14, 24 * zoom)}px ${Math.max(14, 24 * zoom)}px`,
          backgroundPosition: `${pan.x}px ${pan.y}px`,
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            transformOrigin: '0 0',
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
        >
          {/* SVG Sequence Arrows */}
          <svg
            style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1, overflow: 'visible', pointerEvents: 'none' }}
          >
            <defs>
              <marker id="fd-arrow-teal" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#0E7E8C" />
              </marker>
              <marker id="fd-arrow-green" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#2D7A4F" />
              </marker>
            </defs>
            {arrows.map((a) => (
              <path
                key={a.key}
                d={a.d}
                fill="none"
                stroke={a.color}
                strokeWidth="3"
                strokeOpacity="0.82"
                strokeLinecap="round"
                markerEnd={a.color === '#2D7A4F' ? 'url(#fd-arrow-green)' : 'url(#fd-arrow-teal)'}
              />
            ))}
          </svg>

          {/* Nodes */}
          {sorted.map((panel, idx) => {
            const pos = positions.get(panel.id) ?? slotPos(idx);
            const isDragging = draggingId === panel.id;
            const isSwapTarget = hoverTargetId === panel.id;
            const linkedScene = panel.linkedSceneId ? scenesById.get(panel.linkedSceneId) : undefined;
            const loc = linkedScene ? (sceneLocationPart(linkedScene.content) || linkedScene.content || `Scene ${linkedScene.sceneNumber ?? ''}`) : 'No scene';

            return (
              <div
                key={panel.id}
                data-node-card="true"
                onPointerDown={(e) => onNodePointerDown(e, panel, idx)}
                onPointerMove={onNodePointerMove}
                onPointerUp={onNodePointerUp}
                onPointerCancel={onNodePointerUp}
                style={{
                  position: 'absolute',
                  left: pos.x,
                  top: pos.y,
                  width: NODE_W,
                  height: NODE_H,
                  borderRadius: 14,
                  overflow: 'hidden',
                  background: 'var(--surface)',
                  border: isSwapTarget
                    ? '2.5px solid var(--primary)'
                    : isDragging
                      ? '2px solid var(--el-shot)'
                      : '1.5px solid color-mix(in srgb, var(--outline) 80%, transparent)',
                  boxShadow: isDragging
                    ? '0 18px 40px rgba(0,0,0,0.28)'
                    : isSwapTarget
                      ? '0 0 0 5px color-mix(in srgb, var(--primary) 26%, transparent)'
                      : '0 6px 18px rgba(0,0,0,0.10)',
                  zIndex: isDragging ? 30 : isSwapTarget ? 20 : 10,
                  cursor: isDragging ? 'grabbing' : 'grab',
                  userSelect: 'none',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                {/* Thumbnail */}
                <div style={{ height: NODE_IMG_H, position: 'relative', background: 'var(--surface-var)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <LocalImage
                    imageRef={panel.imageRef}
                    alt={`Panel ${idx + 1}`}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    fallback={
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, color: 'var(--text-muted)', fontSize: 11 }}>
                        <ImageIcon size={24} style={{ opacity: 0.45 }} />
                        <span>{shotTypeLabel(panel.shotType)}</span>
                      </div>
                    }
                  />
                  {/* Sequence # Badge */}
                  <span
                    className="badge"
                    style={{
                      position: 'absolute',
                      top: 7,
                      left: 7,
                      background: 'rgba(18, 24, 20, 0.82)',
                      color: '#fff',
                      fontSize: 11,
                      padding: '2px 7px',
                    }}
                  >
                    #{idx + 1}
                  </span>
                  {panel.isCompleted && (
                    <span
                      style={{
                        position: 'absolute',
                        top: 7,
                        right: 7,
                        background: '#2D7A4F',
                        color: '#fff',
                        borderRadius: 999,
                        padding: 2,
                        display: 'inline-flex',
                      }}
                    >
                      <CheckCircle2 size={14} />
                    </span>
                  )}
                  {isSwapTarget && (
                    <div style={{ position: 'absolute', inset: 0, background: 'rgba(45,122,79,0.28)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 800, fontSize: 12, textShadow: '0 1px 4px rgba(0,0,0,0.6)' }}>
                      DROP TO SWAP
                    </div>
                  )}
                </div>

                {/* Minimal Card Face: Shot + Location ONLY */}
                <div style={{ flex: 1, padding: '8px 10px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 2 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--el-shot)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {shotTypeLabel(panel.shotType)}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--el-scene)', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {loc}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Zoom HUD */}
        <div
          style={{
            position: 'absolute',
            right: 14,
            bottom: 14,
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            background: 'color-mix(in srgb, var(--surface) 92%, transparent)',
            backdropFilter: 'blur(8px)',
            border: '1px solid var(--outline)',
            borderRadius: 999,
            padding: '4px 6px',
            boxShadow: '0 6px 18px rgba(0,0,0,0.12)',
          }}
        >
          <button className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => adjustZoomBy(0.84)} title="Zoom out">
            <Minus size={15} />
          </button>
          <span style={{ fontSize: 11, fontWeight: 700, minWidth: 42, textAlign: 'center' }}>
            {Math.round(zoom * 100)}%
          </span>
          <button className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => adjustZoomBy(1.18)} title="Zoom in">
            <Plus size={15} />
          </button>
        </div>
      </div>

      {/* Tap-for-details Modal */}
      {detailPanel && (
        <div className="modal-backdrop" onClick={() => setDetailId(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <div>
                <div className="badge" style={{ background: 'var(--primary-container)', color: 'var(--on-primary-container)', marginBottom: 4 }}>
                  SEQUENCE #{detailIdx + 1}
                </div>
                <h3 style={{ margin: 0, color: 'var(--el-shot)' }}>
                  {shotTypeLabel(detailPanel.shotType)} · {detailPanel.cameraMovement}
                </h3>
              </div>
              <button className="icon-btn" onClick={() => setDetailId(null)}>
                <X size={20} />
              </button>
            </div>

            <div style={{ width: '100%', aspectRatio: String(formatRatioValue(project.aspectRatio)), borderRadius: 12, overflow: 'hidden', background: 'var(--surface-var)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
              <LocalImage
                imageRef={detailPanel.imageRef}
                alt={`Panel ${detailIdx + 1}`}
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                fallback={<div style={{ color: 'var(--text-muted)', fontSize: 12 }}>No local sketch/image attached</div>}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginBottom: 12 }}>
              <div className="card" style={{ padding: 10 }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)' }}>SCENE</div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--el-scene)', marginTop: 2 }}>
                  {detailScene ? `${detailScene.sceneNumber ? `SC ${detailScene.sceneNumber} · ` : ''}${detailScene.content || 'Untitled'}` : 'Unlinked'}
                </div>
              </div>
              <div className="card" style={{ padding: 10 }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)' }}>DURATION</div>
                <div style={{ fontSize: 12, fontWeight: 700, marginTop: 2 }}>
                  {detailPanel.durationSec}s · {detailPanel.isCompleted ? 'Completed' : 'Planned'}
                </div>
              </div>
            </div>

            {detailPanel.description && (
              <div className="card" style={{ padding: 10, marginBottom: 12 }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 3 }}>SHOT NOTES</div>
                <div style={{ fontSize: 13, lineHeight: 1.45, color: 'var(--el-action)' }}>{detailPanel.description}</div>
              </div>
            )}

            {detailDialogues.length > 0 && (
              <div className="card" style={{ padding: 10, marginBottom: 12 }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
                  SCENE DIALOGUE ({detailDialogues.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 160, overflowY: 'auto' }}>
                  {detailDialogues.map((d, i) => (
                    <div key={i} style={{ fontSize: 12 }}>
                      <strong style={{ color: 'var(--el-character)' }}>{d.speaker.toUpperCase()}: </strong>
                      <em style={{ color: 'var(--el-dialogue)' }}>{d.text}</em>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <button
                className={`btn ${detailPanel.isCompleted ? 'btn-outline' : 'btn-primary'}`}
                onClick={() => toggleDone(detailPanel.id)}
              >
                {detailPanel.isCompleted ? <Circle size={15} /> : <CheckCircle2 size={15} />}
                {detailPanel.isCompleted ? 'Mark Pending' : 'Mark Completed'}
              </button>
              <button className="btn btn-tonal" onClick={() => setDetailId(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
