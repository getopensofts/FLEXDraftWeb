import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Briefcase,
  Camera,
  Cloud,
  CloudOff,
  FileText,
  Film,
  LayoutGrid,
  Pencil,
  Settings,
} from 'lucide-react';
import {
  AppSettings,
  AspectRatio,
  AuthUser,
  EntityCategory,
  ProductionEntity,
  Project,
  ProjectFormat,
  ScriptElement,
  StoryboardPanel,
  WorkspaceSnapshot,
  WorkspaceTab,
  formatProjectLabel,
  formatRatioLabel,
  isLegacyAuthor,
  normalizeProject,
} from './types/models';
import { applyThemeCssVars } from './lib/theme';
import { extractScriptEntities } from './lib/domain';
import {
  apiDeleteProject,
  apiFetchWorkspace,
  apiLogout,
  apiMe,
  apiSyncProject,
  checkCloudHealth,
  emptyWorkspace,
  loadCachedWorkspace,
  loadSettings,
  saveCachedWorkspace,
  saveSettings,
} from './storage/api';
import { setCloudMediaSyncEnabled } from './storage/localMedia';
import { AuthPage } from './pages/AuthPage';
import { HomePage } from './pages/HomePage';
import { SettingsPage } from './pages/SettingsPage';
import { WritePage } from './pages/WritePage';
import { BoardPage } from './pages/BoardPage';
import { ShotsPage } from './pages/ShotsPage';
import { StatsPage } from './pages/StatsPage';
import { ScreenplayCanvasPage } from './pages/ScreenplayCanvasPage';
import { KitPage } from './pages/KitPage';
import { ProjectDetailsModal } from './components/ProjectDetailsModal';

const NAV_TABS: Array<{ key: WorkspaceTab; label: string; icon: React.ReactNode }> = [
  { key: 'WRITE', label: 'Write', icon: <FileText size={18} /> },
  { key: 'BOARD', label: 'Board', icon: <LayoutGrid size={18} /> },
  { key: 'SHOTS', label: 'Shots', icon: <Camera size={18} /> },
  { key: 'STATS', label: 'Stats', icon: <BarChart3 size={18} /> },
  { key: 'SCREENPLAY', label: 'Screenplay', icon: <Film size={18} /> },
  { key: 'KIT', label: 'Kit', icon: <Briefcase size={18} /> },
];

