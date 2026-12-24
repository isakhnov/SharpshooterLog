import { checkRifle, type Action, type Barrel, type Library, type Part, type PartKind, type Rifle, type RifleBase } from '@sharpshooterlog/model';
import { roundCounts } from '../lib/rounds';
import { OWNER, all, allDerived, get, newId, now, put } from '../store/db';
import { Card, ConfirmButton, Header, NumIn, Select, TextIn, go, useLive } from '../ui/kit';
import { Photos } from '../ui/Photos';
import { GunSwitch } from './Pistols';
import { Thumb } from '../ui/files';

function useLib() {
  return useLive(async () => {
    const [parts, bases, rifles, sessions, derived, ammo] = await Promise.all([all('parts'), all('bases'), all('rifles'), all('sessions'), allDerived(), all('ammo')]);
    const lib: Library = { parts, bases, rifles };
    return { lib, ammo, ...roundCounts(lib, sessions, derived) };
  });
}

const name = (lib: Library, id: string | null | undefined) => lib.parts.find((p) => p.id === id)?.name ?? '–';

export function BarrelLife({ barrel, rounds }: { barrel: Barrel; rounds: number }) {
  if (!barrel.ratedLife)
    return (
      <div className="small muted">
        {rounds} rounds on the barrel · <a href={'#/part/' + barrel.id}>set a barrel life</a>
      </div>
    );
  const pct = Math.min(100, (100 * rounds) / barrel.ratedLife);
  return (
    <div className="small">
      <div className="between">
        <span>
          Barrel {rounds} of {barrel.ratedLife} rounds
        </span>
        <span className={pct > 85 ? 'accent' : 'muted'}>{Math.round(pct)}%</span>
      </div>
      <div className="bar">
        <span style={{ left: 0, width: `${pct}%`, background: pct > 85 ? 'var(--brick)' : 'var(--night)' }} />
      </div>
    </div>
  );
}

export function Rifles() {
  const d = useLib();
  if (!d) return null;
  const { lib } = d;
  const newRifle = async () => {
    const b = lib.bases[0];
    const r: Rifle = {
      id: newId('rifle'),
      ownerId: OWNER,
      createdAt: now(),
      updatedAt: now(),
      name: 'New rifle',
      baseId: b?.id ?? '',
      barrelId: lib.parts.find((p) => p.kind === 'barrel')?.id ?? '',
      scopeId: lib.parts.find((p) => p.kind === 'scope')?.id ?? '',
      zero: null,
    };
    await put('rifles', r);
    go('rifle/' + r.id);
  };
  const newBase = async () => {
    const pick = (k: PartKind) => lib.parts.find((p) => p.kind === k)?.id ?? '';
    const b: RifleBase = { id: newId('base'), ownerId: OWNER, createdAt: now(), updatedAt: now(), name: 'New rifle base', chassisId: pick('chassis'), actionId: pick('action'), triggerId: pick('trigger') };
    await put('bases', b);
    go('base/' + b.id);
  };
  return (
    <>
      <Header title="Rifles" sub="Assembled and zeroed: a base, a barrel, a scope" right={<button className="btn small" onClick={newRifle}>New rifle</button>} />
      <main>
        <GunSwitch on="rifles" />
        {lib.rifles
          .filter((r) => !r.retired)
          .map((r) => {
            const probs = checkRifle(lib, r);
            const barrel = lib.parts.find((p) => p.id === r.barrelId) as Barrel | undefined;
            const base = lib.bases.find((b) => b.id === r.baseId);
            return (
              <Card key={r.id} onClick={() => go('rifle/' + r.id)}>
                {r.photos?.[0] && (
                  <div style={{ float: 'right', marginLeft: 10 }}>
                    <Thumb id={r.photos[0]} />
                  </div>
                )}
                <div className="between">
                  <span className="label">{r.name}</span>
                  <span className="muted small">{d.rifle.get(r.id) ?? 0} rounds</span>
                </div>
                <div className="small muted">
                  {base?.name ?? 'no base'} · {name(lib, r.barrelId)} · {name(lib, r.scopeId)}
                </div>
                <div className="small">
                  {r.zero
                    ? `Zero ${r.zero.distanceYd} yd · ${d.ammo.find((a) => a.id === r.zero!.ammoId)?.name ?? 'load not set'} · ${r.zero.suppressorId ? name(lib, r.zero.suppressorId) : 'no suppressor'}`
                    : 'No zero recorded'}
                </div>
                {barrel && <BarrelLife barrel={barrel} rounds={d.part.get(barrel.id) ?? 0} />}
                {probs.map((p) => (
                  <div key={p.code} className="small warn-text">
                    {p.message}
                  </div>
                ))}
              </Card>
            );
          })}
        <div className="between">
          <h2>Rifle bases</h2>
          <button className="btn ghost small" onClick={newBase}>
            New base
          </button>
        </div>
        {lib.bases.map((b) => {
          const action = lib.parts.find((p) => p.id === b.actionId) as Action | undefined;
          return (
            <Card key={b.id} onClick={() => go('base/' + b.id)}>
              <div className="between">
                <strong>{b.name}</strong>
                {b.serial && <span className="small muted">SN {b.serial}</span>}
                <span className="pill">{action?.barrelMount === 'qc' ? 'QC barrels' : 'fixed barrel'}</span>
              </div>
              <div className="small muted">
                {name(lib, b.chassisId)} · {name(lib, b.actionId)} · {name(lib, b.triggerId)}
              </div>
            </Card>
          );
        })}
      </main>
    </>
  );
}

