import React, { useMemo, useState } from 'react';
import { ChevronDown, FileDown, List } from 'lucide-react';
import { Project, ScriptElement } from '../types/models';
import { buildShotList } from '../lib/domain';
import { exportShotsPdf } from '../exporters/exporters';

interface Props {
  project: Project;
  elements: ScriptElement[];
  onToast: (msg: string) => void;
}

export const ShotsPage: React.FC<Props> = ({ project, elements, onToast }) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const shots = useMemo(() => buildShotList(elements), [elements]);

  return (
    <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '10px 12px 28px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {shots.length} shot{shots.length === 1 ? '' : 's'} from the script
        </span>
        <button
          className="btn btn-tonal btn-sm"
          disabled={shots.length === 0}
          onClick={() => { exportShotsPdf(project, elements); onToast('Exported Shots PDF'); }}
        >
          <FileDown size={14} /> Export PDF
        </button>
      </div>

      {shots.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 34 }}>
          <List size={38} style={{ color: 'var(--el-shot)', opacity: 0.65 }} />
          <h3 style={{ margin: '10px 0 4px' }}>No shots in the script yet</h3>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: 0 }}>
            Tap <strong>[Shot]</strong> in the Write tab to add shots. Every shot appears here automatically.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {shots.map((s) => {
            const open = expandedId === s.id;
            return (
              <div
                key={s.id}
                className="card"
                style={{ padding: '10px 12px', cursor: 'pointer' }}
                onClick={() => setExpandedId(open ? null : s.id)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <strong style={{ color: 'var(--el-shot)', minWidth: 30, fontSize: 12 }}>#{s.index + 1}</strong>
                  <strong style={{ flex: 1, fontSize: 14 }}>{s.label}</strong>
                  <ChevronDown size={18} style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s', color: 'var(--text-muted)' }} />
                </div>
                {open && (
                  <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid color-mix(in srgb, var(--outline) 45%, transparent)', fontSize: 12 }}>
                    <div style={{ color: 'var(--el-scene)', fontWeight: 600 }}>
                      {s.sceneHeading || 'Not inside a scene yet'}
                    </div>
                    {s.detail && <div style={{ color: 'var(--el-action)', marginTop: 4 }}>{s.detail}</div>}
                    <div style={{ marginTop: 6, color: 'var(--text-muted)' }}>
                      {s.speakers.length === 0
                        ? 'No dialogue under this shot.'
                        : s.speakers.map((sp) => `${sp.name}: ${sp.dialogueCount} line${sp.dialogueCount === 1 ? '' : 's'}`).join(' · ')}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
