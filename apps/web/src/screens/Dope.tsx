import { useEffect, useState } from 'react';
import { combineDope } from '@sharpshooterlog/engine';
import { suppressorDiffersFromZero, type Scope } from '@sharpshooterlog/model';
import { analyse } from '../lib/analysis';
import { all, allDerived } from '../store/db';
import { Card, Empty, Header, Select, f2, go, up, useLive } from '../ui/kit';

/**
 * Recorded elevation dope per rifle and distance: each group trued (dialled − its vertical centre),
 * and the mean of them with its standard error. Groups shot with a different suppressor from the
 * zero are listed but kept out of the mean.
 */
export function Dope({ rifleId }: { rifleId?: string }) {
  const d = useLive(async () => {
    const [rifles, sessions, derived, parts] = await Promise.all([all('rifles'), all('sessions'), allDerived(), all('parts')]);
    return { rifles: rifles.filter((r) => !r.retired), sessions, derived, parts };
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
  }, [rid, mine.map((s) => s.updatedAt).join()]);

  if (!d) return null;
  const scope = d.parts.find((p) => p.id === rifle?.scopeId) as Scope | undefined;
  const rows = mine.flatMap((s) => {
    const dv = d.derived.find((x) => x.sessionId === s.id);
    const off = rifle ? suppressorDiffersFromZero(rifle, s.suppressorId) : false;
    return (dv?.groups ?? [])
      .filter((g) => g.elevation != null)
      .map((g) => ({ s, g, off, unit: dv?.unit, dist: s.distanceYd }));
  });
  const dists = [...new Set(rows.map((r) => r.dist))].sort((a, b) => a - b);

  return (
    <>
      <Header title="Dope" sub={`Elevation only, trued from each group${updating ? ' · updating…' : ''}`} />
      <main>
        <Card>
          <Select
            label="Rifle"
            value={rid}
            options={d.rifles.map((r) => ({ value: r.id, label: r.name }))}
            onChange={(v) => v && go('dope/' + v)}
            hint={scope ? `${scope.name} · ${scope.unit ?? 'unit not set'}${scope.click ? ` · ${scope.click} per click` : ''}` : undefined}
          />
        </Card>
        {scope && !scope.unit && (
          <Card tone="warn">
            <span className="small">
              The scope has no MOA or mil set, so no dope is recorded. <a href={'#/part/' + scope.id}>Set it</a>
            </span>
          </Card>
        )}
        {!dists.length && (
          <Card tone="quiet">
            <Empty>
              No recorded dope for this rifle yet. Each group with an elevation dialled (typed, written on the screenshot, or carried)
              adds a trued value here.
            </Empty>
          </Card>
        )}
        {dists.map((dist) => {
          const at = rows.filter((r) => r.dist === dist);
          const used = at.filter((r) => !r.off);
          const m = combineDope(used.map((r) => r.g.elevation as number));
          const u = at[0]?.unit ?? '';
          return (
            <Card key={dist}>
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
              <p className="small muted" style={{ margin: '2px 0 6px' }}>
                Mean of {used.length} group{used.length === 1 ? '' : 's'}
                {m?.se != null ? ', ± one standard error of the mean' : ''}.
              </p>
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
            </Card>
          );
        })}
        <Card tone="quiet">
          <p className="small muted" style={{ margin: 0 }}>
            Reference dope (calculated ahead, or exported from a ballistic tool) will sit beside these values for comparison and truing
            the card. Wind is never part of dope: it is a hold, recorded per group.
          </p>
        </Card>
      </main>
    </>
  );
}
