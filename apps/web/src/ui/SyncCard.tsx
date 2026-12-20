import { useEffect, useState } from 'react';
import { openExternal } from '../lib/native';
import { DEMO } from '../mode';
import { onSyncStatus, signIn, signOut, syncNow, syncStatus } from '../sync/run';
import { Card, ConfirmButton } from './kit';

const ago = (iso?: string) => {
  if (!iso) return 'never';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

const files = (n: number) => `${n} file${n === 1 ? '' : 's'}`;

/** Settings → Sync: your Google Drive copy of the log. */
export function SyncCard({ waiting }: { waiting: number }) {
  const [s, setS] = useState(syncStatus);
  useEffect(() => onSyncStatus(() => setS(syncStatus())), []);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  if (DEMO)
    return (
      <Card tone="warn">
        <p className="small" style={{ margin: 0 }}>
          Try-out: nothing is stored or sent. In the app, your log is copied to a SharpshooterLog folder in your own Google Drive, and your other devices read it from there.
        </p>
      </Card>
    );
  if (s.state === 'not-set-up')
    return (
      <Card tone="warn">
        <p className="small" style={{ margin: 0 }}>
          Drive sync isn't set up in this build yet (it needs the app's Google sign-in id). Everything stays on this device until then; the items below go once it is.
        </p>
      </Card>
    );
  if (s.state === 'signed-out')
    return (
      <Card>
        <strong>Keep a copy in your Google Drive</strong>
        <p className="small muted">
          Your log goes to a SharpshooterLog folder in your Drive, and your other devices pick it up from there. The app can see only the files it makes, nothing else in your Drive.
        </p>
        {s.error && s.error !== 'Not signed in' && <p className="small" style={{ color: 'var(--brick)' }}>{s.error}</p>}
        <button className="btn primary" onClick={() => void signIn()}>
          Sign in with Google
        </button>
      </Card>
    );
  const r = s.last;
  return (
    <Card tone={s.state === 'error' ? 'warn' : undefined}>
      <div className="between">
        <div>
          <strong>{s.state === 'syncing' ? 'Syncing…' : s.state === 'error' ? "Couldn't sync" : 'Google Drive'}</strong>
          <div className="small muted">
            Last synced {ago(s.lastAt)}
            {waiting > 0 && ` · ${waiting} waiting`}
          </div>
        </div>
        <button className="btn small primary" disabled={s.state === 'syncing'} onClick={() => void syncNow(true)}>
          Sync now
        </button>
      </div>
      {s.error && <p className="small" style={{ color: 'var(--brick)', margin: '6px 0 0' }}>{s.error}</p>}
      {r && s.state !== 'error' && (
        <p className="small muted" style={{ margin: '6px 0 0' }}>
          Last time: {r.sent} sent{r.filesUp ? ` (${files(r.filesUp)})` : ''}, {r.received} received{r.filesDown ? ` (${files(r.filesDown)})` : ''}
          {r.waiting ? `, ${r.waiting} waiting for files from another device` : ''}.
        </p>
      )}
      <div className="btns" style={{ marginTop: 8 }}>
        {s.folderUrl && (
          <button className="btn small" onClick={() => openExternal(s.folderUrl!)}>
            Open the folder in Drive
          </button>
        )}
        <ConfirmButton label="Sign out" ask="Sign out? Your log stays on this device and in Drive." onConfirm={() => void signOut()} />
      </div>
    </Card>
  );
}
