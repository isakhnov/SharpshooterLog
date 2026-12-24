import { useEffect, useState } from 'react';
import { MOA_PER_MIL, pressureAtAltitude } from '@sharpshooterlog/engine';
import { zeroKey, type Scope } from '@sharpshooterlog/model';
import { analyse } from '../lib/analysis';
import { cardAt } from '../lib/dope';
import { parseDopeTable } from '../lib/importDope';
import { BASELINE, buildReference, hitsChanged, importedFor, missingFor, zeroHits } from '../lib/reference';
import { OWNER, all, allDerived, newId, now, put, remove } from '../store/db';
import type { DopeCard, RefTable } from '../store/types';
import { Card, ConfirmButton, Header, NumIn, Select, f2, go, useLive } from '../ui/kit';

type U = 'MOA' | 'mil';
const UNIT_KEY = 'sharpshooterlog.refUnit';

/** A dial value in the unit, rounded to the scope's click. */
const dial = (moa: number, u: U, click: number) => {
  const v = u === 'mil' ? moa / MOA_PER_MIL : moa;
  const r = Math.round(v / click) * click;
  return r.toFixed(click < 0.1 ? 2 : click < 1 ? (click === 0.1 ? 1 : 2) : 0);
};
const hold = (moa: number, u: U) => (u === 'mil' ? moa / MOA_PER_MIL : moa).toFixed(1);


