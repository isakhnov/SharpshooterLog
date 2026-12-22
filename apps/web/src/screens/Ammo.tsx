import { useState } from 'react';
import { OWNER, all, allDerived, get, newId, now, put } from '../store/db';
import type { Ammo } from '../store/types';
import { Card, Empty, Header, go, useLive } from '../ui/kit';
import { Fields, type FieldSpec } from './Parts';

const HAND = 'Hand loads';
const makerOf = (a: Ammo) => (a.factory ? a.maker || 'Maker not set' : HAND);

const FACTORY: FieldSpec[] = [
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

const HAND_LOAD: FieldSpec[] = [
  ['name', 'Name', 'text'],
  ['calibre', 'Calibre', 'text'],
  ['bullet', 'Bullet (maker and model)', 'text'],
  ['weightGr', 'Bullet weight, gr', 'number'],
  ['g1', 'BC G1', 'number'],
  ['g7', 'BC G7', 'number'],
  ['velocityFps', 'Expected velocity, fps', 'number'],
  ['lot', 'Batch', 'text'],
];

const RECIPE: FieldSpec[] = [
  ['powder', 'Powder', 'text'],
  ['chargeGr', 'Charge, gr', 'number'],
  ['primer', 'Primer', 'text'],
  ['brass', 'Brass', 'text'],
  ['brassFirings', 'Brass fired before, times', 'number'],
  ['coalIn', 'COAL, in', 'number'],
  ['cbtoIn', 'CBTO, in', 'number'],
  ['jumpIn', 'Jump to lands, in', 'number'],
  ['loadedOn', 'Loaded on (date)', 'text'],
];

/** Rounds fired and the measured speed for each load, from the analysed sessions. */
function useUse() {
  return useLive(async () => {
    const [sessions, derived] = await Promise.all([all('sessions'), allDerived()]);
    const m = new Map<string, { rounds: number; v: number; n: number }>();
    for (const d of derived) {
      const s = sessions.find((x) => x.id === d.sessionId);
      for (const g of d.groups) {
        const id = g.ammoId || s?.ammoId;
        if (!id) continue;
        const u = m.get(id) ?? { rounds: 0, v: 0, n: 0 };
        u.rounds += g.shots;
        if (g.vm != null && g.nv) {
          u.v += g.vm * g.nv;
          u.n += g.nv;
        }
        m.set(id, u);
      }
    }
    return m;
  });
}

const line = (a: Ammo) =>
  (a.factory
    ? [a.bullet, a.g7 ? `G7 ${a.g7}` : a.g1 ? `G1 ${a.g1}` : null, a.velocityFps && `${a.velocityFps} fps${a.testBarrelIn ? ` (${a.testBarrelIn}")` : ''}`, a.lot && `lot ${a.lot}`]
    : [a.bullet, a.weightGr && `${a.weightGr} gr`, a.powder && `${a.powder}${a.chargeGr ? ` ${a.chargeGr} gr` : ''}`, a.cbtoIn && `CBTO ${a.cbtoIn}`, a.lot && `batch ${a.lot}`]
  )
    .filter(Boolean)
    .join(' · ');

function Chips({ label, all: options, value, set }: { label: string; all: string[]; value: string; set: (v: string) => void }) {
  return (
    <div>
      <div className="small muted" style={{ marginBottom: 4 }}>
        {label}
      </div>
      <div className="btns">
        {['', ...options].map((o) => (
          <button key={o || 'all'} className={`btn small ${o === value ? 'primary' : ''}`} onClick={() => set(o)}>
            {o || 'All'}
          </button>
        ))}
      </div>
    </div>
  );
}

const keep = (k: string) => [sessionStorage.getItem('ammo.' + k) ?? '', (v: string) => sessionStorage.setItem('ammo.' + k, v)] as const;

export function AmmoList() {
  const ammo = useLive(() => all('ammo'));
  const use = useUse();
  const [cal, setCalState] = useState(keep('cal')[0]);
  const [maker, setMakerState] = useState(keep('maker')[0]);
  const setCal = (v: string) => (keep('cal')[1](v), setCalState(v));
  const setMaker = (v: string) => (keep('maker')[1](v), setMakerState(v));
  if (!ammo) return null;

  const calibres = [...new Set(ammo.map((a) => a.calibre || 'Calibre not set'))].sort();
  const makers = [...new Set(ammo.filter((a) => !cal || (a.calibre || 'Calibre not set') === cal).map(makerOf))].sort((a, b) => (a === HAND ? 1 : b === HAND ? -1 : a.localeCompare(b)));
  const shown = ammo
    .filter((a) => (!cal || (a.calibre || 'Calibre not set') === cal) && (!maker || makerOf(a) === maker))
    .sort((a, b) => (a.calibre ?? '').localeCompare(b.calibre ?? '') || makerOf(a).localeCompare(makerOf(b)) || a.name.localeCompare(b.name));
  const byCal = new Map<string, Ammo[]>();
  for (const a of shown) byCal.set(a.calibre || 'Calibre not set', [...(byCal.get(a.calibre || 'Calibre not set') ?? []), a]);

  const add = async (factory: boolean) => {
    const t = now();
    const a: Ammo = {
      id: newId('ammo'),
      ownerId: OWNER,
      createdAt: t,
      updatedAt: t,
      factory,
      name: factory ? 'New factory load' : 'New hand load',
      calibre: cal && cal !== 'Calibre not set' ? cal : '6.5 Creedmoor',
      ...(factory && maker && maker !== HAND ? { maker } : {}),
    };
    await put('ammo', a);
    if (!factory) setMaker(HAND); // so it shows in the list on the way back
    go('ammo/' + a.id);
  };

  return (
    <>
      <Header title="Ammo" sub="Factory loads and your hand loads, by calibre and maker" />
      <main>
        <Card>
          <Chips label="Calibre" all={calibres} value={cal} set={(v) => (setCal(v), setMaker(''))} />
          <div style={{ height: 8 }} />
          <Chips label="Maker" all={makers} value={maker} set={setMaker} />
        </Card>
        <div className="btns">
          <button className="btn small" onClick={() => add(true)}>
            + Factory load
          </button>
          <button className="btn small primary" onClick={() => add(false)}>
            + Hand load
          </button>
        </div>
        {!shown.length && <Empty>No loads match. Clear a filter, or add one.</Empty>}
        {[...byCal].map(([c, list]) => (
          <section key={c} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h2>{c}</h2>
            {list.map((a) => {
              const u = use?.get(a.id);
              return (
                <Card key={a.id} onClick={() => go('ammo/' + a.id)}>
                  <div className="between">
                    <strong>{a.name}</strong>
                    <span className={`pill ${a.factory ? '' : 'green'}`}>{a.factory ? a.maker || 'factory' : 'hand load'}</span>
                  </div>
                  <div className="small muted">{line(a) || 'Details not filled in'}</div>
                  {u && (
                    <div className="small" style={{ marginTop: 4 }}>
                      {u.rounds} rounds logged{u.n ? ` · ${Math.round(u.v / u.n)} fps measured (${u.n} readings)` : ''}
                    </div>
                  )}
                </Card>
              );
            })}
          </section>
        ))}
      </main>
    </>
  );
}

export function AmmoScreen({ id }: { id: string }) {
  const a = useLive(() => get('ammo', id), [id]);
  if (a === undefined) return null;
  const save = (k: string, v: unknown) => put('ammo', { ...a, [k]: v } as Ammo);
  const clone = async () => {
    const c: Ammo = { ...a, id: newId('ammo'), name: `${a.name} (${a.factory ? 'new lot' : 'new batch'})`, lot: null, ...(a.factory ? {} : { loadedOn: null }), createdAt: now(), updatedAt: now() };
    await put('ammo', c);
    go('ammo/' + c.id);
  };
  return (
    <>
      <Header
        title={a.name}
        back="ammo"
        sub={a.factory ? `Factory load${a.maker ? ` · ${a.maker}` : ''}` : 'Hand load'}
        right={
          <button className="btn small" onClick={clone}>
            Clone
          </button>
        }
      />
      <main>
        <Card>
          <Fields rec={a as unknown as Record<string, unknown>} specs={a.factory ? FACTORY : HAND_LOAD} save={save} />
        </Card>
        {!a.factory && (
          <>
            <h2>Recipe</h2>
            <Card>
              <Fields rec={a as unknown as Record<string, unknown>} specs={RECIPE} save={save} />
              <label className="field" style={{ marginTop: 8, display: 'block' }}>
                <span className="small muted">Notes</span>
                <textarea
                  defaultValue={a.notes ?? ''}
                  rows={3}
                  style={{ width: '100%' }}
                  placeholder="Seating, neck tension, annealing, what you were testing…"
                  onBlur={(e) => e.target.value !== (a.notes ?? '') && save('notes', e.target.value || null)}
                />
              </label>
            </Card>
            <p className="small muted">
              Clone makes the next batch or a step in a ladder: same recipe, change the charge or seating. Each load keeps its own groups, speed and dope.
            </p>
          </>
        )}
        {a.factory && a.url && (
          <a className="btn" href={a.url} target="_blank" rel="noreferrer">
            Maker page
          </a>
        )}
      </main>
    </>
  );
}
