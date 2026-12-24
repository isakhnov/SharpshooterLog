import { useEffect, useState } from 'react';
import { combineDope } from '@sharpshooterlog/engine';
import { suppressorDiffersFromZero, zeroAt, zeroKey, type Rifle, type Scope, type Zero } from '@sharpshooterlog/model';
import { analyse } from '../lib/analysis';
import { fromMoa } from '../lib/dope';
import { all, allDerived, remove } from '../store/db';
import type { Ammo } from '../store/types';
import { Card, ConfirmButton, Empty, Header, Select, f2, go, up, useLive } from '../ui/kit';

const zeroLabel = (z: Zero | null, ammo: Ammo[]) =>
  z
    ? `Zero ${z.distanceYd} yd · ${ammo.find((a) => a.id === z.ammoId)?.name ?? 'load not set'} · ${z.date ? `since ${z.date}` : 'from before logging'}`
    : 'No zero recorded';

const allZeros = (r: Rifle): (Zero | null)[] => {
  const z = [...(r.zero ? [r.zero] : []), ...[...(r.pastZeros ?? [])].reverse()];
  return z.length ? z : [null];
};

/**
 * Recorded elevation dope per rifle, kept apart by zero and by load: each group trued (dialled − its
 * vertical centre), and the mean of them with its standard error. Groups shot with a different
 * suppressor from the zero are listed but kept out of the mean.
 */
