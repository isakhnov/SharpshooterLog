import type { GroupResult, ShotResult } from '@sharpshooterlog/engine';
import { all } from '../store/db';
import { saveGroup, useSession } from '../lib/useSession';
import { eSource } from '../ui/dial';
import { useFileUrl } from '../ui/files';
import { Card, Header, HoldIn, NumIn, Select, Src, TextIn, Tile, f2, go, hhmm, lr, up, useLive } from '../ui/kit';

/** Holes on the target, MOA from the aim point, each labelled shot(speed rank). */
function Target({ g }: { g: GroupResult }) {
  const hs = g.stats.holes;
  const xs = [0, ...hs.map((h) => h.x)];
  const ys = [0, ...hs.map((h) => h.y)];
  const span = Math.max(1, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 1.35;
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
  const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const W = 340;
  const k = W / span;
  const X = (x: number) => W / 2 + (x - cx) * k;
  const Y = (y: number) => W / 2 - (y - cy) * k;
  const p = g.stats.s.panel;
  const grid: number[] = [];
  for (let v = Math.ceil(cx - span / 2); v <= cx + span / 2; v++) grid.push(v);
  const gridY: number[] = [];
  for (let v = Math.ceil(cy - span / 2); v <= cy + span / 2; v++) gridY.push(v);
  const col = (h: ShotResult) => (h.flags.includes('flyer') ? '#c8371e' : h.flags.includes('warm') ? '#8a5a00' : '#171513');
  return (
    <svg className="target" viewBox={`0 0 ${W} ${W}`} role="img" aria-label="Shots on target">
      {grid.map((v) => (
        <line key={'x' + v} x1={X(v)} x2={X(v)} y1={0} y2={W} stroke="#e7e4df" />
      ))}
      {gridY.map((v) => (
        <line key={'y' + v} y1={Y(v)} y2={Y(v)} x1={0} x2={W} stroke="#e7e4df" />
      ))}
      <line x1={X(0) - 14} x2={X(0) + 14} y1={Y(0)} y2={Y(0)} stroke="#5e5a55" />
      <line y1={Y(0) - 14} y2={Y(0) + 14} x1={X(0)} x2={X(0)} stroke="#5e5a55" />
      {p.x != null && p.y != null && (
        <g stroke="#c8371e" strokeWidth={1.5}>
          <line x1={X(+p.x) - 6} x2={X(+p.x) + 6} y1={Y(+p.y) - 6} y2={Y(+p.y) + 6} />
          <line x1={X(+p.x) - 6} x2={X(+p.x) + 6} y1={Y(+p.y) + 6} y2={Y(+p.y) - 6} />
        </g>
      )}
      {hs.map((h) => (
        <g key={h.n}>
          <circle cx={X(h.x)} cy={Y(h.y)} r={6} fill={h.missed ? 'none' : col(h)} stroke={col(h)} strokeWidth={1.5} opacity={0.9} />
          <text x={X(h.x) + 9} y={Y(h.y) + 4} fontSize={13} fill="#171513" fontFamily="inherit">
            {h.n}
            {h.speedRank != null && `(${h.speedRank})`}
          </text>
        </g>
      ))}
      <text x={6} y={W - 6} fontSize={11} fill="#5e5a55">
        grid 1 MOA · + aim · × group centre · n(speed rank, 1 fastest)
      </text>
    </svg>
  );
}

export function Group({ sessionId, groupId }: { sessionId: string; groupId: string }) {
  const { view, data, busy } = useSession(sessionId);
  const cap = view?.sess.groups.find((g) => g.id === groupId);
  const img = useFileUrl(cap?.screenshotId);
  const ammo = useLive(() => all('ammo')) ?? [];
  if (view === null || (view && !cap)) return <Header title="Group not found" back={'session/' + sessionId} />;
  if (!view || !cap) return null;
  const { sess, scope } = view;
  const unit = scope?.unit ?? null;
  const g = data?.result.groups.find((x) => x.id === groupId);
  const R = data?.result;
  const save = (f: Parameters<typeof saveGroup>[2]) => saveGroup(sess, cap.id, f);
  const o = cap.overrides;
  const back = 'session/' + sess.id;
  if (!g || !R)
    return (
      <>
        <Header title="Group" back={back} sub={busy ? 'analysing…' : 'not read yet'} />
      </>
    );
  const s = g.stats;
  const dropped = R.assignment.droppedPins.includes(g.id);
  const E = g.expected;
  const maxBar = E ? Math.max(E.p90 * 1.25, s.size * 1.1) : 1;
  const order = R.groups.map((x) => x.id);
  const at = order.indexOf(g.id);
  const prev = R.groups[at - 1];
  const next = R.groups[at + 1];
  const pager = (
    <div className="pager">
      <button className="btn small" disabled={!prev} onClick={() => prev && go(`session/${sess.id}/group/${prev.id}`)}>
        ‹ {prev ? prev.label || 'previous' : 'first group'}
      </button>
      <button className="btn small" disabled={!next} onClick={() => next && go(`session/${sess.id}/group/${next.id}`)}>
        {next ? next.label || 'next' : 'last group'} ›
      </button>
    </div>
  );

  return (
    <>
      <Header
        title={`${g.label || 'No number'} · ${f2(s.size)} MOA`}
        back={back}
        sub={`${sess.date} · ${hhmm(s.s.t) || 'no time'} · ${sess.distanceYd} yd${busy ? ' · analysing…' : ''}`}
      />
      <main>
        {pager}
        {s.holes.length > 0 ? (
          <Target g={g} />
        ) : (
          <Card tone="quiet">
            <p className="small muted" style={{ margin: 0 }}>
              No hole positions: this group was typed from the panel, so shots can't be placed or ranked. Sizes and dope still work.
            </p>
          </Card>
        )}

        <div className="tiles">
          <Tile label="Size" value={f2(s.size)} sub="MOA" />
          <Tile label="Vertical SD" value={f2(s.v)} sub="MOA" />
          <Tile label="Horizontal SD" value={f2(s.h)} sub="MOA" />
          <Tile label="Velocity, this group" value={s.nv ? Math.round(s.vm) : '–'} sub={`fps · ${s.nv} read`} />
          <Tile label="Velocity SD" value={s.nv > 1 ? f2(s.vsd, 1) : '–'} sub="fps" />
          <Tile label="Velocity ES" value={s.nv > 1 ? Math.round(s.ves) : '–'} sub="fps" />
        </div>

        {E && (
          <Card>
            <div className="between">
              <strong>Expected {f2(E.med)} MOA</strong>
              <span className={`pill ${E.verdict === 'worse' ? 'brick' : E.verdict === 'better' ? 'green' : ''}`}>{E.verdict}</span>
            </div>
            <div className="bar">
              <span style={{ left: `${(100 * E.p10) / maxBar}%`, width: `${(100 * (E.p90 - E.p10)) / maxBar}%`, opacity: 0.25 }} />
              <i style={{ left: `${(100 * s.size) / maxBar}%` }} />
            </div>
            <p className="small muted" style={{ margin: 0 }}>
              Eight in ten groups like this one land between {f2(E.p10)} and {f2(E.p90)} MOA. The red mark is this group.
            </p>
          </Card>
        )}

        <Card>
          <h3>Dial and hold</h3>
          <p className="small muted" style={{ marginTop: 0 }}>
            Elevation is dialled and carries to the next group until changed. Wind is a hold for this group only, never dialled, never
            carried. {unit ? `Values in ${unit}.` : 'Set the scope unit to record dope.'}
          </p>
          <div className="grid2">
            <NumIn
              label="Dialled up"
              value={o.dialE}
              placeholder={g.dial.e != null && o.dialE == null ? String(g.dial.e) : 'not set'}
              hint={o.dialE == null && g.dial.e != null ? eSource(g) : o.dialE != null ? 'typed: later groups carry it' : '12 3/4 or 12.75'}
              onCommit={(v) => save((c) => (c.overrides.dialE = v))}
            />
            <HoldIn
              label="Wind hold"
              value={o.dialW}
              placeholder={o.dialW == null ? g.dial.w : null}
              hint={o.dialW != null ? 'typed: this group only' : g.dial.w != null ? 'written' : 'none: not carried'}
              onCommit={(v) => save((c) => (c.overrides.dialW = v))}
            />
          </div>
          {g.dial.e == null && <p className="small muted" style={{ marginBottom: 0 }}>Type the elevation dialled to record dope. Fractions such as 12 3/4 work.</p>}
          {g.dope && unit && (
            <p style={{ marginBottom: 0 }}>
              Centred {f2(Math.abs(g.dope.centreUp))} {g.dope.centreUp < 0 ? 'low' : 'high'}: dialled {up(g.dial.e)} − ({f2(g.dope.centreUp)}) ={' '}
              <strong className="accent">{up(g.dope.elevation)}</strong>
              {g.dope.se != null && <> ± {f2(g.dope.se)}</>} {unit} dope.{' '}
              {g.dope.holdToCentre != null ? (
                <>Wind hold that would have centred it: {lr(g.dope.holdToCentre)}.</>
              ) : g.dope.centreRight != null ? (
                <Src>
                  Centre {lr(g.dope.centreRight)} of the aim point: enter the hold used to read the wind.
                </Src>
              ) : null}
            </p>
          )}
        </Card>

        <Card>
          <Select
            label="Load fired in this group"
            value={cap.ammoId ?? ''}
            options={[
              { value: '', label: `Session's load: ${ammo.find((a) => a.id === sess.ammoId)?.name ?? 'not set'}` },
              ...ammo.filter((a) => a.id !== sess.ammoId).map((a) => ({ value: a.id, label: a.name })),
            ]}
            onChange={(v) => save((c) => (c.ammoId = v || null))}
            hint="Velocity statistics and dope are kept per load."
          />
        </Card>

        <Card>
          <h3>Label and shots</h3>
          <div className="grid2">
            <TextIn
              label="Label"
              value={o.label}
              placeholder={g.label || '#'}
              hint={o.label ? 'typed; its number is used for matching' : 'as read from the screenshot'}
              onCommit={(v) => save((c) => (c.overrides.label = v || null))}
            />
            <NumIn
              label="Shots fired"
              value={o.shots}
              placeholder={String(Math.max(g.shotsCounted.xero, g.shotsCounted.shotMarker))}
              hint={`Xero ${g.shotsCounted.xero} · ShotMarker ${g.shotsCounted.shotMarker}`}
              onCommit={(v) => save((c) => (c.overrides.shots = v))}
            />
          </div>
          {g.duplicateLabel && <p className="small warn-text">Another group has the same number. Type the right label to fix the match.</p>}
        </Card>

        <Card>
          <h3>Chrono readings</h3>
          {dropped && <p className="small warn-text">The chrono group chosen by hand is no longer free; matched automatically instead.</p>}
          <Select
            label="Chrono group"
            value={o.pin != null ? String(o.pin) : null}
            options={[
              { value: '', label: 'Matched automatically' },
              ...R.assignment.clusters.map((c) => ({ value: String(c.key), label: `${c.t0.slice(0, 8)}–${c.t1.slice(0, 8)} · ${c.reads.length} readings` })),
            ]}
            onChange={(v) => save((c) => (c.overrides.pin = v == null ? null : Number(v)))}
          />
          {s.candidates.length > 1 && (
            <div style={{ marginTop: 8 }}>
              <Select
                label="Which hole each reading belongs to"
                value={String(s.matchIdx)}
                options={s.candidates.map((c, i) => ({ value: String(i), label: `${c.why}${c.r != null ? ` · r ${f2(c.r)}` : ''}` }))}
                onChange={(v) => save((c) => (c.overrides.matchIdx = v == null ? undefined : Number(v)))}
              />
            </div>
          )}
          <div className="scroll-x" style={{ marginTop: 8 }}>
            <table>
              <thead>
                <tr>
                  <th>Shot</th>
                  <th className="r">Up</th>
                  <th className="r">Right</th>
                  <th className="r">fps</th>
                  <th className="r">± avg</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {s.holes.map((h) => (
                  <tr key={h.n}>
                    <td>
                      {h.n}
                      {h.speedRank != null && <span className="muted">({h.speedRank})</span>}
                    </td>
                    <td className="r">{f2(h.dy)}</td>
                    <td className="r">{f2(h.dx)}</td>
                    <td className="r">{h.read ? h.read.v.toFixed(1) : '–'}</td>
                    <td className="r">{h.dv != null ? (h.dv > 0 ? '+' : '') + h.dv.toFixed(1) : ''}</td>
                    <td className="small">
                      {[h.missed && 'Xero missed', h.inferred && 'placed by inference', ...h.flags.map((f) => (f === 'warm' ? 'warm-up' : 'flyer'))]
                        .filter(Boolean)
                        .join(', ')}
                    </td>
                  </tr>
                ))}
                {!s.holes.length &&
                  s.reads.map((r) => (
                    <tr key={r.n}>
                      <td>{r.n}</td>
                      <td />
                      <td />
                      <td className="r">{r.v.toFixed(1)}</td>
                      <td />
                      <td className="small">{r.tt}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {!s.reads.length && <p className="small muted">No Xero readings matched this group.</p>}
        </Card>

        <Card>
          <h3>Notes</h3>
          <TextIn multiline value={cap.note} onCommit={(v) => save((c) => (c.note = v))} placeholder="What changed, what you felt" />
          <label className="check" style={{ marginTop: 8 }}>
            <input type="checkbox" checked={!!cap.technique} onChange={(e) => save((c) => (c.technique = e.target.checked))} />
            Technique change on this group
          </label>
        </Card>

        <Card>
          <h3>Screenshot</h3>
          {img ? <img className="shot-img" src={img} alt="ShotMarker screenshot" /> : <p className="small muted">No image stored for this group.</p>}
          <p className="small muted" style={{ marginBottom: 0 }}>
            Read {cap.readBy === 'typed' ? 'from typed values' : cap.readBy === 'example' ? 'from the example data' : 'by the screenshot reader'}
            {s.s.hand ? ` · written: “${s.s.hand}”` : ''}
            {s.s.score ? ` · score ${s.s.score}` : ''}
          </p>
        </Card>
        {pager}
      </main>
    </>
  );
}
