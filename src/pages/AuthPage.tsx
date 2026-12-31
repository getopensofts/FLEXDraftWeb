import React, { useState } from 'react';
import { HardDrive, Lock, ShieldCheck, User } from 'lucide-react';
import { AuthUser } from '../types/models';
import { apiLogin, apiRegister } from '../storage/api';

interface Props {
  cloudConfigured: boolean;
  onAuthenticated: (user: AuthUser) => void;
  onContinueOffline: () => void;
}

export const AuthPage: React.FC<Props> = ({
  cloudConfigured,
  onAuthenticated,
  onContinueOffline,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanUser = username.trim();
    const cleanName = fullName.trim();
    if (mode === 'register' && !cleanName) {
      setError('Please enter your full name — it is printed on your exports.');
      return;
    }
    if (cleanUser.length < 3) {
      setError('Username must be at least 3 characters.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setBusy(true);
    try {
      const user = mode === 'register'
        ? await apiRegister(cleanUser, password, cleanName)
        : await apiLogin(cleanUser, password);
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 18 }}>
          <img
            src="./icons/icon.svg"
            alt="FLEXDrafts"
            style={{ width: 72, height: 72, borderRadius: 18, boxShadow: '0 4px 14px rgba(0,0,0,0.08)' }}
          />
          <h1 style={{ margin: '12px 0 2px', fontSize: 22, fontWeight: 800 }}>FLEXDrafts Web</h1>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Screenplay · Storyboard · Kit</div>
        </div>

        {cloudConfigured ? (
          <>
            <div style={{ display: 'flex', gap: 6, marginBottom: 14, background: 'var(--surface-var)', padding: 4, borderRadius: 12 }}>
              <button
                type="button"
                className={`btn ${mode === 'register' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ flex: 1 }}
                onClick={() => { setMode('register'); setError(null); }}
              >
                Create Account
              </button>
              <button
                type="button"
                className={`btn ${mode === 'login' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ flex: 1 }}
                onClick={() => { setMode('login'); setError(null); }}
              >
                Sign In
              </button>
            </div>

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {mode === 'register' && (
                <label style={{ fontSize: 12, fontWeight: 600 }}>
                  Full Name (printed on your exports)
                  <div style={{ position: 'relative', marginTop: 4 }}>
                    <User size={16} style={{ position: 'absolute', left: 11, top: 12, color: 'var(--text-muted)' }} />
                    <input
                      className="input"
                      style={{ paddingLeft: 34 }}
                      placeholder="e.g. Alex Rivera"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      autoComplete="name"
                      required
                    />
                  </div>
                </label>
              )}

              <label style={{ fontSize: 12, fontWeight: 600 }}>
                Unique Username
                <div style={{ position: 'relative', marginTop: 4 }}>
                  <User size={16} style={{ position: 'absolute', left: 11, top: 12, color: 'var(--text-muted)' }} />
                  <input
                    className="input"
                    style={{ paddingLeft: 34 }}
                    placeholder="e.g. mohit_films"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoComplete="username"
                    required
                  />
                </div>
              </label>

              <label style={{ fontSize: 12, fontWeight: 600 }}>
                Password
                <div style={{ position: 'relative', marginTop: 4 }}>
                  <Lock size={16} style={{ position: 'absolute', left: 11, top: 12, color: 'var(--text-muted)' }} />
                  <input
                    type="password"
                    className="input"
                    style={{ paddingLeft: 34 }}
                    placeholder="At least 6 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    required
                  />
                </div>
              </label>

              {error && (
                <div style={{ color: 'var(--error)', fontSize: 12, fontWeight: 600 }}>{error}</div>
              )}

              <button type="submit" className="btn btn-primary" style={{ marginTop: 4, padding: 12 }} disabled={busy}>
                {busy ? 'Please wait…' : mode === 'register' ? 'Create Account & Start Writing' : 'Sign In'}
              </button>
            </form>
          </>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--text-muted)', textAlign: 'center' }}>
              Cloud account sync (Cloudflare D1) is not connected on this preview yet. You can start immediately in offline local mode — every feature works right in your browser.
            </div>
            <button type="button" className="btn btn-primary" style={{ padding: 12 }} onClick={onContinueOffline}>
              Continue on This Device
            </button>
          </div>
        )}

        <div className="privacy-banner" style={{ marginTop: 16 }}>
          <ShieldCheck size={18} style={{ flexShrink: 0, color: 'var(--primary)', marginTop: 1 }} />
          <div>
            <strong>Private Cloud Sync.</strong> Your account, scripts, tags, storyboard layout, and auto-compressed images/sketches (under 500 KB) sync securely to your private Cloudflare account across iPhone, Android, and desktop.
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 12, fontSize: 11, color: 'var(--text-muted)' }}>
          <HardDrive size={13} />
          <span>Works on iPhone, Android, and Desktop · Installable PWA</span>
        </div>

        {cloudConfigured && (
          <button
            type="button"
            className="btn btn-ghost"
            style={{ width: '100%', marginTop: 8, fontSize: 12, color: 'var(--text-muted)' }}
            onClick={onContinueOffline}
          >
            Continue offline without account
          </button>
        )}
      </div>
    </div>
  );
};
