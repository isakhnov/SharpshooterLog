import { PART_KINDS, clonePart, type Part, type PartKind, type ProductLink } from '@sharpshooterlog/model';
import { roundCounts } from '../lib/rounds';
import { OWNER, all, allDerived, get, newId, now, put } from '../store/db';
import type { Ammo } from '../store/types';
import { Card, ConfirmButton, Header, NumIn, Select, TextIn, go, useLive } from '../ui/kit';

type FieldSpec = [key: string, label: string, type: 'text' | 'number' | { options: string[] }];

const COMMON: FieldSpec[] = [
  ['name', 'Name in lists', 'text'],
  ['maker', 'Maker', 'text'],
  ['model', 'Model', 'text'],
  ['partNumber', 'Part number', 'text'],
];

const SPECS: Record<PartKind, FieldSpec[]> = {
  chassis: [
    ['footprint', 'Footprint', 'text'],
    ['material', 'Material', 'text'],
    ['colour', 'Colour', 'text'],
  ],
  action: [
    ['barrelMount', 'Barrel', { options: ['fixed', 'qc'] }],
    ['footprint', 'Footprint', 'text'],
    ['lugs', 'Lugs', 'number'],
    ['boltThrowDeg', 'Bolt throw, °', 'number'],
  ],
  trigger: [
    ['stages', 'Stages', 'number'],
    ['pullWeight', 'Pull weight', 'text'],
  ],
  barrel: [
    ['calibre', 'Calibre', 'text'],
    ['lengthIn', 'Length, in', 'number'],
    ['twistIn', 'Twist, 1 in …', 'number'],
    ['contour', 'Contour', 'text'],
    ['rifling', 'Rifling', 'text'],
    ['chamber', 'Chamber', 'text'],
    ['muzzleThread', 'Muzzle thread', 'text'],
    ['fits', 'Fits', 'text'],
    ['ratedLife', 'Rated life, rounds', 'number'],
    ['roundsBefore', 'Rounds before logging', 'number'],
    ['muzzleDevice', 'Muzzle device', 'text'],
  ],
  scope: [
    ['unit', 'Unit', { options: ['MOA', 'mil'] }],
    ['click', 'Click value', 'number'],
    ['magnification', 'Magnification', 'text'],
    ['tubeMm', 'Tube, mm', 'number'],
    ['mount', 'Mount', 'text'],
    ['sightHeightIn', 'Sight height, in', 'number'],
  ],
  suppressor: [
    ['thread', 'Thread', 'text'],
    ['lengthIn', 'Length, in', 'number'],
    ['weightOz', 'Weight, oz', 'number'],
    ['mount', 'Mount', { options: ['direct thread', 'qd'] }],
  ],
};

const AMMO: FieldSpec[] = [
  ['name', 'Name', 'text'],
  ['maker', 'Maker', 'text'],
  ['itemNumber', 'Item number', 'text'],
  ['calibre', 'Calibre', 'text'],
  ['bullet', 'Bullet', 'text'],
  ['weightGr', 'Weight, gr', 'number'],
  ['g1', 'BC G1', 'number'],
  ['g7', 'BC G7', 'number'],
  ['velocityFps', 'Published velocity, fps', 'number'],
  ['testBarrelIn', 'Test barrel, in', 'number'],
  ['lot', 'Lot', 'text'],
  ['url', 'Maker page', 'text'],
];

const PLURAL: Record<PartKind, string> = { chassis: 'Chassis', action: 'Actions', trigger: 'Triggers', barrel: 'Barrels', scope: 'Scopes', suppressor: 'Suppressors' };

function Fields({ rec, specs, save }: { rec: Record<string, unknown>; specs: FieldSpec[]; save: (k: string, v: unknown) => void }) {
  return (
    <div className="grid2">
      {specs.map(([k, label, type]) =>
        type === 'number' ? (
          <NumIn key={k} label={label} value={rec[k] as number | null} onCommit={(v) => save(k, v)} />
        ) : type === 'text' ? (
          <TextIn key={k} label={label} value={rec[k] as string} onCommit={(v) => save(k, v || null)} />
        ) : (
          <Select key={k} label={label} value={rec[k] as string} options={[{ value: '', label: 'Not set' }, ...type.options.map((o) => ({ value: o, label: o }))]} onChange={(v) => save(k, v)} />
        ),
      )}
    </div>
  );
}