const opts = (lib: Library, kind: PartKind, blank?: string) => [
  ...(blank != null ? [{ value: '', label: blank }] : []),
  ...lib.parts.filter((p: Part) => p.kind === kind && !p.retired).map((p) => ({ value: p.id, label: p.name })),
];

/** Change a base from fresh, so two quick edits don't undo each other. */
async function saveBase(b: RifleBase, change: Partial<RifleBase>) {
  const cur = await get('bases', b.id);
  await put('bases', { ...(cur ?? b), ...change });
}

export function RifleScreen({ id }: { id: string }) {
  const d = useLib();
  const r = d?.lib.rifles.find((x) => x.id === id);
  if (d && !r) return <Header title="Rifle not found" back="rifles" />;
  if (!d || !r) return null;
  const { lib } = d;
  const save = (change: Partial<Rifle>) => put('rifles', { ...r, ...change });
  const used = d.rifle.get(r.id) ?? 0;
  const probs = checkRifle(lib, r);
  const barrel = lib.parts.find((p) => p.id === r.barrelId) as Barrel | undefined;
  const started = used > (r.roundsBefore ?? 0);
  const base = lib.bases.find((b) => b.id === r.baseId);
  return (
    <>
      <Header title={r.name} back="rifles" sub={`${used} rounds on this assembly`} />
      <main>
        {probs.length > 0 && (
          <Card tone="warn">
            {probs.map((p) => (
              <div key={p.code} className="small">
                {p.message}
              </div>
            ))}
          </Card>
        )}
        <Card>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <TextIn label="Name" value={r.name} onCommit={(v) => save({ name: v })} />
            <Select
              label="Rifle base"
              value={r.baseId}
              options={lib.bases.map((b) => ({ value: b.id, label: b.name }))}
              onChange={(v) => v && save({ baseId: v })}
            />
            <Select
              label="Barrel"
              value={r.barrelId}
              options={opts(lib, 'barrel')}
              onChange={(v) => v && save({ barrelId: v })}
              hint={started ? 'Sessions are logged on this rifle: a new barrel or scope should be a new rifle, so its dope stays apart.' : undefined}
            />
            <Select label="Scope" value={r.scopeId} options={opts(lib, 'scope')} onChange={(v) => v && save({ scopeId: v })} />
            <div className="grid2">
              <NumIn label="Sight height, in" value={r.sightHeightIn} placeholder="2 1/4" hint="bore centre to scope centre" onCommit={(v) => save({ sightHeightIn: v })} />
              <NumIn label="Rounds before it was logged here" value={r.roundsBefore} onCommit={(v) => save({ roundsBefore: v })} />
            </div>
          </div>
          {barrel && (
            <div style={{ marginTop: 10 }}>
              <BarrelLife barrel={barrel} rounds={d.part.get(barrel.id) ?? 0} />
            </div>
          )}
        </Card>
        <Card>
          <h3>Photos and papers</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Photos ids={r.photos ?? []} onChange={(ids) => save({ photos: ids })} label="Photos of this rifle" />
            {base && (
              <>
                <div className="grid2">
                  <TextIn label="Serial number" value={base.serial ?? ''} placeholder="on the action" onCommit={(v) => saveBase(base, { serial: v || null })} />
                  <label className="field">
                    <span>Date of issue</span>
                    <input type="date" value={base.issuedOn ?? ''} onChange={(e) => saveBase(base, { issuedOn: e.target.value || null })} />
                  </label>
                </div>
                <small className="muted">
                  Kept on the rifle base, {base.name}: the action is the serialised firearm, so every rifle built on it shares them.
                </small>
              </>
            )}
          </div>
        </Card>
        <Card>
          <h3>Zero</h3>
          <p className="small muted" style={{ marginTop: 0 }}>
            A zero is set with a load and a suppressor. Dope belongs to the zero it was shot on: a new zero starts a new set.
          </p>
          {r.zero ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Select
                label="Load zeroed with"
                value={r.zero.ammoId ?? ''}
                options={[{ value: '', label: 'Not set' }, ...d.ammo.map((a) => ({ value: a.id, label: a.name }))]}
                onChange={(v) => save({ zero: { ...r.zero!, ammoId: v } })}
              />
              <div className="grid2">
                <NumIn label="Distance, yd" value={r.zero.distanceYd} onCommit={(v) => v && save({ zero: { ...r.zero!, distanceYd: v } })} />
                <label className="field">
                  <span>Date</span>
                  <input type="date" value={r.zero.date ?? ''} onChange={(e) => save({ zero: { ...r.zero!, date: e.target.value || null } })} />
                </label>
              </div>
              <Select
                label="Suppressor on at zero"
                value={r.zero.suppressorId}
                options={opts(lib, 'suppressor', 'None')}
                onChange={(v) => save({ zero: { ...r.zero!, suppressorId: v } })}
              />
              <small className="muted">Edit these to correct the zero. To re-zero, record a new one: the old one and its dope are kept.</small>
              <div>
                <ConfirmButton
                  className="btn small"
                  label="Record a new zero"
                  ask="Start a new zero today? Dope from now on is kept with it."
                  onConfirm={() =>
                    save({
                      pastZeros: [...(r.pastZeros ?? []), r.zero!],
                      zero: { ...r.zero!, date: new Date().toISOString().slice(0, 10) },
                    })
                  }
                />
              </div>
              {(r.pastZeros ?? []).length > 0 && (
                <div className="small muted">
                  Earlier zeros:{' '}
                  {[...(r.pastZeros ?? [])]
                    .reverse()
                    .map((z) => `${z.date ?? 'before logging'} · ${z.distanceYd} yd · ${d.ammo.find((a) => a.id === z.ammoId)?.name ?? 'load not set'}`)
                    .join('; ')}
                </div>
              )}
            </div>
          ) : (
            <button className="btn small" onClick={() => save({ zero: { distanceYd: 100, suppressorId: null, ammoId: null, date: new Date().toISOString().slice(0, 10) } })}>
              Record a zero
            </button>
          )}
        </Card>
        <div className="btns">
          <a className="btn" href={'#/dope/' + r.id}>
            Dope
          </a>
          <button
            className="btn"
            onClick={async () => {
              const c: Rifle = { ...r, id: newId('rifle'), name: r.name + ' (new barrel or scope)', zero: null, roundsBefore: null, createdAt: now() };
              await put('rifles', c);
              go('rifle/' + c.id);
            }}
          >
            Clone as a new rifle
          </button>
          <ConfirmButton label="Retire" ask="Retire this rifle? Its sessions and dope are kept." onConfirm={() => save({ retired: true }).then(() => go('rifles'))} />
        </div>
      </main>
    </>
  );
}

