import { useEffect, useState } from 'react';
import { checkRifle, loadDiffersFromZero, suppressorDiffersFromZero, zeroAt, type Barrel, type Conditions, type Library, type Part } from '@sharpshooterlog/model';
import { addFiles } from '../lib/capture';
import { clearShared, sharedFiles } from '../lib/native';
import { DEMO } from '../mode';
import { OWNER, all, newId, now, put } from '../store/db';
import type { LocalSession } from '../store/types';
import { Card, Header, NumIn, Select, go, useLive } from '../ui/kit';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function NewSession({ withShared = false }: { withShared?: boolean }) {
  const lib = useLive(async () => {
    const [parts, bases, rifles, ammo, sessions] = await Promise.all([all('parts'), all('bases'), all('rifles'), all('ammo'), all('sessions')]);
    return { parts, bases, rifles: rifles.filter((r) => !r.retired), ammo, sessions };
  });
  const [date, setDate] = useState(today());
  const [rifleId, setRifleId] = useState<string | null>(null);
  const [ammoId, setAmmoId] = useState<string | null>(null);
  const [supp, setSupp] = useState<string | null>(null);
  const [dist, setDist] = useState<number | null>(null);
  const [cond, setCond] = useState<Conditions>({});
  const [locMsg, setLocMsg] = useState('');

  // Start from the rifle's last session: same load, same distance, suppressor as zeroed.
  useEffect(() => {
    if (!lib) return;
    const rid = rifleId ?? lib.rifles[0]?.id ?? null;
    if (!rifleId && rid) setRifleId(rid);
    const rifle = lib.rifles.find((r) => r.id === rid);
    const last = lib.sessions.filter((s) => s.rifleId === rid).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    setSupp(rifle?.zero?.suppressorId ?? null);
    setAmmoId(last?.ammoId ?? rifle?.zero?.ammoId ?? null);
    setDist(last?.distanceYd ?? 100);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lib?.rifles.length, rifleId]);

  if (!lib) return null;
  const library: Library = { parts: lib.parts, bases: lib.bases, rifles: lib.rifles };
  const rifle = lib.rifles.find((r) => r.id === rifleId);
  const problems = rifle ? checkRifle(library, rifle) : [];
  const barrel = rifle ? (lib.parts.find((p) => p.id === rifle.barrelId) as Barrel | undefined) : undefined;
  const suppressors = lib.parts.filter((p): p is Part => p.kind === 'suppressor' && !p.retired);
  const loads = lib.ammo
    .slice()
    .sort((a, b) => +(b.calibre === barrel?.calibre) - +(a.calibre === barrel?.calibre) || a.name.localeCompare(b.name));
  const differs = rifle ? suppressorDiffersFromZero(rifle, supp) : false;
  const zeroSupp = rifle?.zero?.suppressorId ? lib.parts.find((p) => p.id === rifle.zero?.suppressorId)?.name : 'no suppressor';

  const locate = () => {
    if (!navigator.geolocation) return setLocMsg('This device has no location service.');
    setLocMsg('Asking the phone…');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setCond((c) => ({
          ...c,
          lat: +p.coords.latitude.toFixed(5),
          lon: +p.coords.longitude.toFixed(5),
          altitudeFt: p.coords.altitude != null ? Math.round(p.coords.altitude * 3.28084) : null,
          capturedAt: new Date(p.timestamp).toISOString(),
          source: c.source ?? 'phone',
        }));
        setLocMsg('');
      },
      (e) => setLocMsg(`No location: ${e.message}`),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  const start = async () => {
    if (!rifle || !dist) return;
    const s: LocalSession = {
      id: newId('session'),
      ownerId: OWNER,
      createdAt: now(),
      updatedAt: now(),
      date,
      rifleId: rifle.id,
      ammoId,
      suppressorId: supp,
      distanceYd: dist,
      vDownrange: null,
      conditions: cond,
      reads: [],
      xeroFiles: [],
      groups: [],
      blanks: [],
    };
    await put('sessions', s);
    if (withShared && sharedFiles().length) {
      await addFiles(s, sharedFiles());
      clearShared();
    }
    go('session/' + s.id);
  };

  return (
    <>
      <Header title="New session" back="" sub="Works with no signal: everything is kept on the phone." />
      <main>
        <Card>
          <div className="grid2">
            <label className="field">
              <span>Date</span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <NumIn label="Distance, yd" value={dist} onCommit={setDist} />
          </div>
        </Card>
        <Card>
          <Select
            label="Rifle"
            value={rifleId}
            options={lib.rifles.map((r) => ({ value: r.id, label: r.name }))}
            onChange={setRifleId}
          />
          {problems.map((p) => (
            <p key={p.code} className="small warn-text" style={{ margin: '6px 0 0' }}>
              {p.message}
            </p>
          ))}
        </Card>
        <Card>
          <Select
            label="Load"
            value={ammoId}
            options={[{ value: '', label: 'Not set' }, ...loads.map((a) => ({ value: a.id, label: a.name + (a.calibre !== barrel?.calibre && barrel?.calibre ? ` (${a.calibre})` : '') }))]}
            onChange={setAmmoId}
          />
        </Card>
        {rifle && loadDiffersFromZero(zeroAt(rifle, date), ammoId) && (
          <Card tone="warn">
            <p className="small" style={{ margin: 0 }}>
              {rifle.name} is zeroed with {lib.ammo.find((a) => a.id === zeroAt(rifle, date)?.ammoId)?.name}. Its dope won't carry over to this
              load as it is. <a href={`#/change/${rifle.id}/${ammoId}`}>Plan the dial for this load</a>
            </p>
          </Card>
        )}
        <Card tone={differs ? 'warn' : undefined}>
          <Select
            label="Suppressor"
            value={supp}
            options={[{ value: '', label: 'None' }, ...suppressors.map((p) => ({ value: p.id, label: p.name }))]}
            onChange={setSupp}
            hint={rifle?.zero ? `Zeroed at ${rifle.zero.distanceYd} yd with ${zeroSupp}.` : undefined}
          />
          {differs && (
            <p className="small warn-text" style={{ margin: '6px 0 0' }}>
              Not the zero suppressor: point of impact may shift. The session is flagged and its dope kept apart.
            </p>
          )}
        </Card>
        <Card>
          <div className="between">
            <strong>Conditions</strong>
            {DEMO ? (
              <span className="small muted">Phone location comes with the app</span>
            ) : (
              <button className="btn small" onClick={locate}>
                Use phone location
              </button>
            )}
          </div>
          {locMsg && <p className="small muted">{locMsg}</p>}
          {cond.lat != null && (
            <p className="small muted" style={{ margin: '6px 0' }}>
              {cond.lat}, {cond.lon}
              {cond.altitudeFt != null && ` · ${cond.altitudeFt} ft`} · weather for this place and hour is filled in after sync
            </p>
          )}
          <div className="grid3" style={{ marginTop: 8 }}>
            <NumIn label="Temp, °F" value={cond.tempF} onCommit={(v) => setCond({ ...cond, tempF: v, source: 'typed' })} />
            <NumIn label="Wind, mph" value={cond.windMph} onCommit={(v) => setCond({ ...cond, windMph: v, source: 'typed' })} />
            <NumIn label="Incline, °" value={cond.inclinationDeg} onCommit={(v) => setCond({ ...cond, inclinationDeg: v })} />
          </div>
        </Card>
        <button className="btn primary" disabled={!rifle || !dist} onClick={start}>
          Start session
        </button>
      </main>
    </>
  );
}
