import { useEffect, useState } from 'react';
import { NATIVE, openExternal } from '../lib/native';
import { RELEASES_PAGE, checkForUpdate, download, type UpdateState } from '../lib/update';
import { Card } from './kit';

const when = (t: number) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Settings → App: the installed version, and a newer release to install if there is one. */
export function AppUpdate() {
  const [st, setSt] = useState<UpdateState | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (force: boolean) => {
    setBusy(true);
    setSt(await checkForUpdate(force));
    setBusy(false);
  };
  useEffect(() => void (NATIVE ? run(false) : undefined), []);
  if (!NATIVE)
    return (
      <Card>
        <strong>SharpshooterLog {import.meta.env.VITE_APP_VERSION ? `v${import.meta.env.VITE_APP_VERSION}` : '(local build)'}</strong>
        <div className="small muted">
          The web version updates itself.{' '}
          <a href={RELEASES_PAGE} target="_blank" rel="noopener">
            Android app
          </a>
        </div>
      </Card>
    );
  if (!st) return null;
  const u = st.update;
  return (
    <Card tone={u ? 'warn' : undefined}>
      {u ? (
        <>
          <div className="between">
            <strong style={{ color: 'var(--brick)' }}>Update available: v{u.version}</strong>
            <button className="btn primary small" onClick={() => download(u)}>
              Download
            </button>
          </div>
          <p className="small muted" style={{ margin: '6px 0 0' }}>
            You have v{st.installed}. {NATIVE ? 'Download, then open it from the notification or Files to install. Your log stays.' : 'This is the Android app; the web version updates itself.'}
          </p>
        </>
      ) : (
        <div className="between">
          <div>
            <strong>SharpshooterLog v{st.installed}</strong>
            <div className="small muted">
              {st.error ? `Couldn't check: ${st.error}.` : `Up to date · checked ${when(st.checkedAt)}`}
            </div>
          </div>
          <button className="btn small" disabled={busy} onClick={() => run(true)}>
            {busy ? 'Checking…' : 'Check now'}
          </button>
        </div>
      )}
      {st.error && (
        <p className="small" style={{ margin: '6px 0 0' }}>
          <a
            href={RELEASES_PAGE}
            onClick={(e) => {
              e.preventDefault();
              openExternal(RELEASES_PAGE);
            }}
          >
            Open the releases page
          </a>{' '}
          (needs you signed in to GitHub in the browser).
        </p>
      )}
    </Card>
  );
}
