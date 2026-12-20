import { useEffect, useState } from 'react';
import { DEMO } from '../mode';
import { all, getFile, outbox } from '../store/db';
import { AppUpdate } from '../ui/AppUpdate';
import { Card, Empty, Header, useLive } from '../ui/kit';

const WHAT: Record<string, string> = {
  sessions: 'Session',
  files: 'File',
  parts: 'Part',
  bases: 'Rifle base',
  rifles: 'Rifle',
  ammo: 'Load',
};

/** What is waiting to go to the server. Each item is keyed by its record, so sending twice is harmless. */
export function Sync() {
  const items = useLive(async () => {
    const [o, sessions, rifles, parts, bases, ammo] = await Promise.all([outbox(), all('sessions'), all('rifles'), all('parts'), all('bases'), all('ammo')]);
    const rifleName = (id: string) => rifles.find((r) => r.id === id)?.name ?? 'rifle';
    const named = await Promise.all(
      o.map(async (i) => {
        let name = i.refId;
        if (i.store === 'sessions') {
          const s = sessions.find((x) => x.id === i.refId);
          if (s) name = `${s.date} · ${rifleName(s.rifleId)} · ${s.distanceYd} yd`;
        } else if (i.store === 'rifles') name = rifleName(i.refId);
        else if (i.store === 'parts') name = parts.find((x) => x.id === i.refId)?.name ?? name;
        else if (i.store === 'bases') name = bases.find((x) => x.id === i.refId)?.name ?? name;
        else if (i.store === 'ammo') name = ammo.find((x) => x.id === i.refId)?.name ?? name;
        else if (i.store === 'files') name = (await getFile(i.refId))?.name ?? name;
        return { ...i, name };
      }),
    );
    return named.sort((a, b) => (a.at < b.at ? 1 : -1));
  });
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const f = () => setOnline(navigator.onLine);
    addEventListener('online', f);
    addEventListener('offline', f);
    return () => {
      removeEventListener('online', f);
      removeEventListener('offline', f);
    };
  }, []);
  if (!items) return null;
  const counts = items.reduce<Record<string, number>>((m, i) => ((m[i.store] = (m[i.store] ?? 0) + 1), m), {});
  return (
    <>
      <Header title="Settings" sub={DEMO ? 'Try-out' : online ? 'Online' : 'Offline: everything is kept on this device'} />
      <main>
        <h2>App</h2>
        <AppUpdate />
        <h2>Sync</h2>
        <Card tone="warn">
          <p className="small" style={{ margin: 0 }}>
            {DEMO
              ? 'Try-out: nothing is stored or sent. In the app, every change you make waits here until there is signal, then goes to the server.'
              : 'Not connected to a server yet. Sign-in and the server are the next step of Phase 1; until then everything stays on this device, and the items below will be sent once it exists.'}
          </p>
        </Card>
        <Card>
          <div className="between">
            <strong>{items.length} waiting</strong>
            <button className="btn small" disabled>
              Sync now
            </button>
          </div>
          <p className="small muted" style={{ marginBottom: 0 }}>
            {Object.entries(counts)
              .map(([k, n]) => `${n} ${(WHAT[k] ?? k).toLowerCase()}${n > 1 ? 's' : ''}`)
              .join(' · ') || 'Nothing to send.'}
          </p>
        </Card>
        {!items.length && <Empty>Nothing waiting.</Empty>}
        {items.slice(0, 50).map((i) => (
          <Card key={i.id}>
            <div className="between small">
              <span>
                <span className="muted">{WHAT[i.store] ?? i.store}</span> {i.name}
              </span>
              <span className="muted">{new Date(i.at).toLocaleString()}</span>
            </div>
          </Card>
        ))}
      </main>
    </>
  );
}
