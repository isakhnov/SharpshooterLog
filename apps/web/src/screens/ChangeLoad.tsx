import { useEffect, useState } from 'react';
import { ENGINE_VERSION, loadChange } from '@sharpshooterlog/engine';
import { zeroAt, zeroKey, type Scope } from '@sharpshooterlog/model';
import { CARD_YARDS, ballisticOf, calculateCard, cardAt, fromMoa, guide, muzzleVelocity, recKey, recordedDope, type ZeroPlan } from '../lib/dope';
import { OWNER, all, allDerived, newId, now, put } from '../store/db';
import type { DopeCard } from '../store/types';
import { Card, Header, NumIn, Select, f2, go, up, useLive } from '../ui/kit';

type ZeroKind = ZeroPlan['kind'];

/**
 * Before shooting a new load: the dial for it at each range, aiming to land within 1 MOA. Uses what
 * was recorded with the new load where there is any, else the old load's record plus the difference
 * between the two loads' stored cards.
 */
export function ChangeLoad({ rifleId, toId: toParam }: { rifleId?: string; toId?: string }) {
  const d = useLive(async () => {
    const [rifles, parts, ammo, sessions, derived, cards] = await Promise.all([all('rifles'), all('parts'), all('ammo'), all('sessions'), allDerived(), all('cards')]);
    return { rifles: rifles.filter((r) => !r.retired), parts, ammo, sessions, derived, cards };
  });
  const [fromSel, setFrom] = useState<string | null>(null);
  const [toSel, setTo] = useState<string | null>(toParam ?? null);
  const [kind, setKind] = useState<ZeroKind>('checked');
  const [centre, setCentre] = useState<number | null>(null);
  const [sh, setSh] = useState<number | null>(null);
  const [tempF, setTemp] = useState<number | null>(null);
  const [pressure, setPressure] = useState<number | null>(null);
  useEffect(() => setTo(toParam ?? null), [toParam]);

  if (!d) return null;
  const rifle = d.rifles.find((r) => r.id === rifleId) ?? d.rifles[0];
  if (!rifle) return <Header title="Change load" back="dope" sub="Add a rifle first" />;
  const scope = d.parts.find((p) => p.id === rifle.scopeId) as Scope | undefined;
  const unit = scope?.unit ?? 'MOA';
  const today = new Date().toISOString().slice(0, 10);
  const zero = zeroAt(rifle, today);
  const zk = zeroKey(zero);
  const lastLoad = d.sessions.filter((s) => s.rifleId === rifle.id).sort((a, b) => (a.date < b.date ? 1 : -1))[0]?.ammoId ?? null;
  const fromId = fromSel ?? zero?.ammoId ?? lastLoad ?? d.ammo[0]?.id ?? null;
  const toId = toSel ?? d.ammo.find((a) => a.id !== fromId)?.id ?? null;
  const from = d.ammo.find((a) => a.id === fromId);
  const to = d.ammo.find((a) => a.id === toId);
  const sightH = sh ?? rifle.sightHeightIn ?? scope?.sightHeightIn ?? null;
  const zeroYd = zero?.distanceYd ?? 100;
  const rec = recordedDope(rifle, d.sessions, d.derived);

  // Stored cards are reused; a load without one is worked out here and can be saved.
  const stored = (aid: string | undefined) =>
    d.cards
      .filter((c) => c.rifleId === rifle.id && c.ammoId === aid && c.inputs.zeroYd === zeroYd && (sightH == null || c.inputs.sightHeightIn === sightH))
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0];
  const mvOf = (a: typeof from) => (a ? muzzleVelocity(rifle, a, d.sessions, d.derived) : null);
  const live = (a: typeof from, fps?: number) => {
    const mv = mvOf(a);
    if (!a || !mv || sightH == null) return null;
    return calculateCard({ ammo: a, mv: fps ? { fps, source: mv.source } : mv, sightHeightIn: sightH, zeroYd, tempF, pressureInHg: pressure });
  };
  const cardFrom = stored(from?.id) ?? live(from);
  const cardTo = stored(to?.id) ?? live(to);
  const mvTo = mvOf(to);
  const spreadFps = mvTo?.measured ? 15 : 40;
  const hi = mvTo ? live(to, mvTo.fps + spreadFps) : null;
  const lo = mvTo ? live(to, mvTo.fps - spreadFps) : null;

  let ballisticShift = 0;
  if (kind === 'unchecked' && from && to && mvOf(from) && mvTo && sightH != null) {
    const A = ballisticOf(from, mvOf(from)!.fps);
    const B = ballisticOf(to, mvTo.fps);
    if (A && B) ballisticShift = loadChange({ from: A, to: B, rig: { sightHeightIn: sightH, zeroYd }, yards: [zeroYd], reZero: false }).zeroShift ?? 0;
  }
  const zeroPlan: ZeroPlan =
    kind === 're-zero' ? { kind } : kind === 'checked' ? { kind, centreUp: centre ?? 0 } : { kind, ballisticShift };
  const recYards = [...rec.keys()].filter((k) => k.startsWith(zk + '|')).map((k) => +k.split('|').pop()!);
  const yards = [...new Set([...CARD_YARDS.filter((y) => y > zeroYd), ...recYards])].sort((a, b) => a - b);
  const rows =
    from && to
      ? guide({
          yards,
          // After a re-zero, nothing recorded on the old zero applies to the new load as it is.
          recordedTo: (yd) => (kind === 're-zero' ? null : rec.get(recKey(zk, to.id, yd)) ?? null),
          recordedFrom: (yd) => rec.get(recKey(zk, from.id, yd)) ?? null,
          cardTo: (yd) => (cardTo ? cardAt(cardTo, yd) : null),
          cardFrom: (yd) => (cardFrom ? cardAt(cardFrom, yd) : null),
          mvSpread: (yd) => (hi && lo ? Math.abs((cardAt(hi, yd) ?? 0) - (cardAt(lo, yd) ?? 0)) / 2 : 0.3),
          zero: zeroPlan,
        })
      : [];

  const saveCards = async () => {
    for (const a of [from, to]) {
      if (!a || stored(a.id)) continue;
      const c = live(a);
      if (!c) continue;
      const card: DopeCard = { id: newId('card'), ownerId: OWNER, rifleId: rifle.id, zeroKey: zk, ammoId: a.id, source: 'calculated', ...c, engineVersion: ENGINE_VERSION, createdAt: now(), updatedAt: now() };
      await put('cards', card);
    }
  };
  const unsaved = [from, to].filter((a) => a && !stored(a.id) && live(a));
  const describe = (a: typeof from, c: typeof cardFrom) => {
    if (!a) return '';
    const s = stored(a.id);
    if (s) return `stored card, ${s.inputs.mvFps} fps (${s.inputs.mvSource}), ${s.inputs.model} ${s.inputs.bc}`;
    if (!c) return !ballisticOf(a, 1) ? 'no BC: add one to the load' : !mvOf(a) ? 'no muzzle velocity' : 'needs the sight height';
    return `not saved yet: ${c.inputs.mvFps} fps (${c.inputs.mvSource}), ${c.inputs.model} ${c.inputs.bc}`;
  };
  const loadOpts = d.ammo.map((a) => ({ value: a.id, label: a.name }));

  return (
    <>
      <Header title="Change load" back="dope" sub="Before shooting: the dial for a new load, aiming within 1 MOA" />
      <main>
        <Card>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Select label="Rifle" value={rifle.id} options={d.rifles.map((r) => ({ value: r.id, label: r.name }))} onChange={(v) => v && go('change/' + v)} />
            <Select
              label="From the load you know"
              value={fromId}
              options={loadOpts}
              onChange={setFrom}
              hint={zero?.ammoId ? (zero.ammoId === fromId ? 'the zero load' : 'not the zero load') : 'zero load not set on the rifle'}
            />
            <Select label="To the new load" value={toId} options={loadOpts} onChange={setTo} />
          </div>
        </Card>

        <Card>
          <h3>The zero</h3>
          <p className="small muted" style={{ marginTop: 0 }}>
            A new load can land somewhere else at {zeroYd} yd for reasons no calculation sees (barrel harmonics). That is the largest risk to
            the 1 MOA goal, so check it.
          </p>
          <div className="btns">
            {(
              [
                ['checked', 'Keep zero, check it'],
                ['re-zero', 'Re-zero with it'],
                ['unchecked', 'Keep zero, unchecked'],
              ] as [ZeroKind, string][]
            ).map(([k, l]) => (
              <button key={k} className={`btn small ${kind === k ? 'primary' : ''}`} onClick={() => setKind(k)}>
                {l}
              </button>
            ))}
          </div>
          {kind === 'checked' && (
            <div style={{ marginTop: 8 }}>
              <NumIn
                label={`Centre of one group with the new load at ${zeroYd} yd, MOA (up +, low −)`}
                value={centre}
                onCommit={setCentre}
                placeholder="shoot it, then enter ShotMarker's Y"
              />
            </div>
          )}
          {kind !== 're-zero' && rows.some((r) => r.basis === 'recorded with this load' || r.basis === 'card trued by this load') && (
            <p className="small muted" style={{ marginBottom: 0 }}>
              You have dope with {to?.name} on this zero, so the table already includes where it lands; the check group isn't needed.
            </p>
          )}
          {kind === 'unchecked' && (
            <p className="small warn-text" style={{ marginBottom: 0 }}>
              From ballistics alone the new load lands {f2(Math.abs(ballisticShift))} MOA {ballisticShift >= 0 ? 'high' : 'low'} at {zeroYd} yd. The real shift can be more than 1 MOA, so no row counts as inside the goal.
            </p>
          )}
          {kind === 're-zero' && (
            <p className="small muted" style={{ marginBottom: 0 }}>
              After re-zeroing, record the new zero on the rifle so later dope is kept with it.
            </p>
          )}
        </Card>

        <Card>
          <div className="between">
            <h3>Dial for {to?.name ?? 'the new load'}</h3>
            <span className="small muted">{unit}</span>
          </div>
          {!rows.length && <p className="small muted">Nothing to work from yet: see the cards below.</p>}
          {rows.length > 0 && (
            <table>
              <thead>
                <tr>
                  <th>Yd</th>
                  <th className="r">Dial</th>
                  <th>From</th>
                  <th className="r">1 MOA</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.yd}>
                    <td>{r.yd}</td>
                    <td className="r">
                      <strong>{up(fromMoa(r.dial, unit))}</strong>
                      <div className="small muted">± {f2(fromMoa(r.pm, unit))}</div>
                    </td>
                    <td className="small">{r.basis}</td>
                    <td className="r">{r.withinGoal ? <span className="pill green">within</span> : <span className="pill amber">check</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="small muted" style={{ marginBottom: 0 }}>
            “Within” means about two standard errors fit inside 1 MOA: recorded spread, and ±{spreadFps} fps on the new load's speed
            {mvTo?.measured ? ' (measured in this rifle)' : ' (maker’s figure, not yet measured here)'}. A card trued by your records keeps its
            shape away from the ranges you shot, so the error grows with distance from them; shoot a group further out and its dope trues the rest.
          </p>
        </Card>

        <Card>
          <h3>Cards</h3>
          <p className="small muted" style={{ marginTop: 0 }}>
            Each load's card is worked out once for this rifle and stored for reuse. Only the difference between two cards is used where
            you have recorded dope.
          </p>
          <div className="small">
            <div>
              <strong>{from?.name}</strong>: {describe(from, cardFrom)}
            </div>
            <div style={{ marginTop: 4 }}>
              <strong>{to?.name}</strong>: {describe(to, cardTo)}
            </div>
          </div>
          <div className="grid3" style={{ marginTop: 10 }}>
            <NumIn
              label="Sight height, in"
              value={sightH}
              onCommit={setSh}
              placeholder="measure it"
              hint={rifle.sightHeightIn != null ? 'from the rifle' : scope?.sightHeightIn != null ? 'from the scope' : 'not set on the rifle'}
            />
            <NumIn label="Temp, °F" value={tempF} onCommit={setTemp} placeholder="59" />
            <NumIn label="Pressure, inHg" value={pressure} onCommit={setPressure} placeholder="29.92" hint="station" />
          </div>
          <div className="btns" style={{ marginTop: 10 }}>
            {unsaved.length > 0 && (
              <button className="btn small primary" onClick={saveCards}>
                Save {unsaved.length === 1 ? 'card' : 'cards'} for reuse
              </button>
            )}
            {sh != null && rifle.sightHeightIn !== sh && (
              <button className="btn small" onClick={() => put('rifles', { ...rifle, sightHeightIn: sh })}>
                Save sight height to {rifle.name}
              </button>
            )}
          </div>
        </Card>
      </main>
    </>
  );
}
