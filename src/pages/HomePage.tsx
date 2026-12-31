import React, { useMemo, useState } from 'react';
import {
  Cloud,
  Film,
  HardDrive,
  LogOut,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import {
  ASPECT_RATIOS,
  AspectRatio,
  AuthUser,
  PROJECT_FORMATS,
  Project,
  ProjectFormat,
  formatProjectLabel,
  formatRatioLabel,
} from '../types/models';
import { formatTimestamp } from '../lib/domain';

interface Props {
  projects: Project[];
  user: AuthUser | null;
  syncStatus: string;
  /** Signed-in user's full name — prefills the Author field of the New Project form. */
  defaultAuthor: string;
  onOpenProject: (id: string) => void;
  onCreateProject: (
    title: string,
    format: ProjectFormat,
    aspectRatio: AspectRatio,
    authorName: string,
    genre: string,
    team: string
  ) => void;
  onDeleteProject: (id: string) => void;
  /** Opens the details modal so existing projects can gain author/genre/team credits. */
  onEditProject: (project: Project) => void;
  onOpenSettings: () => void;
  onSignOut: () => void;
}

export const HomePage: React.FC<Props> = ({
  projects,
  user,
  syncStatus,
  defaultAuthor,
  onOpenProject,
  onCreateProject,
  onDeleteProject,
  onEditProject,
  onOpenSettings,
  onSignOut,
}) => {
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [format, setFormat] = useState<ProjectFormat>('SCREENPLAY');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('RATIO_16_9');
  const [author, setAuthor] = useState(defaultAuthor);
  const [genre, setGenre] = useState('');
  const [team, setTeam] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<Project | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...projects]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .filter((p) => !q || p.title.toLowerCase().includes(q) || p.format.toLowerCase().includes(q));
  }, [projects, query]);

  const submitNew = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = title.trim();
    if (!clean) return;
    onCreateProject(clean, format, aspectRatio, author, genre, team);
    setTitle('');
    setAuthor(defaultAuthor);
    setGenre('');
    setTeam('');
    setCreating(false);
  };

  return (
    <div className="app-shell">
      <div className="topbar">
        <img src="./icons/icon.svg" alt="FLEXDrafts" style={{ width: 32, height: 32, borderRadius: 9, flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="topbar-title">FLEXDrafts</div>
          <div className="topbar-sub">
            {user ? `@${user.username} · ${syncStatus}` : 'Screenplay · Storyboard · Kit'}
          </div>
        </div>
        <button className="icon-btn" onClick={onOpenSettings} title="Settings">
          <Settings size={19} />
        </button>
        {user && (
          <button className="icon-btn" onClick={onSignOut} title="Sign Out">
            <LogOut size={19} />
          </button>
        )}
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: 16 }}>
        <div style={{ maxWidth: 980, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="privacy-banner">
            {user ? <Cloud size={17} style={{ flexShrink: 0, marginTop: 1 }} /> : <HardDrive size={17} style={{ flexShrink: 0, marginTop: 1 }} />}
            <div>
              <strong>Your data stays under your control:</strong>{' '}
              {user
                ? 'Scripts and auto-compressed images/sketches (under 500 KB) sync privately to your Cloudflare account across phone, tablet, and PC.'
                : 'Working in local device mode. Text & media are saved on this device until Cloudflare D1 is connected.'}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 200, position: 'relative' }}>
              <Search size={16} color="var(--text-muted)" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
              <input
                className="input"
                style={{ paddingLeft: 36 }}
                placeholder="Search scripts & projects..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <button className="btn btn-primary" onClick={() => setCreating(true)}>
              <Plus size={17} /> New Project
            </button>
          </div>

          {filtered.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: 40 }}>
              <Film size={40} color="var(--primary)" style={{ opacity: 0.7, marginBottom: 10 }} />
              <h3 style={{ margin: '0 0 6px' }}>{projects.length === 0 ? 'Start your first screenplay' : 'No matching projects'}</h3>
              <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--text-muted)' }}>
                Write scripts, sketch storyboards, track shots, arrange your Screenplay node canvas, and run Table Read — on iPhone, Android, or desktop.
              </p>
              {projects.length === 0 && (
                <button className="btn btn-primary" onClick={() => setCreating(true)}>
                  <Plus size={16} /> Create Project
                </button>
              )}
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
              {filtered.map((p) => (
                <div
                  key={p.id}
                  className="card"
                  style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 8, transition: 'transform 0.12s' }}
                  onClick={() => onOpenProject(p.id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div style={{ fontWeight: 700, fontSize: 16, lineHeight: 1.25 }}>{p.title}</div>
                    <div style={{ display: 'flex', gap: 2, flexShrink: 0 }}>
                      <button
                        className="icon-btn"
                        style={{ width: 30, height: 30, color: 'var(--text-muted)' }}
                        onClick={(e) => { e.stopPropagation(); onEditProject(p); }}
                        title="Edit project details"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        className="icon-btn"
                        style={{ width: 30, height: 30, color: 'var(--text-muted)' }}
                        onClick={(e) => { e.stopPropagation(); setConfirmDelete(p); }}
                        title="Delete project"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <span className="badge" style={{ background: 'var(--primary-container)', color: 'var(--on-primary-container)' }}>
                      {formatProjectLabel(p.format).toUpperCase()}
                    </span>
                    <span className="badge" style={{ background: 'var(--surface-var)', color: 'var(--text-muted)' }}>
                      {formatRatioLabel(p.aspectRatio)}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 'auto' }}>
                    Updated {formatTimestamp(p.updatedAt)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Create Project Modal */}
      {creating && (
        <div className="modal-backdrop" onClick={() => setCreating(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 style={{ margin: 0 }}>New Project</h3>
              <button className="icon-btn" onClick={() => setCreating(false)}><X size={20} /></button>
            </div>
            <form onSubmit={submitNew} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}>TITLE</label>
                <input
                  className="input"
                  autoFocus
                  placeholder="My Short Film"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}>AUTHOR</label>
                <input
                  className="input"
                  placeholder="Who is credited as the writer?"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                />
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <div style={{ flex: 1 }}>
                  <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}>GENRE</label>
                  <input
                    className="input"
                    placeholder="e.g. Drama"
                    value={genre}
                    onChange={(e) => setGenre(e.target.value)}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}>TEAM</label>
                  <input
                    className="input"
                    placeholder="e.g. Northside Films"
                    value={team}
                    onChange={(e) => setTeam(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>FORMAT</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {PROJECT_FORMATS.map((f) => (
                    <button
                      type="button"
                      key={f.value}
                      className={`chip ${format === f.value ? 'active' : ''}`}
                      onClick={() => setFormat(f.value)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>STORYBOARD ASPECT RATIO</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  {ASPECT_RATIOS.map((r) => (
                    <button
                      type="button"
                      key={r.value}
                      className={`chip ${aspectRatio === r.value ? 'active' : ''}`}
                      onClick={() => setAspectRatio(r.value)}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                <button type="button" className="btn btn-outline" onClick={() => setCreating(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={!title.trim()}>Create</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {confirmDelete && (
        <div className="modal-backdrop" onClick={() => setConfirmDelete(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 400 }}>
            <h3 style={{ margin: '0 0 8px' }}>Delete "{confirmDelete.title}"?</h3>
            <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--text-muted)' }}>
              This deletes the project text from your workspace (and Cloudflare cloud if signed in).
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn btn-outline" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button
                className="btn btn-danger"
                onClick={() => {
                  onDeleteProject(confirmDelete.id);
                  setConfirmDelete(null);
                }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
