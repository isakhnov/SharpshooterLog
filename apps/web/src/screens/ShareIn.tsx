import { useEffect, useState } from 'react';
import { addFiles } from '../lib/capture';
import { clearShared, onShared, sharedFiles } from '../lib/native';
import { all } from '../store/db';
import { Card, Empty, Header, go, useLive } from '../ui/kit';

const kindOf = (f: File) => (f.type.startsWith('image/') ? 'screenshot' : /csv|text/.test(f.type) || /\.csv$/i.test(f.name) ? 'Xero CSV' : 'other');

/** Files shared from another app: pick the session they belong to. */
export function ShareIn() {
  const [files, setFiles] = useState(sharedFiles);
  const [msg, setMsg] = useState('');
  useEffect(() => onShared(() => setFiles(sharedFiles())), []);
  const data = useLive(async () => {
    const [sessions, rifles] = await Promise.all([all('sessions'), all('rifles')]);
    return { sessions: sessions.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.createdAt < b.createdAt ? 1 : -1)).slice(0, 8), rifles };
  });
  const today = new Date().toISOString().slice(0, 10);

  const addTo = async (id: string) => {
    const sess = (await all('sessions')).find((s) => s.id === id);
    if (!sess) return;
    const out = await addFiles(sess, files);
    clearShared();
    setMsg(out);
    go('session/' + id);
  };

  const counts = files.reduce<Record<string, number>>((m, f) => ((m[kindOf(f)] = (m[kindOf(f)] ?? 0) + 1), m), {});
  return (
    <>
      <Header title="Shared to the log" back="#/" />
      <main>
        {!files.length ? (
          <Card tone="quiet">
            <Empty>{msg || 'Nothing waiting. Share ShotMarker screenshots or a Xero CSV to SharpshooterLog from any app.'}</Empty>
          </Card>
        ) : (
          <>
            <Card>
              <strong>
                {Object.entries(counts)
                  .map(([k, n]) => `${n} ${k}${n > 1 ? 's' : ''}`)
                  .join(', ')}
              </strong>
              <ul className="small muted" style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                {files.map((f, i) => (
                  <li key={i}>{f.name}</li>
                ))}
              </ul>
            </Card>
            <h2>Add to a session</h2>
            <Card>
              <a className="btn primary" href="#/new/shared">
                Start a new session with these
              </a>
            </Card>
            {data?.sessions.map((s) => (
              <Card key={s.id} onClick={() => addTo(s.id)}>
                <div className="between">
                  <strong>{s.date === today ? 'Today' : s.date}</strong>
                  <span className="muted small">{s.distanceYd} yd</span>
                </div>
                <div className="small">{data.rifles.find((r) => r.id === s.rifleId)?.name ?? 'Rifle not in the library'}</div>
                <div className="small muted">{s.groups.length} groups so far</div>
              </Card>
            ))}
            <div className="btns">
              <button className="btn ghost small" onClick={() => (clearShared(), go(''))}>
                Discard
              </button>
            </div>
          </>
        )}
      </main>
    </>
  );
}
