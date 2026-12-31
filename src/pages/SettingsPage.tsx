import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Cloud,
  CloudOff,
  Download,
  FolderOpen,
  HardDrive,
  Info,
  LogOut,
  Moon,
  Sun,
  Upload,
} from 'lucide-react';
import {
  AppSettings,
  AppTheme,
  AuthUser,
  WorkspaceSnapshot,
} from '../types/models';
import { apiUpdateFullName } from '../storage/api';
import {
  getConnectedFolderName,
  listAllLocalMedia,
  pickLocalMediaFolder,
  supportsDirectoryPicker,
} from '../storage/localMedia';
import {
  exportFullBackupZip,
  exportMediaFolderZip,
  importFullBackupZip,
  importMediaFolderZip,
} from '../exporters/exporters';

interface Props {
  settings: AppSettings;
  user: AuthUser | null;
  cloudConfigured: boolean;
  syncStatus: string;
  snapshot: WorkspaceSnapshot;
  onChangeSettings: (next: AppSettings) => void;
  onRestoreWorkspace: (next: WorkspaceSnapshot) => void;
  onUserUpdated: (next: AuthUser) => void;
  onSignOut: () => void;
  onBack: () => void;
  onToast: (msg: string) => void;
}

export const SettingsPage: React.FC<Props> = ({
  settings,
  user,
  cloudConfigured,
  syncStatus,
  snapshot,
  onChangeSettings,
  onRestoreWorkspace,
  onUserUpdated,
  onSignOut,
  onBack,
  onToast,
}) => {
  const [folderName, setFolderName] = useState<string | null>(null);
  const [mediaCount, setMediaCount] = useState(0);
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [savingName, setSavingName] = useState(false);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const mediaZipInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setFullName(user?.fullName ?? '');
  }, [user?.fullName]);

  const saveFullName = async () => {
    if (!user || savingName) return;
    const cleanName = fullName.trim();
    if (!cleanName) {
      onToast('Please enter your full name.');
      return;
    }
    setSavingName(true);
    try {
      const updated = await apiUpdateFullName(cleanName);
      onUserUpdated(updated);
      onToast('Full name saved — it will appear on your exports.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save your full name.');
    } finally {
      setSavingName(false);
    }
  };

  const refreshMediaStats = async () => {
    setFolderName(await getConnectedFolderName());
    const items = await listAllLocalMedia();
    setMediaCount(items.length);
  };

  useEffect(() => {
    void refreshMediaStats();
  }, []);

  const handlePickFolder = async () => {
    try {
      const name = await pickLocalMediaFolder();
      if (name) {
        setFolderName(name);
        onToast(`Connected dedicated folder: ${name}/FLEXDraft-Media`);
      }
    } catch {
      onToast('Folder selection cancelled.');
    }
  };

  const themes: Array<{ value: AppTheme; label: string; icon: React.ReactNode }> = [
    { value: 'LIGHT', label: 'Light', icon: <Sun size={15} /> },
    { value: 'DARK', label: 'Dark', icon: <Moon size={15} /> },
    { value: 'SEPIA', label: 'Sepia', icon: <Sun size={15} /> },
  ];

  return (
    <div className="app-shell">
      <div className="topbar">
        <button className="icon-btn" onClick={onBack} title="Back">
          <ArrowLeft size={20} />
        </button>
        <div>
          <div className="topbar-title">Settings</div>
          <div className="topbar-sub">Appearance · Sync &amp; Storage · Account</div>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: 16 }}>
        <div style={{ maxWidth: 680, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Account & Cloud Sync */}
          <div className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              {user ? <Cloud size={18} color="var(--primary)" /> : <CloudOff size={18} color="var(--text-muted)" />}
              <strong style={{ fontSize: 14 }}>Account &amp; Cloud Sync</strong>
            </div>
            {user ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>@{user.username}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {syncStatus} · Scripts &amp; compressed images sync securely (PBKDF2 auth)
                    </div>
                  </div>
                  <button className="btn btn-outline btn-sm" onClick={onSignOut}>
                    <LogOut size={14} /> Sign Out
                  </button>
                </div>
                <div style={{ marginTop: 12, display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}>
                      FULL NAME (PRINTED ON YOUR EXPORTS)
                    </label>
                    <input
                      className="input"
                      placeholder="e.g. Alex Rivera"
                      value={fullName}
                      maxLength={80}
                      onChange={(e) => setFullName(e.target.value)}
                      autoComplete="name"
                    />
                  </div>
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={saveFullName}
                    disabled={savingName || !fullName.trim() || fullName.trim() === (user.fullName ?? '').trim()}
                  >
                    {savingName ? 'Saving…' : 'Save Full Name'}
                  </button>
                </div>
              </>
            ) : (
              <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                {cloudConfigured
                  ? 'You are working locally. Sign out to log in or create a unique username & password.'
                  : 'Cloud sync is not connected on this host yet. Your scripts & media are saved safely on this device.'}
                <div style={{ marginTop: 8 }}>
                  <button className="btn btn-tonal btn-sm" onClick={onSignOut}>
                    <LogOut size={14} /> Open Sign In Screen
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Media Cache & Optional Backup Folder */}
          <div className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <HardDrive size={18} color="var(--primary)" />
              <strong style={{ fontSize: 14 }}>Media Cache &amp; Backup Folder</strong>
            </div>
            <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              Images and sketches are automatically compressed under <strong>500 KB</strong> and synced privately to your Cloudflare account when signed in (50 MB/user). A local copy is cached on this device ({mediaCount} file{mediaCount === 1 ? '' : 's'}) for fast offline access.
            </p>
            {supportsDirectoryPicker() && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 10, padding: '8px 10px', borderRadius: 10, background: 'var(--surface-var)' }}>
                <div style={{ fontSize: 12 }}>
                  {folderName ? (
                    <span>Connected: <strong>{folderName}/FLEXDraft-Media</strong></span>
                  ) : (
                    <span>No PC folder linked yet (using browser IndexedDB storage)</span>
                  )}
                </div>
                <button className="btn btn-primary btn-sm" onClick={handlePickFolder}>
                  <FolderOpen size={14} /> {folderName ? 'Change Folder' : 'Choose PC Folder'}
                </button>
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-tonal btn-sm" onClick={async () => { await exportMediaFolderZip(); onToast('Exported FLEXDraft-Media.zip'); }}>
                <Download size={14} /> Export Media ZIP
              </button>
              <button className="btn btn-outline btn-sm" onClick={() => mediaZipInputRef.current?.click()}>
                <Upload size={14} /> Import Media ZIP
              </button>
              <input
                ref={mediaZipInputRef}
                type="file"
                accept=".zip"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    const count = await importMediaFolderZip(f);
                    await refreshMediaStats();
                    onToast(`Imported ${count} image files into local storage`);
                  } catch {
                    onToast('Could not read Media ZIP.');
                  }
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          {/* Theme */}
          <div className="card">
            <strong style={{ display: 'block', fontSize: 14, marginBottom: 10 }}>Theme</strong>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {themes.map((t) => (
                <button
                  key={t.value}
                  className={`chip ${settings.theme === t.value ? 'active' : ''}`}
                  onClick={() => onChangeSettings({ ...settings, theme: t.value })}
                >
                  {t.icon} {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Script Font Size */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <strong style={{ fontSize: 14 }}>Script Font Size</strong>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--primary)' }}>{settings.fontSize}px</span>
            </div>
            <input
              type="range"
              min={11}
              max={24}
              value={settings.fontSize}
              onChange={(e) => onChangeSettings({ ...settings, fontSize: Number(e.target.value) })}
              style={{ width: '100%' }}
            />
            <div className="script-font" style={{ marginTop: 10, padding: 12, borderRadius: 10, background: 'var(--surface-var)', fontSize: settings.fontSize, lineHeight: 1.4 }}>
              <div style={{ color: 'var(--el-scene)', fontWeight: 700 }}>INT. COFFEE SHOP - DAY</div>
              <div style={{ color: 'var(--el-action)', marginTop: 4 }}>
                <strong style={{ color: 'var(--el-character)' }}>Maya</strong> sets down her notebook.
              </div>
              <div style={{ color: 'var(--el-character)', fontWeight: 700, textAlign: 'center', marginTop: 6 }}>MAYA</div>
              <div style={{ color: 'var(--el-dialogue)', fontStyle: 'italic', textAlign: 'center' }}>
                Every script, sketch, and shot stays in sync everywhere.
              </div>
            </div>
          </div>

          {/* Full Backup / Restore */}
          <div className="card">
            <strong style={{ display: 'block', fontSize: 14, marginBottom: 8 }}>Full Backup &amp; Restore</strong>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-outline btn-sm" onClick={async () => { await exportFullBackupZip(snapshot); onToast('Full backup ZIP downloaded'); }}>
                <Download size={14} /> Export Backup ZIP
              </button>
              <button className="btn btn-outline btn-sm" onClick={() => backupInputRef.current?.click()}>
                <Upload size={14} /> Restore Backup / .flexdraft
              </button>
              <input
                ref={backupInputRef}
                type="file"
                accept=".zip,.flexdraft"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    const restored = await importFullBackupZip(f);
                    onRestoreWorkspace(restored);
                    await refreshMediaStats();
                    onToast(`Restored ${restored.projects.length} project(s)`);
                  } catch (err) {
                    onToast(err instanceof Error ? err.message : 'Restore failed.');
                  }
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          {/* About */}
          <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <img src="./icons/icon.svg" alt="FLEXDrafts" style={{ width: 44, height: 44, borderRadius: 12 }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>FLEXDrafts Web PWA</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Screenplay · Storyboard · Kit · Responsive for iPhone, Android &amp; Desktop
              </div>
            </div>
            <Info size={16} color="var(--text-muted)" style={{ marginLeft: 'auto' }} />
          </div>
        </div>
      </div>
    </div>
  );
};