const summary = (p: Part): string => {
  switch (p.kind) {
    case 'barrel':
      return [p.calibre, p.lengthIn && `${p.lengthIn}"`, p.twistIn && `1:${p.twistIn}`, p.fits].filter(Boolean).join(' · ');
    case 'scope':
      return [p.magnification, p.unit ?? 'unit not set', p.click && `${p.click} click`].filter(Boolean).join(' · ');
    case 'action':
      return [p.barrelMount === 'qc' ? 'QC barrels' : 'fixed barrel', p.footprint].filter(Boolean).join(' · ');
    default:
      return [p.maker, p.model].filter(Boolean).join(' ');
  }
};

export function Parts({ kind }: { kind?: string }) {
  const d = useLive(async () => {
    const [parts, bases, rifles, sessions, derived, ammo] = await Promise.all([all('parts'), all('bases'), all('rifles'), all('sessions'), allDerived(), all('ammo')]);
    return { parts, ammo, rounds: roundCounts({ parts, bases, rifles }, sessions, derived).part };
  });
  if (!d) return null;
  const k = (kind ?? 'all') as PartKind | 'all' | 'loads';
  const kinds = k === 'all' ? PART_KINDS : k === 'loads' ? [] : [k];
  const blank = async (pk: PartKind) => {
    const t = now();
    const p = { id: newId(pk), ownerId: OWNER, createdAt: t, updatedAt: t, kind: pk, maker: '', model: '', name: `New ${pk}`, links: [], version: 1, ...(pk === 'action' ? { barrelMount: 'fixed' } : {}), ...(pk === 'barrel' ? { calibre: '' } : {}) } as Part;
    await put('parts', p);
    go('part/' + p.id);
  };
  return (
    <>
      <Header title="Parts" sub="The library rifles are built from: edit, clone, maker page" />
      <main>
        <div className="btns">
          {(['all', ...PART_KINDS, 'loads'] as const).map((x) => (
            <a key={x} className={`btn small ${x === k ? 'primary' : ''}`} href={'#/parts/' + x}>
              {x === 'all' ? 'All' : x === 'loads' ? 'Loads' : PLURAL[x]}
            </a>
          ))}
        </div>
        {kinds.map((pk) => (
          <section key={pk} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="between">
              <h2>{PLURAL[pk]}</h2>
              <button className="btn ghost small" onClick={() => blank(pk)}>
                Add
              </button>
            </div>
            {d.parts
              .filter((p) => p.kind === pk && !p.retired)
              .map((p) => (
                <Card key={p.id} onClick={() => go('part/' + p.id)}>
                  <div className="between">
                    <strong>{p.name}</strong>
                    {(d.rounds.get(p.id) ?? 0) > 0 && <span className="small muted">{d.rounds.get(p.id)} rounds</span>}
                  </div>
                  <div className="small muted">{summary(p)}</div>
                  {p.kind === 'barrel' && !p.ratedLife && <div className="small warn-text">set a barrel life</div>}
                  {p.kind === 'scope' && !p.unit && <div className="small warn-text">set MOA or mil</div>}
                </Card>
              ))}
          </section>
        ))}
        {(k === 'all' || k === 'loads') && (
          <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="between">
              <h2>Loads</h2>
              <button
                className="btn ghost small"
                onClick={async () => {
                  const a: Ammo = { id: newId('ammo'), ownerId: OWNER, createdAt: now(), updatedAt: now(), name: 'New load', calibre: '6.5 Creedmoor', factory: false };
                  await put('ammo', a);
                  go('ammo/' + a.id);
                }}
              >
                Add
              </button>
            </div>
            {d.ammo.map((a) => (
              <Card key={a.id} onClick={() => go('ammo/' + a.id)}>
                <strong>{a.name}</strong>
                <div className="small muted">
                  {[a.calibre, a.g7 ? `G7 ${a.g7}` : a.g1 ? `G1 ${a.g1}` : null, a.velocityFps && `${a.velocityFps} fps${a.testBarrelIn ? ` (${a.testBarrelIn}")` : ''}`, a.lot && `lot ${a.lot}`]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </Card>
            ))}
          </section>
        )}
      </main>
    </>
  );
}

function Links({ links, save }: { links: ProductLink[]; save: (l: ProductLink[]) => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {links.map((l, i) => (
        <div key={i} className="row">
          <a className="grow small" href={l.url} target="_blank" rel="noreferrer" style={{ overflowWrap: 'anywhere' }}>
            {l.url}
          </a>
          <span className={`pill ${l.source === 'maker' ? 'green' : 'amber'}`}>{l.source}</span>
          <button className="btn ghost small" onClick={() => save(links.filter((_, j) => j !== i))}>
            Remove
          </button>
        </div>
      ))}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const url = String(f.get('url') || '').trim();
          if (!/^https?:\/\//.test(url)) return;
          save([...links, { url, source: f.get('source') === 'maker' ? 'maker' : 'retailer' }]);
          e.currentTarget.reset();
        }}
      >
        <input name="url" placeholder="https://maker.com/product" className="grow" />
        <select name="source" style={{ width: 110 }} defaultValue="maker">
          <option value="maker">maker</option>
          <option value="retailer">retailer</option>
        </select>
        <button className="btn small">Add</button>
      </form>
    </div>
  );
}

export function PartScreen({ id }: { id: string }) {
  const d = useLive(async () => {
    const [p, parts, bases, rifles, sessions, derived] = await Promise.all([get('parts', id), all('parts'), all('bases'), all('rifles'), all('sessions'), allDerived()]);
    return { p, from: p?.clonedFrom ? parts.find((x) => x.id === p.clonedFrom) : undefined, rounds: roundCounts({ parts, bases, rifles }, sessions, derived).part.get(id) ?? 0, rifles: rifles.filter((r) => r.barrelId === id || r.scopeId === id || r.zero?.suppressorId === id || bases.some((b) => b.id === r.baseId && [b.chassisId, b.actionId, b.triggerId].includes(id))) };
  }, [id]);
  if (d && !d.p) return <Header title="Part not found" back="parts" />;
  if (!d?.p) return null;
  const p = d.p;
  const save = (k: string, v: unknown) => put('parts', { ...p, [k]: v, version: p.version + 1 } as Part);
  const clone = async () => {
    const c = clonePart(p, newId(p.kind), now(), { name: `${p.name} (copy)` } as Partial<Part>);
    await put('parts', c);
    go('part/' + c.id);
  };
  return (
    <>
      <Header title={p.name} back={'parts/' + p.kind} sub={`${p.kind} · version ${p.version}${d.rounds ? ` · ${d.rounds} rounds` : ''}`} right={<button className="btn small" onClick={clone}>Clone</button>} />
      <main>
        {d.from && (
          <p className="small muted" style={{ margin: '0 4px' }}>
            Cloned from <a href={'#/part/' + d.from.id}>{d.from.name}</a>: specs copied; rounds, zero and dope start fresh.
          </p>
        )}
        <Card>
          <Fields rec={p as unknown as Record<string, unknown>} specs={[...COMMON, ...SPECS[p.kind]]} save={save} />
        </Card>
        <Card>
          <h3>Product pages</h3>
          <Links links={p.links} save={(l) => save('links', l)} />
        </Card>
        <Card>
          <TextIn label="Notes" multiline value={p.notes} onCommit={(v) => save('notes', v)} />
        </Card>
        {d.rifles.length > 0 && (
          <Card>
            <h3>In use on</h3>
            {d.rifles.map((r) => (
              <div key={r.id}>
                <a href={'#/rifle/' + r.id}>{r.name}</a>
              </div>
            ))}
          </Card>
        )}
        <div>
          <ConfirmButton label="Retire" ask="Retire this part? It stays on rifles and sessions that used it." onConfirm={() => save('retired', true).then(() => go('parts/' + p.kind))} />
        </div>
      </main>
    </>
  );
}

export function AmmoScreen({ id }: { id: string }) {
  const a = useLive(() => get('ammo', id), [id]);
  if (a === undefined) return null;
  const save = (k: string, v: unknown) => put('ammo', { ...a, [k]: v } as Ammo);
  const clone = async () => {
    const c: Ammo = { ...a, id: newId('ammo'), name: `${a.name} (new lot)`, lot: null, createdAt: now(), updatedAt: now() };
    await put('ammo', c);
    go('ammo/' + c.id);
  };
  return (
    <>
      <Header title={a.name} back="parts/loads" sub={a.factory ? 'Factory load, maker figures' : 'Hand load'} right={<button className="btn small" onClick={clone}>Clone</button>} />
      <main>
        <Card>
          <Fields rec={a as unknown as Record<string, unknown>} specs={AMMO} save={save} />
        </Card>
        {a.url && (
          <a className="btn" href={a.url} target="_blank" rel="noreferrer">
            Maker page
          </a>
        )}
      </main>
    </>
  );
}
