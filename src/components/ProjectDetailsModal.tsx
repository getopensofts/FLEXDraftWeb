import React, { useState } from 'react';
import { X } from 'lucide-react';
import {
  ASPECT_RATIOS,
  AspectRatio,
  PROJECT_FORMATS,
  Project,
  ProjectFormat,
} from '../types/models';

interface Props {
  project: Project;
  onSave: (patch: Partial<Project>) => void;
  onClose: () => void;
}

/**
 * Modal for a project's details: title, format, aspect ratio, author, genre and team.
 * Projects created by older versions never asked for the credits, so they can be added here —
 * they are what every export prints.
 */
export const ProjectDetailsModal: React.FC<Props> = ({ project, onSave, onClose }) => {
  const [title, setTitle] = useState(project.title);
  const [format, setFormat] = useState<ProjectFormat>(project.format);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(project.aspectRatio);
  const [author, setAuthor] = useState(project.authorName);
  const [genre, setGenre] = useState(project.genre);
  const [team, setTeam] = useState(project.team);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onSave({
      title: title.trim(),
      format,
      aspectRatio,
      authorName: author.trim(),
      genre: genre.trim(),
      team: team.trim(),
    });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h3 style={{ margin: 0 }}>Project details</h3>
          <button className="icon-btn" onClick={onClose} title="Close">
            <X size={20} />
          </button>
        </div>
        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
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
            <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={!title.trim()}>Save details</button>
          </div>
        </form>
      </div>
    </div>
  );
};