export const App: React.FC = () => {
  /** Fills optional credits and swaps any stale hard-coded author for this user's full name. */
  const withCredits = useCallback(
    (snap: WorkspaceSnapshot, owner: string): WorkspaceSnapshot => ({
      ...snap,
      projects: (snap.projects ?? []).map((p) => normalizeProject(p, owner)),
    }),
    []
  );

  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [booting, setBooting] = useState(true);
  const [cloudConfigured, setCloudConfigured] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [offlineAccepted, setOfflineAccepted] = useState(false);
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot>(() => emptyWorkspace());
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('WRITE');
  const [showSettings, setShowSettings] = useState(false);
  /** Non-null while the "Project details" modal is open (from the list or the workspace). */
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState('Saved locally');
  const [toast, setToast] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const syncTimerRef = useRef<number | null>(null);
  const workspaceRef = useRef<WorkspaceSnapshot>(workspace);
  workspaceRef.current = workspace;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  // Apply theme CSS variables
  useEffect(() => {
    applyThemeCssVars(settings.theme);
    saveSettings(settings);
  }, [settings]);

  // Toggle silent private R2 media sync automatically when signed in
  useEffect(() => {
    setCloudMediaSyncEnabled(Boolean(user && cloudConfigured));
  }, [user, cloudConfigured]);

  // Initial boot: probe Cloudflare Functions health & active session
  useEffect(() => {
    let active = true;
    (async () => {
      const health = await checkCloudHealth();
      if (!active) return;
      setCloudConfigured(health.cloudConfigured);
      if (health.cloudConfigured) {
        try {
          const me = await apiMe();
          if (!active) return;
          if (me) {
            setUser(me);
            const cached = loadCachedWorkspace(me.id);
            setWorkspace(withCredits(cached, me.fullName ?? ''));
            try {
              const cloud = await apiFetchWorkspace();
              if (!active) return;
              const snap: WorkspaceSnapshot = withCredits(
                {
                  projects: cloud.projects ?? [],
                  elements: cloud.elements ?? [],
                  panels: cloud.panels ?? [],
                  entities: cloud.entities ?? [],
                  tags: cloud.tags ?? [],
                },
                me.fullName ?? ''
              );
              setWorkspace(snap);
              saveCachedWorkspace(me.id, snap);
              setSyncStatus('Synced with Cloudflare');
            } catch {
              setSyncStatus('Offline (cached locally)');
            }
          }
        } catch {
          // stay on auth screen
        }
      }
      setBooting(false);
    })();
    return () => { active = false; };
  }, []);

  const cacheKey = user ? user.id : 'local';

  const scheduleCloudSync = useCallback(
    (projectId: string, nextSnap: WorkspaceSnapshot) => {
      saveCachedWorkspace(cacheKey, nextSnap);
      if (!user || !cloudConfigured) {
        setSyncStatus('Saved on this device');
        return;
      }
      setSyncing(true);
      setSyncStatus('Syncing text...');
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = window.setTimeout(async () => {
        try {
          await apiSyncProject(projectId, workspaceRef.current);
          setSyncStatus('Synced with Cloudflare');
        } catch {
          setSyncStatus('Sync pending (saved locally)');
        } finally {
          setSyncing(false);
        }
      }, 900);
    },
    [cacheKey, user, cloudConfigured]
  );

  const handleAuthenticated = async (authedUser: AuthUser) => {
    setUser(authedUser);
    setOfflineAccepted(false);
    setShowSettings(false);
    setActiveProjectId(null);
    const cached = loadCachedWorkspace(authedUser.id);
    setWorkspace(withCredits(cached, authedUser.fullName ?? ''));
    try {
      const cloud = await apiFetchWorkspace();
      const snap: WorkspaceSnapshot = withCredits(
        {
          projects: cloud.projects ?? [],
          elements: cloud.elements ?? [],
          panels: cloud.panels ?? [],
          entities: cloud.entities ?? [],
          tags: cloud.tags ?? [],
        },
        authedUser.fullName ?? ''
      );
      setWorkspace(snap);
      saveCachedWorkspace(authedUser.id, snap);
      setSyncStatus('Synced with Cloudflare');
    } catch {
      setSyncStatus('Offline (cached locally)');
    }
    showToast(`Welcome, @${authedUser.username}`);
  };

  const handleContinueOffline = () => {
    setOfflineAccepted(true);
    setUser(null);
    const local = loadCachedWorkspace('local');
    setWorkspace(withCredits(local, ''));
    setSyncStatus('Saved on this device');
  };

  const handleSignOut = async () => {
    if (user) await apiLogout();
    setUser(null);
    setOfflineAccepted(false);
    setActiveProjectId(null);
    setShowSettings(false);
    setWorkspace(emptyWorkspace());
    showToast('Signed out');
  };

  /** Updates the signed-in user's full name and migrates any legacy author credits. */
  const handleUserUpdated = useCallback(
    (updated: AuthUser) => {
      setUser(updated);
      const owner = (updated.fullName ?? '').trim();
      if (!owner) return;
      const current = workspaceRef.current;
      const migratedIds: string[] = [];
      const now = Date.now();
      const projects = current.projects.map((project) => {
        if (!isLegacyAuthor(project.authorName)) return project;
        migratedIds.push(project.id);
        return { ...project, authorName: owner, updatedAt: now };
      });
      if (migratedIds.length === 0) return;
      const next: WorkspaceSnapshot = { ...current, projects };
      setWorkspace(next);
      saveCachedWorkspace(updated.id, next);
      if (cloudConfigured) {
        migratedIds.forEach((id) => {
          void apiSyncProject(id, next).catch(() => {
            showToast('Full name saved — credit sync will retry on next save.');
          });
        });
      }
    },
    [cloudConfigured, showToast]
  );

  const handleCreateProject = (
    title: string,
    format: ProjectFormat,
    aspectRatio: AspectRatio,
    authorName: string,
    genre: string,
    team: string
  ) => {
    const now = Date.now();
    const project: Project = {
      id: crypto.randomUUID(),
      title,
      format,
      aspectRatio,
      authorName: authorName.trim(),
      genre: genre.trim(),
      team: team.trim(),
      createdAt: now,
      updatedAt: now,
    };
    const starterLine: ScriptElement = {
      id: crypto.randomUUID(),
      projectId: project.id,
      orderIndex: 0,
      type: 'SCENE_HEADING',
      content: '',
      sceneNumber: 1,
    };
    const next: WorkspaceSnapshot = {
      ...workspace,
      projects: [project, ...workspace.projects],
      elements: [...workspace.elements, starterLine],
    };
    setWorkspace(next);
    setActiveProjectId(project.id);
    setActiveTab('WRITE');
    scheduleCloudSync(project.id, next);
    showToast(`Created "${title}"`);
  };

  const handleDeleteProject = (id: string) => {
    const next: WorkspaceSnapshot = {
      projects: workspace.projects.filter((p) => p.id !== id),
      elements: workspace.elements.filter((e) => e.projectId !== id),
      panels: workspace.panels.filter((p) => p.projectId !== id),
      entities: workspace.entities.filter((e) => e.projectId !== id),
      tags: workspace.tags.filter((t) => t.projectId !== id),
    };
    setWorkspace(next);
    saveCachedWorkspace(cacheKey, next);
    if (activeProjectId === id) setActiveProjectId(null);
    if (user && cloudConfigured) void apiDeleteProject(id);
    showToast('Project deleted');
  };

  /**
   * Saves edited project details (title, format, aspect ratio, author, genre, team) so projects
   * created before these credits existed can be filled in later.
   */
  const handleUpdateProject = (id: string, patch: Partial<Project>) => {
    const now = Date.now();
    const next: WorkspaceSnapshot = {
      ...workspace,
      projects: workspace.projects.map((p) => (p.id === id ? { ...p, ...patch, updatedAt: now } : p)),
    };
    setEditingProject(null);
    setWorkspace(next);
    saveCachedWorkspace(cacheKey, next);
    if (user && cloudConfigured) scheduleCloudSync(id, next);
    showToast('Project details saved');
  };

  const touchProject = (snap: WorkspaceSnapshot, projectId: string): WorkspaceSnapshot => ({
    ...snap,
    projects: snap.projects.map((p) => (p.id === projectId ? { ...p, updatedAt: Date.now() } : p)),
  });

  const handleChangeElements = (nextElements: ScriptElement[]) => {
    if (!activeProjectId) return;
    const next = touchProject(
      {
        ...workspace,
        elements: [
          ...workspace.elements.filter((e) => e.projectId !== activeProjectId),
          ...nextElements,
        ],
      },
      activeProjectId
    );
    setWorkspace(next);
    scheduleCloudSync(activeProjectId, next);
  };

  const handleChangePanels = (nextPanels: StoryboardPanel[]) => {
    if (!activeProjectId) return;
    const next = touchProject(
      {
        ...workspace,
        panels: [
          ...workspace.panels.filter((p) => p.projectId !== activeProjectId),
          ...nextPanels,
        ],
      },
      activeProjectId
    );
    setWorkspace(next);
    scheduleCloudSync(activeProjectId, next);
  };

  const handleChangeEntities = (nextEntities: ProductionEntity[]) => {
    if (!activeProjectId) return;
    const next = touchProject(
      {
        ...workspace,
        entities: [
          ...workspace.entities.filter((e) => e.projectId !== activeProjectId),
          ...nextEntities,
        ],
      },
      activeProjectId
    );
    setWorkspace(next);
    scheduleCloudSync(activeProjectId, next);
  };

  const handleAddTag = (
    elementId: string,
    category: EntityCategory,
    name: string,
    taggedText: string
  ) => {
    if (!activeProjectId) return;
    const cleanName = name.trim();
    if (!cleanName) return;
    const existing = workspace.entities.find(
      (e) =>
        e.projectId === activeProjectId &&
        e.category === category &&
        e.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    const entity =
      existing ??
      ({
        id: crypto.randomUUID(),
        projectId: activeProjectId,
        category,
        name: cleanName,
        notes: '',
        imageRef: null,
        ttsVoiceName: null,
      } satisfies ProductionEntity);
    const newTag = {
      id: crypto.randomUUID(),
      projectId: activeProjectId,
      elementId,
      entityId: entity.id,
      taggedText,
    };
    const next = touchProject(
      {
        ...workspace,
        entities: existing ? workspace.entities : [...workspace.entities, entity],
        tags: [...workspace.tags, newTag],
      },
      activeProjectId
    );
    setWorkspace(next);
    scheduleCloudSync(activeProjectId, next);
    showToast(`Tagged "${cleanName}" in ${category}`);
  };

  const handleRestoreWorkspace = (restored: WorkspaceSnapshot) => {
    const cleaned = withCredits(restored, user?.fullName ?? '');
    const mergedProjects = new Map(workspace.projects.map((p) => [p.id, p]));
    cleaned.projects.forEach((p) => mergedProjects.set(p.id, p));
    const importedIds = new Set(cleaned.projects.map((p) => p.id));
    const next: WorkspaceSnapshot = {
      projects: Array.from(mergedProjects.values()),
      elements: [
        ...workspace.elements.filter((e) => !importedIds.has(e.projectId)),
        ...cleaned.elements,
      ],
      panels: [
        ...workspace.panels.filter((p) => !importedIds.has(p.projectId)),
        ...cleaned.panels,
      ],
      entities: [
        ...workspace.entities.filter((e) => !importedIds.has(e.projectId)),
        ...cleaned.entities,
      ],
      tags: [
        ...workspace.tags.filter((t) => !importedIds.has(t.projectId)),
        ...cleaned.tags,
      ],
    };
    setWorkspace(next);
    saveCachedWorkspace(cacheKey, next);
    cleaned.projects.forEach((p) => {
      if (user && cloudConfigured) void apiSyncProject(p.id, next);
    });
  };

  const activeProject = useMemo(
    () => workspace.projects.find((p) => p.id === activeProjectId) ?? null,
    [workspace.projects, activeProjectId]
  );
  const projectElements = useMemo(
    () => workspace.elements.filter((e) => e.projectId === activeProjectId),
    [workspace.elements, activeProjectId]
  );
  const projectPanels = useMemo(
    () => workspace.panels.filter((p) => p.projectId === activeProjectId),
    [workspace.panels, activeProjectId]
  );
  const projectEntities = useMemo(
    () => workspace.entities.filter((e) => e.projectId === activeProjectId),
    [workspace.entities, activeProjectId]
  );
  const projectTags = useMemo(
    () => workspace.tags.filter((t) => t.projectId === activeProjectId),
    [workspace.tags, activeProjectId]
  );

  /** Scene heading ids in order — changes only when scenes are added or removed. */
  const sceneHeadingKey = useMemo(
    () =>
      projectElements
        .filter((e) => e.type === 'SCENE_HEADING')
        .sort((a, b) => a.orderIndex - b.orderIndex)
        .map((e) => e.id)
        .join('|'),
    [projectElements]
  );

  /** Characters and locations written in the script, mirrored into Kit automatically. */
  const scriptEntities = useMemo(() => extractScriptEntities(projectElements), [projectElements]);
  const scriptEntityKey = useMemo(
    () => scriptEntities.map((e) => `${e.category}:${e.name}`).join('|'),
    [scriptEntities]
  );

  /**
   * Same automatic Script -> Board sync as Android: when scene headings appear or change
   * (including opening an older project), add the missing storyboard panels. Deleting a
   * panel does not re-run this effect because the heading ids did not change.
   */
  useEffect(() => {
    if (!activeProjectId || !sceneHeadingKey) return;
    const projectId = activeProjectId;
    const snap = workspaceRef.current;
    const headings = snap.elements
      .filter((e) => e.projectId === projectId && e.type === 'SCENE_HEADING')
      .sort((a, b) => a.orderIndex - b.orderIndex);
    const projectPanelList = snap.panels.filter((p) => p.projectId === projectId);
    const linked = new Set(projectPanelList.map((p) => p.linkedSceneId).filter(Boolean));
    const missing = headings.filter((h) => !linked.has(h.id));
    if (missing.length === 0) return;
    let nextIdx = projectPanelList.reduce((max, p) => Math.max(max, p.orderIndex), -1) + 1;
    const added: StoryboardPanel[] = missing.map((h) => ({
      id: crypto.randomUUID(),
      projectId,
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
    const next = touchProject({ ...snap, panels: [...snap.panels, ...added] }, projectId);
    setWorkspace(next);
    scheduleCloudSync(projectId, next);
  }, [activeProjectId, sceneHeadingKey, scheduleCloudSync]);

  /**
   * Same automatic Script -> Kit sync as Android: characters and locations appear under
   * Characters / Locations shortly after the script pauses changing (debounced so partial
   * typing is not turned into entries).
   */
  useEffect(() => {
    if (!activeProjectId || !scriptEntityKey) return;
    const projectId = activeProjectId;
    const timer = window.setTimeout(() => {
      const snap = workspaceRef.current;
      const known = new Set(
        snap.entities
          .filter((e) => e.projectId === projectId)
          .map((e) => `${e.category}:${e.name.trim().toUpperCase()}`)
      );
      const missing = scriptEntities.filter((e) => !known.has(`${e.category}:${e.name}`));
      if (missing.length === 0) return;
      const added: ProductionEntity[] = missing.map((e) => ({
        id: crypto.randomUUID(),
        projectId,
        category: e.category,
        name: e.name,
        notes: '',
        imageRef: null,
        ttsVoiceName: null,
      }));
      const next = touchProject({ ...snap, entities: [...snap.entities, ...added] }, projectId);
      setWorkspace(next);
      scheduleCloudSync(projectId, next);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [activeProjectId, scriptEntityKey, scheduleCloudSync]);

  if (booting) {
    return (
      <div className="auth-page">
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          <img src="./icons/icon.svg" alt="FLEXDrafts" style={{ width: 64, height: 64, borderRadius: 16 }} />
          <div style={{ fontWeight: 700, fontSize: 16 }}>FLEXDrafts</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Loading workspace...</div>
        </div>
      </div>
    );
  }

  if (!user && !offlineAccepted) {
    return (
      <>
        <AuthPage
          cloudConfigured={cloudConfigured}
          onAuthenticated={handleAuthenticated}
          onContinueOffline={handleContinueOffline}
        />
        {toast && <div className="toast">{toast}</div>}
      </>
    );
  }

  if (showSettings) {
    return (
      <>
        <SettingsPage
          settings={settings}
          user={user}
          cloudConfigured={cloudConfigured}
          syncStatus={syncStatus}
          snapshot={workspace}
          onChangeSettings={setSettings}
          onRestoreWorkspace={handleRestoreWorkspace}
          onUserUpdated={handleUserUpdated}
          onSignOut={handleSignOut}
          onBack={() => setShowSettings(false)}
          onToast={showToast}
        />
        {toast && <div className="toast">{toast}</div>}
      </>
    );
  }

  if (!activeProject) {
    return (
      <>
        <HomePage
          projects={workspace.projects}
          user={user}
          syncStatus={syncStatus}
          defaultAuthor={user?.fullName ?? ''}
          onOpenProject={(id) => { setActiveProjectId(id); setActiveTab('WRITE'); }}
          onCreateProject={handleCreateProject}
          onDeleteProject={handleDeleteProject}
          onEditProject={setEditingProject}
          onOpenSettings={() => setShowSettings(true)}
          onSignOut={handleSignOut}
        />
        {editingProject && (
          <ProjectDetailsModal
            project={editingProject}
            onSave={(patch) => handleUpdateProject(editingProject.id, patch)}
            onClose={() => setEditingProject(null)}
          />
        )}
        {toast && <div className="toast">{toast}</div>}
      </>
    );
  }

  return (
    <div className="app-shell">
      <div className="topbar">
        <button className="icon-btn" onClick={() => setActiveProjectId(null)} title="Projects">
          <ArrowLeft size={20} />
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="topbar-title">{activeProject.title}</div>
          <div className="topbar-sub">
            {formatProjectLabel(activeProject.format)} · {formatRatioLabel(activeProject.aspectRatio)} · {syncStatus}
          </div>
        </div>
        <span title={syncStatus} style={{ display: 'inline-flex', alignItems: 'center', color: user ? 'var(--primary)' : 'var(--text-muted)' }}>
          {user ? <Cloud size={17} /> : <CloudOff size={17} />}
        </span>
        <button className="icon-btn" onClick={() => setEditingProject(activeProject)} title="Edit project details">
          <Pencil size={18} />
        </button>
        <button className="icon-btn" onClick={() => setShowSettings(true)} title="Settings">
          <Settings size={19} />
        </button>
      </div>

      <div className="workspace-body">
        <main className="workspace-main">
          {activeTab === 'WRITE' && (
            <WritePage
              project={activeProject}
              elements={projectElements}
              entities={projectEntities}
              tags={projectTags}
              fontSize={settings.fontSize}
              saving={syncing}
              onChangeElements={handleChangeElements}
              onAddTag={handleAddTag}
              onToast={showToast}
            />
          )}
          {activeTab === 'BOARD' && (
            <BoardPage
              project={activeProject}
              elements={projectElements}
              panels={projectPanels}
              onChangePanels={handleChangePanels}
              onToast={showToast}
            />
          )}
          {activeTab === 'SHOTS' && (
            <ShotsPage
              project={activeProject}
              elements={projectElements}
              onToast={showToast}
            />
          )}
          {activeTab === 'STATS' && (
            <StatsPage
              project={activeProject}
              elements={projectElements}
              panels={projectPanels}
              entities={projectEntities}
              onToast={showToast}
            />
          )}
          {activeTab === 'SCREENPLAY' && (
            <ScreenplayCanvasPage
              project={activeProject}
              elements={projectElements}
              panels={projectPanels}
              onChangePanels={handleChangePanels}
              onToast={showToast}
            />
          )}
          {activeTab === 'KIT' && (
            <KitPage
              project={activeProject}
              elements={projectElements}
              panels={projectPanels}
              entities={projectEntities}
              tags={projectTags}
              onChangeEntities={handleChangeEntities}
              onReplaceElements={handleChangeElements}
              onToast={showToast}
            />
          )}
        </main>

        <nav className="workspace-nav" aria-label="Workspace sections">
          {NAV_TABS.map((t) => (
            <button
              key={t.key}
              className={`nav-item ${activeTab === t.key ? 'active' : ''}`}
              onClick={() => setActiveTab(t.key)}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </nav>
      </div>

      {editingProject && (
        <ProjectDetailsModal
          project={editingProject}
          onSave={(patch) => handleUpdateProject(editingProject.id, patch)}
          onClose={() => setEditingProject(null)}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
};
