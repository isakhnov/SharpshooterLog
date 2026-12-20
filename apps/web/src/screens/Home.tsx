import { useEffect } from 'react';
import { demoSessions } from '../lib/demo';
import { DEMO } from '../mode';
import { analyse } from '../lib/analysis';
import { all, allDerived, get, put, resetAll } from '../store/db';
import { Card, ConfirmButton, Empty, Header, go, up, useLive } from '../ui/kit';

export function Home() {
  const data = useLive(async () => {
    const [sessions, rifles, ammo, derived] = await Promise.all([all('sessions'), all('rifles'), all('ammo'), allDerived()]);
    return { sessions: sessions.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.createdAt < b.createdAt ? 1 : -1)), rifles, ammo, derived };
  });
  // Analyse any session not analysed yet, oldest first so dials carry in order.
  const todo = data?.sessions.filter((s) => !data.derived.some((d) => d.sessionId === s.id)).map((s) => s.id).join() ?? '';
  useEffect(() => {
    if (!todo) return;
    (async () => {
      const list = (await all('sessions')).sort((a, b) => (a.date < b.date ? -1 : 1));
      for (const s of list) await analyse(s).catch(() => undefined);
    })();
  }, [todo]);
  const loadExamples = async () => {
    for (const s of demoSessions()) if (!(await get('sessions', s.id))) await put('sessions', s);
    // Oldest first, so the later session can carry the earlier one's dial.
    for (const s of demoSessions()) await analyse((await get('sessions', s.id))!);
  };
  return (
    <>
      <Header title="Sessions" right={<a className="btn small primary" href="#/new">New session</a>} />
      <main>
        {data && !data.sessions.length && (
          <Card tone="quiet">
            <Empty>No sessions on this device yet.</Empty>
            <div className="btns" style={{ justifyContent: 'center' }}>
              <a className="btn primary" href="#/new">Start a session</a>
              <button className="btn" onClick={loadExamples}>Load the two example sessions</button>
            </div>
          </Card>
        )}
        {data?.sessions.map((s) => {
          const rifle = data.rifles.find((r) => r.id === s.rifleId);
          const ammo = data.ammo.find((a) => a.id === s.ammoId);
          const d = data.derived.find((x) => x.sessionId === s.id);
          const dope = d?.groups.filter((g) => g.elevation != null) ?? [];
          const waiting = s.groups.filter((g) => !g.read).length;
          return (
            <Card key={s.id} onClick={() => go('session/' + s.id)}>
              <div className="between">
                <strong>{s.date}</strong>
                <span className="muted small">{s.distanceYd} yd</span>
              </div>
              <div>{rifle?.name ?? 'Rifle not in the library'}</div>
              <div className="muted small">{ammo?.name ?? 'No load set'}</div>
              <div className="row wrap small" style={{ marginTop: 6 }}>
                <span className="pill">{s.groups.length} groups</span>
                {d && <span className="pill">{d.rounds} rounds</span>}
                {waiting > 0 && <span className="pill amber">{waiting} waiting to be read</span>}
                {dope.length > 0 && (
                  <span className="pill green">
                    right dial {up(dope.reduce((t, g) => t + (g.elevation as number), 0) / dope.length)} {d?.unit}
                  </span>
                )}
              </div>
            </Card>
          );
        })}
        {data && data.sessions.length > 0 && !data.sessions.some((s) => s.id.startsWith('example-')) && (
          <button className="btn ghost small" onClick={loadExamples}>
            Load the two example sessions
          </button>
        )}
        <details style={{ marginTop: 24 }}>
          <summary>{DEMO ? 'Try-out' : 'This device'}</summary>
          <p className="small muted">
            {DEMO
              ? 'Nothing is saved in the try-out: closing or reloading the page starts over. Starting over now puts back the library and the two example sessions.'
              : 'Everything is kept on this device until sign-in and sync are added. Starting over deletes the sessions, files and library changes here and loads the library again.'}
          </p>
          <ConfirmButton className="btn small" label="Start over" ask="Delete everything here and load the library again?" onConfirm={resetAll} />
        </details>
      </main>
    </>
  );
}