export function BaseScreen({ id }: { id: string }) {
  const d = useLib();
  const b = d?.lib.bases.find((x) => x.id === id);
  if (d && !b) return <Header title="Base not found" back="rifles" />;
  if (!d || !b) return null;
  const { lib } = d;
  const inUse = lib.rifles.some((r) => r.baseId === b.id);
  const save = async (change: Partial<RifleBase>) => {
    const cur = await get('bases', b.id);
    if (cur) await put('bases', { ...cur, ...change });
  };
  const action = lib.parts.find((p) => p.id === b.actionId) as Action | undefined;
  return (
    <>
      <Header title={b.name} back="rifles" sub={action?.barrelMount === 'qc' ? 'Takes quick-change barrels' : 'Fixed barrel'} />
      <main>
        <Card>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <TextIn label="Name" value={b.name} onCommit={(v) => save({ name: v })} />
            {(['chassis', 'action', 'trigger'] as const).map((k) => (
              <div key={k}>
                {inUse ? (
                  <div className="field">
                    <span>{k[0].toUpperCase() + k.slice(1)}</span>
                    <a href={'#/part/' + b[`${k}Id`]}>{name(lib, b[`${k}Id`])}</a>
                  </div>
                ) : (
                  <Select label={k[0].toUpperCase() + k.slice(1)} value={b[`${k}Id`]} options={opts(lib, k)} onChange={(v) => v && save({ [`${k}Id`]: v })} />
                )}
              </div>
            ))}
            {inUse && <p className="small muted">Chassis, action and trigger are fixed for life once a rifle uses this base.</p>}
            <div className="grid2">
              <TextIn label="Serial number" value={b.serial ?? ''} placeholder="on the action" onCommit={(v) => save({ serial: v || null })} />
              <label className="field">
                <span>Date of issue</span>
                <input type="date" value={b.issuedOn ?? ''} onChange={(e) => save({ issuedOn: e.target.value || null })} />
              </label>
            </div>
            <TextIn label="Notes" multiline value={b.notes} onCommit={(v) => save({ notes: v })} />
          </div>
        </Card>
      </main>
    </>
  );
}