export function Dope({ rifleId }: { rifleId?: string }) {
  const d = useLive(async () => {
    const [rifles, sessions, derived, parts, ammo, cards] = await Promise.all([all('rifles'), all('sessions'), allDerived(), all('parts'), all('ammo'), all('cards')]);
    return { rifles: rifles.filter((r) => !r.retired), sessions, derived, parts, ammo, cards };
  });
  const [updating, setUpdating] = useState(false);
  const rid = rifleId ?? d?.rifles.find((r) => d.sessions.some((s) => s.rifleId === r.id))?.id ?? d?.rifles[0]?.id;
  const rifle = d?.rifles.find((r) => r.id === rid);
  const mine = d?.sessions.filter((s) => s.rifleId === rid).sort((a, b) => (a.date < b.date ? -1 : 1)) ?? [];

  // Bring every session of this rifle up to date, oldest first so dials carry in order.
  useEffect(() => {
    if (!mine.length) return;
    let live = true;
    setUpdating(true);
    (async () => {
      for (const s of mine) if (live) await analyse(s).catch(() => undefined);
      if (live) setUpdating(false);
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rid, mine.map((s) => s.updatedAt).join(), rifle?.updatedAt]);

  if (!d) return null;
  const scope = d.parts.find((p) => p.id === rifle?.scopeId) as Scope | undefined;
  const nameOf = (id: string | null) => d.ammo.find((a) => a.id === id)?.name ?? 'Load not set';
  const rows = mine.flatMap((s) => {
    const dv = d.derived.find((x) => x.sessionId === s.id);
    const off = rifle ? suppressorDiffersFromZero(rifle, s.suppressorId) : false;
    const zk = rifle ? zeroKey(zeroAt(rifle, s.date)) : '';
    return (dv?.groups ?? []).filter((g) => g.elevation != null).map((g) => ({ s, g, off, unit: dv?.unit, zk }));
  });
  const myCards = d.cards.filter((c) => c.rifleId === rid);

  return (
    <>
      <Header title="Dope" sub={`Elevation only, per zero and load${updating ? ' · updating…' : ''}`} />
      <main>
        <Card>
          <Select
            label="Rifle"
            value={rid}
            options={d.rifles.map((r) => ({ value: r.id, label: r.name }))}
            onChange={(v) => v && go('dope/' + v)}
            hint={scope ? `${scope.name} · ${scope.unit ?? 'unit not set'}${scope.click ? ` · ${scope.click} per click` : ''}` : undefined}
          />
          {rifle && (
            <div className="btns" style={{ marginTop: 10 }}>
              <a className="btn small primary" href={'#/ref/' + rifle.id}>
                Reference table, 100–1800 yd
              </a>
              <a className="btn small" href={'#/change/' + rifle.id}>
                Changing load? Plan the dial
              </a>
            </div>
          )}
        </Card>
        {scope && !scope.unit && (
          <Card tone="warn">
            <span className="small">
              The scope has no MOA or mil set, so no dope is recorded. <a href={'#/part/' + scope.id}>Set it</a>
            </span>
          </Card>
        )}
        {rifle &&
          allZeros(rifle).map((z, zi) => {
            const zk = zeroKey(z);
            const atZero = rows.filter((r) => r.zk === zk);
            const loads = [...new Set(atZero.map((r) => r.g.ammoId))];
            return (
              <section key={zk} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <h2>{zi === 0 ? 'Current zero' : 'Earlier zero'}</h2>
                <p className="small muted" style={{ margin: '0 4px' }}>
                  {zeroLabel(z, d.ammo)}
                </p>
                {!loads.length && (
                  <Card tone="quiet">
                    <Empty>No recorded dope on this zero yet.</Empty>
                  </Card>
                )}
                {loads.map((ld) => {
                  const forLoad = atZero.filter((r) => r.g.ammoId === ld);
                  const dists = [...new Set(forLoad.map((r) => r.s.distanceYd))].sort((a, b) => a - b);
                  const u = forLoad[0]?.unit ?? '';
                  return (
                    <Card key={ld ?? 'none'}>
                      <div className="between">
                        <strong>{nameOf(ld)}</strong>
                        {z?.ammoId && ld !== z.ammoId && <span className="pill amber">not the zero load</span>}
                      </div>
                      {dists.map((dist) => {
                        const at = forLoad.filter((r) => r.s.distanceYd === dist);
                        const used = at.filter((r) => !r.off);
                        const m = combineDope(used.map((r) => r.g.elevation as number));
                        return (
                          <div key={dist} style={{ marginTop: 8 }}>
                            <div className="between">
                              <span className="label">{dist} yd</span>
                              <span>
                                {m ? (
                                  <>
                                    <span className="big accent">{up(m.mean)}</span>
                                    {m.se != null && <span className="muted"> ± {f2(m.se)}</span>} {u}
                                  </>
                                ) : (
                                  <span className="muted">no zero-suppressor groups</span>
                                )}
                              </span>
                            </div>
                            <table>
                              <tbody>
                                {at.map((r) => (
                                  <tr key={r.s.id + r.g.id} className="tap" onClick={() => go(`session/${r.s.id}/group/${r.g.id}`)}>
                                    <td>
                                      {r.s.date} <strong>{r.g.label || '–'}</strong>
                                      {r.off && <span className="pill amber" style={{ marginLeft: 6 }}>other suppressor</span>}
                                    </td>
                                    <td className="r">
                                      {up(r.g.elevation)}
                                      {r.g.se != null && <span className="muted"> ± {f2(r.g.se)}</span>}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        );
                      })}
                    </Card>
                  );
                })}
              </section>
            );
          })}
        {myCards.length > 0 && (
          <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h2>Stored cards</h2>
            {myCards.map((c) => (
              <Card key={c.id}>
                <div className="between">
                  <strong>{nameOf(c.ammoId)}</strong>
                  <ConfirmButton label="Delete" ask="Delete this card?" onConfirm={() => remove('cards', c.id)} />
                </div>
                <p className="small muted" style={{ margin: '2px 0 6px' }}>
                  {c.source} · {c.inputs.mvFps} fps ({c.inputs.mvSource}) · {c.inputs.model} {c.inputs.bc} · sight height {c.inputs.sightHeightIn}" · zero {c.inputs.zeroYd} yd
                </p>
                <div className="small">
                  {c.rows
                    .filter((r) => r.yd > c.inputs.zeroYd)
                    .map((r) => `${r.yd}: ${f2(fromMoa(r.moa, scope?.unit ?? 'MOA'))}`)
                    .join(' · ')}
                </div>
              </Card>
            ))}
          </section>
        )}
        <Card tone="quiet">
          <p className="small muted" style={{ margin: 0 }}>
            Wind is never part of dope: it is a hold, recorded per group. Cards are worked out once per load for this rifle and reused
            by the change-load guide.
          </p>
        </Card>
      </main>
    </>
  );
}