export function Reference({ rifleId, ammoId }: { rifleId: string; ammoId?: string }) {
  const d = useLive(async () => {
    const [rifles, sessions, derived, parts, ammo, cards, refs] = await Promise.all([all('rifles'), all('sessions'), allDerived(), all('parts'), all('ammo'), all('cards'), all('refs')]);
    return { rifle: rifles.find((r) => r.id === rifleId) ?? null, sessions, derived, parts, ammo, cards, refs };
  }, [rifleId]);
  const [unit, setUnit] = useState<U | null>(() => (sessionStorage.getItem(UNIT_KEY) as U | null) ?? null);
  const [air, setAir] = useState(BASELINE);
  const [pick, setPick] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [imp, setImp] = useState<{ text: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Bring the rifle's sessions up to date, so the hits are current.
  const mine = d?.sessions.filter((s) => s.rifleId === rifleId) ?? [];
  useEffect(() => {
    let live = true;
    setBusy(true);
    (async () => {
      for (const s of [...mine].sort((a, b) => (a.date < b.date ? -1 : 1))) if (live) await analyse(s).catch(() => undefined);
      if (live) setBusy(false);
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rifleId, mine.map((s) => s.updatedAt).join(), d?.rifle?.updatedAt]);

  if (!d) return null;
  const { rifle } = d;
  if (!rifle) return <Header title="Rifle not found" back="dope" />;
  const scope = d.parts.find((p) => p.id === rifle.scopeId) as Scope | undefined;
  const u: U = unit ?? (scope?.unit === 'mil' ? 'mil' : 'MOA');
  const click = scope?.unit === u && scope.click ? scope.click : u === 'mil' ? 0.1 : 0.25;
  const zeroAmmo = rifle.zero?.ammoId ?? null;
  const aid = ammoId ?? zeroAmmo ?? d.ammo[0]?.id;
  const zk = zeroKey(rifle.zero);
  const tables = d.refs.filter((t) => t.rifleId === rifle.id && t.ammoId === aid && t.zeroKey === zk).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  const t: RefTable | undefined = tables.find((x) => x.id === pick) ?? tables[0];
  const hits = zeroHits(rifle, d.sessions, d.derived);
  const stale = t && t.zeroLoad && hitsChanged(t, hits);
  const missing = missingFor(rifle, d.ammo);
  const hornady = aid ? importedFor(d.cards, rifle.id, aid) : null;
  const nameOf = (id: string | null) => d.ammo.find((a) => a.id === id)?.name ?? 'not set';
  const build = async () => {
    setErr(null);
    const r = buildReference({ rifle, ammo: d.ammo, ammoId: aid!, sessions: d.sessions, derived: d.derived, cards: d.cards, air });
    if ('error' in r) return setErr(r.error);
    await put('refs', r);
    setPick(r.id);
  };
  const setU = (x: U) => {
    sessionStorage.setItem(UNIT_KEY, x);
    setUnit(x);
  };

  return (
    <>
      <Header title="Reference dope" back={'dope/' + rifle.id} sub={`${rifle.name} · zero ${rifle.zero?.distanceYd ?? '–'} yd with ${nameOf(zeroAmmo)}`} />
      <main>
        <Card>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Select
              label="Load"
              value={aid ?? ''}
              options={[
                ...(zeroAmmo ? [{ value: zeroAmmo, label: `${nameOf(zeroAmmo)} (zero load)` }] : []),
                ...d.ammo.filter((a) => a.id !== zeroAmmo).map((a) => ({ value: a.id, label: a.name })),
              ]}
              onChange={(v) => {
                setPick(null);
                go(`ref/${rifle.id}/${v}`);
              }}
              hint={
                aid === zeroAmmo
                  ? 'Fitted to your hits on this zero.'
                  : 'Its own bullet data (and Hornady table, if imported), offset to the zero load’s zero: measured at the zero range if shot there.'
              }
            />
            <div className="seg wide" style={{ alignSelf: 'flex-start' }}>
              <button className={u === 'MOA' ? 'on' : ''} onClick={() => setU('MOA')}>
                MOA
              </button>
              <button className={u === 'mil' ? 'on' : ''} onClick={() => setU('mil')}>
                MRAD
              </button>
            </div>
          </div>
        </Card>

        {missing.length > 0 && (
          <Card tone="warn">
            {missing.map((m) => (
              <div key={m} className="small">
                {m}{' '}
                <a href={'#/rifle/' + rifle.id}>Open the rifle</a>
              </div>
            ))}
          </Card>
        )}

        {t ? (
          <>
            <Card>
              <div className="small">
                <strong>{t.note}</strong> · built {t.createdAt.slice(0, 10)}
                <br />
                {t.flown.mvFps} fps ({t.flown.how}) · {t.flown.model} {t.zeroLoad ? t.fit.bc : t.flown.bc}
                {t.zeroLoad && t.fit.dragCurve && ` × ${t.fit.dragCurve.map(([m, k]) => `${k.toFixed(2)} at Mach ${m}`).join(', ')} to match the ${t.fit.dragFrom} (within ${f2(t.fit.dragRms ?? 0)} MOA)`}
                {t.zeroLoad && t.fit.bcScale !== 1 && ` × ${t.fit.bcScale} trued to your hits${t.fit.mvHits ? ' past 1000 yd' : ''}`} · sight height {t.sightHeightIn}" · zero {t.zeroYd} yd
                {t.zeroLoad && t.fit.rms != null && (
                  <>
                    {' '}
                    · {f2(t.fit.rms)} MOA from {t.fit.mvHits + t.fit.bcHits > 1 ? `its ${t.fit.mvHits + t.fit.bcHits} hits, on average` : 'its one hit (each in its own air)'}
                    {t.fit.mvHits + t.fit.bcHits < 3 && ': hits at more ranges make it surer'}
                  </>
                )}
                {t.zeroLoad && !t.fit.mvHits && !t.fit.bcHits && <> · no hits past {Math.round(t.zeroYd * 1.5)} yd yet, so not fitted</>}
                {t.zeroShift != null && t.zeroShiftHow?.startsWith('measured') && (
                  <>
                    <br />
                    Offset on the zero load’s zero: dial {(t.zeroShift <= 0 ? '+' : '−') + f2(Math.abs(t.zeroShift))} MOA at {t.zeroYd} yd, {t.zeroShiftHow}. Every row is its own-zero
                    value plus that.
                  </>
                )}
                {t.zeroShift != null && !t.zeroShiftHow?.startsWith('measured') && (
                  <>
                    <br />
                    {Math.abs(t.zeroShift) < 0.05
                      ? `On the zero load’s zero this load lands on the aim at ${t.zeroYd} yd by ballistics alone; barrel harmonics can move it. Confirm at the zero range.`
                      : `On the zero load’s zero this load lands ${f2(Math.abs(t.zeroShift))} MOA ${t.zeroShift >= 0 ? 'high' : 'low'} at ${t.zeroYd} yd, by ballistics alone; barrel harmonics can move it more. Confirm at the zero range.`}
                  </>
                )}
              </div>
              {stale && (
                <p className="small warn-text" style={{ marginBottom: 0 }}>
                  There are hits this table doesn’t have. Rebuild to use them; this one is kept.
                </p>
              )}
            </Card>
            <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
              <table className="ref">
                <thead>
                  <tr>
                    <th>yd</th>
                    <th>Dial {u === 'mil' ? 'mil' : 'MOA'}</th>
                    {t.winds.map((w) => (
                      <th key={w}>{w} mph</th>
                    ))}
                    <th>fps</th>
                    {hornady && (
                      <th>
                        Hornady
                        <br />
                        {hornady.inputs.tempF}°F
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {t.rows.map((r) => {
                    const h0 = hornady ? cardAt(hornady, r.yd) : null;
                    // Hornady's table is on the load's own zero; on this rifle's zero add the offset.
                    const off = t.zeroLoad ? 0 : -(t.zeroShift ?? 0);
                    const h = h0 != null ? h0 + off : null;
                    return (
                      <tr key={r.yd} className={`${r.basis}${r.transonic ? ' transonic' : ''}`}>
                        <td>
                          {r.yd}
                          {r.basis === 'recorded' ? '•' : ''}
                        </td>
                        <td className="strong">{dial(r.moa, u, click)}</td>
                        {r.holds.map((x, i) => (
                          <td key={i}>{hold(x, u)}</td>
                        ))}
                        <td>
                          {Math.round(r.fps)}
                          {r.subsonic ? 's' : r.transonic ? 't' : ''}
                        </td>
                        {hornady && (
                          <td>
                            {h != null ? (
                              <>
                                {!t.zeroLoad && <span className="muted">{dial(h0 as number, u, click)} → </span>}
                                {dial(h, u, click)}
                                <span className="muted"> {(r.moa - h >= 0 ? '+' : '') + (u === 'mil' ? ((r.moa - h) / MOA_PER_MIL).toFixed(2) : (r.moa - h).toFixed(2))}</span>
                              </>
                            ) : (
                              '–'
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="small muted" style={{ margin: '0 4px' }}>
              Dial elevation only; holds are for a full-value wind, in {u === 'mil' ? 'mil' : 'MOA'}, toward the wind, without spin drift.{' '}
              {t.zeroLoad ? (
                <>
                  <span className="accent">Red • ranges</span> have your hits; dark rows are within your hits, grey rows past the longest one (estimates).
                </>
              ) : (
                'Every row is worked out from the bullet data, from the zero load’s zero.'
              )}{' '}
              Shaded rows are transonic (<strong>t</strong>, under Mach 1.2) or subsonic (<strong>s</strong>): the least sure.
              {hornady && ' Hornady: their value, then this table minus theirs.'}
            </p>
            {t.zeroLoad && t.hits.length > 0 && (
              <p className="small muted" style={{ margin: '0 4px' }}>
                Hits used: {t.hits.map((h) => `${h.yd} yd ${dial(h.moa, u, click)} (${h.date})`).join(' · ')}
              </p>
            )}
          </>
        ) : (
          <Card tone="quiet">
            <p className="small" style={{ margin: 0 }}>
              No reference table for this load on the current zero yet.
            </p>
          </Card>
        )}

        <Card>
          <h3>{t ? 'Rebuild' : 'Build'}</h3>
          <p className="small muted" style={{ marginTop: 0 }}>
            The table is fixed once built. Rebuild for new hits or another air; earlier tables are kept below.
          </p>
          <div className="grid2">
            <NumIn label="Temperature, °F" value={air.tempF} onCommit={(v) => v != null && setAir({ ...air, tempF: v })} />
            <NumIn label="Altitude, ft" value={air.altitudeFt} onCommit={(v) => v != null && setAir({ ...air, altitudeFt: v })} hint={`${pressureAtAltitude(air.altitudeFt).toFixed(2)} inHg station`} />
          </div>
          <div className="btns" style={{ marginTop: 8 }}>
            <button className="btn small primary" disabled={missing.length > 0 || busy} onClick={build}>
              {busy ? 'Updating sessions…' : t ? 'Rebuild with these' : 'Build the table'}
            </button>
            {(air.tempF !== BASELINE.tempF || air.altitudeFt !== BASELINE.altitudeFt) && (
              <button className="btn small ghost" onClick={() => setAir(BASELINE)}>
                Back to 50°F, 100 ft
              </button>
            )}
          </div>
          {err && <p className="small warn-text">{err}</p>}
        </Card>

        {tables.length > 1 && (
          <Card>
            <h3>Earlier tables</h3>
            {tables.map((x) => (
              <div key={x.id} className="between small" style={{ padding: '4px 0' }}>
                <button className="btn ghost small" onClick={() => setPick(x.id)} disabled={x.id === t?.id}>
                  {x.createdAt.slice(0, 10)} · {x.note}
                  {x.id === t?.id ? ' (shown)' : ''}
                </button>
                <ConfirmButton label="Delete" ask="Delete this table?" onConfirm={() => remove('refs', x.id)} />
              </div>
            ))}
          </Card>
        )}

        {aid && <HornadyImport rifleId={rifle.id} ammoId={aid} have={hornady} imp={imp} setImp={setImp} defaults={{ mvFps: t?.fit.startFps ?? null, sightHeightIn: rifle.sightHeightIn ?? null, zeroYd: rifle.zero?.distanceYd ?? 100 }} />}
      </main>
    </>
  );
}

/** Import a come-up table from Hornady's calculator, flown with the inputs given here. */
function HornadyImport({
  rifleId,
  ammoId,
  have,
  imp,
  setImp,
  defaults,
}: {
  rifleId: string;
  ammoId: string;
  have: DopeCard | null;
  imp: { text: string; name: string } | null;
  setImp: (x: { text: string; name: string } | null) => void;
  defaults: { mvFps: number | null; sightHeightIn: number | null; zeroYd: number };
}) {
  const [f, setF] = useState({ mvFps: defaults.mvFps, tempF: BASELINE.tempF as number | null, altitudeFt: BASELINE.altitudeFt as number | null, sightHeightIn: defaults.sightHeightIn, zeroYd: defaults.zeroYd as number | null });
  const [msg, setMsg] = useState<string | null>(null);
  let parsed: ReturnType<typeof parseDopeTable> | null = null;
  let perr: string | null = null;
  if (imp)
    try {
      parsed = parseDopeTable(imp.text);
    } catch (e) {
      perr = (e as Error).message;
    }
  const ok = parsed && f.mvFps && f.sightHeightIn != null && f.zeroYd && f.tempF != null && f.altitudeFt != null;
  const save = async () => {
    if (!parsed || !ok) return;
    const c: DopeCard = {
      id: newId('card'),
      ownerId: OWNER,
      rifleId,
      zeroKey: '',
      ammoId,
      source: 'imported',
      rows: parsed.rows,
      inputs: { mvFps: f.mvFps!, mvSource: `Hornady export (${imp!.name})`, bc: 0, model: 'G7', sightHeightIn: f.sightHeightIn!, zeroYd: f.zeroYd!, tempF: f.tempF!, pressureInHg: Math.round(pressureAtAltitude(f.altitudeFt!) * 100) / 100 },
      engineVersion: 'imported',
      createdAt: now(),
      updatedAt: now(),
    };
    await put('cards', c);
    setImp(null);
    setMsg(`Imported ${parsed.rows.length} rows. Rebuild the zero load's table to use it for drag.`);
  };
  return (
    <Card>
      <h3>Hornady baseline</h3>
      <p className="small muted" style={{ marginTop: 0 }}>
        This load's table from Hornady's 4DOF, zeroed at {defaults.zeroYd} yd with this load. Its drag is matched to it; for the zero load your hits then true it, and
        any other load is offset to the zero load's zero. Built in the same air as the table (50°F, 100 ft by default), the columns compare directly.
        {have && ` Imported ${have.updatedAt.slice(0, 10)}: ${have.rows.length} rows, ${have.inputs.mvFps} fps, ${have.inputs.tempF}°F.`}
      </p>
      <label className="btn small">
        {have ? 'Import a newer export' : 'Import an export (CSV or text)'}
        <input
          type="file"
          accept=".csv,.txt,text/csv,text/plain"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (file) setImp({ text: await file.text(), name: file.name });
            e.target.value = '';
          }}
        />
      </label>
      {!imp && (
        <button className="btn small ghost" style={{ marginLeft: 8 }} onClick={() => setImp({ text: '', name: 'pasted table' })}>
          Paste or type it
        </button>
      )}
      {imp && imp.name === 'pasted table' && (
        <textarea
          className="input"
          rows={8}
          style={{ marginTop: 8, width: '100%', fontFamily: 'ui-monospace, monospace', fontSize: 13 }}
          placeholder={'Range (yd), Come up (MOA)\n100, 0.00\n200, 1.46\n300, 3.87'}
          value={imp.text}
          onChange={(e) => setImp({ ...imp, text: e.target.value })}
        />
      )}
      {imp && imp.text.trim() !== '' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
          {perr ? (
            <p className="small warn-text">
              Couldn't read {imp.name}: {perr}. It needs a first line naming a range and an elevation column, such as "Range (yd), Come up (MOA)".
            </p>
          ) : (
            <p className="small">
              {imp.name}: {parsed!.rows.length} rows, {parsed!.rows[0].yd}–{parsed!.rows.at(-1)!.yd} yd, elevation from "{parsed!.column}" in {parsed!.unit}. Enter what you gave Hornady:
            </p>
          )}
          <div className="grid2">
            <NumIn label="Muzzle velocity, fps" value={f.mvFps} onCommit={(v) => setF({ ...f, mvFps: v })} />
            <NumIn label="Sight height, in" value={f.sightHeightIn} onCommit={(v) => setF({ ...f, sightHeightIn: v })} />
            <NumIn label="Zero, yd" value={f.zeroYd} onCommit={(v) => setF({ ...f, zeroYd: v })} />
            <NumIn label="Temperature, °F" value={f.tempF} onCommit={(v) => setF({ ...f, tempF: v })} />
            <NumIn label="Altitude, ft" value={f.altitudeFt} onCommit={(v) => setF({ ...f, altitudeFt: v })} />
          </div>
          <div className="btns">
            <button className="btn small primary" disabled={!ok} onClick={save}>
              Save the baseline
            </button>
            <button className="btn small ghost" onClick={() => setImp(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {msg && <p className="small">{msg}</p>}
    </Card>
  );
}
