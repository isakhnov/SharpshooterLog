import { useState, type DragEvent } from 'react';
import { combineDope, type BlankResult, type GroupResult, type LoadResult, type Unit } from '@sharpshooterlog/engine';
import { loadDiffersFromZero, suppressorDiffersFromZero, zeroAt, zeroKey, type Ammo } from '@sharpshooterlog/model';
import { cardAt, fromMoa } from '../lib/dope';
import { saveGroup, saveSession, useSession } from '../lib/useSession';
import { all, allDerived, newId, remove } from '../store/db';
import type { DopeCard as DopeCardRec, LocalGroup, LocalSession } from '../store/types';
import { DialLine, TypedRead } from '../ui/dial';
import { GroupSetup, type Carried } from '../ui/GroupSetup';
import { readerAvailable, useReading, useReadingSet } from '../lib/reader';
import { addFiles, readGroups } from '../lib/capture';
import { priorDialFor } from '../lib/input';
import { Thumb } from '../ui/files';
import { Card, ConfirmButton, Header, NumIn, Select, TextIn, Tile, f2, go, hhmm, up, useLive } from '../ui/kit';

const span = (a?: string, b?: string) => {
  const x = (a ?? '').slice(0, 5);
  const y = (b ?? '').slice(0, 5);
  return x === y ? x : `${x}–${y}`;
};

type Item =
  | { kind: 'group'; t: number; g: GroupResult; cap: LocalGroup }
  | { kind: 'blank'; t: number; b: BlankResult }
  | { kind: 'unread'; t: number; cap: LocalGroup };

const pct = (st: LoadResult['stats']) =>
  st.kUse != null && st.csd ? Math.round((100 * (st.kUse * st.csd) ** 2) / ((st.kUse * st.csd) ** 2 + (st.oUse ?? 0) ** 2)) : null;

/** Velocity, the velocity/vertical split and the ladder for the groups of one load. */
function LoadCard({ L, name, several }: { L: LoadResult; name: string; several: boolean }) {
  const st = L.stats;
  const p = pct(st);
  return (
    <Card>
      <h3>{several ? name : 'What would tighten it'}</h3>
      <p className="small muted" style={{ marginTop: 0 }}>
        {L.groupIds.length} group{L.groupIds.length > 1 ? 's' : ''}
        {st.cm ? ` · ${Math.round(st.cm)} fps, SD ${f2(st.csd, 1)} clean` : st.n ? '' : ' · no velocity readings'}
        {p != null ? ` · ${p}% of the vertical from speed (slope from ${st.kSrc})` : ''}
      </p>
      {L.ladder ? (
        <>
          <p className="small muted">Chance of a five-shot group under 0.5 MOA; each line keeps the changes above it.</p>
          <table>
            <tbody>
              {L.ladder.lines.map((l) => (
                <tr key={l.label}>
                  <td>
                    {l.label}
                    <div className="small muted">{l.sub}</div>
                  </td>
                  <td className="r">
                    <strong>{Math.round(l.p * 100)}%</strong>
                    <div className="small muted">median {f2(l.med)}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {L.ladder.ammoNote && <p className="small muted">{L.ladder.ammoNote}</p>}
        </>
      ) : (
        <p className="small muted" style={{ marginBottom: 0 }}>Needs Xero readings matched to holes for this load.</p>
      )}
    </Card>
  );
}

/** Each group's trued elevation, and the mean per load: dope belongs to a load. */
/**
 * Elevation check. Your dope is the dial your card gives for a distance and the day's air. Each group
 * here shows what you dialled, where the group centred, and so the dial that would have centred it.
 * Their mean is today's measured elevation, set against the dope card for the same rifle, zero and load.
 */
function ElevationCheck({
  groups,
  unit,
  names,
  distanceYd,
  cardFor,
  cond,
  onOpen,
}: {
  groups: GroupResult[];
  unit: Unit;
  names: (id: string | null) => string;
  distanceYd: number;
  cardFor: (load: string | null) => DopeCardRec | undefined;
  cond: LocalSession['conditions'];
  onOpen: (g: GroupResult) => void;
}) {
  const loads = [...new Set(groups.map((g) => g.load))];
  const air = [cond?.tempF != null && `${Math.round(cond.tempF)}°F`, cond?.pressureInHg != null && `${cond.pressureInHg.toFixed(2)} inHg`, cond?.altitudeFt != null && `${Math.round(cond.altitudeFt)} ft`]
    .filter(Boolean)
    .join(' · ');
  return (
    <Card>
      <h3>Elevation check, {distanceYd} yd</h3>
      <p className="small muted" style={{ marginTop: 0 }}>
        Your dope is the dial from your card for this distance and the day's air. This checks it: what was dialled, where the group landed against the aim, and the right dial, the one that would have centred it.
      </p>
      <table>
        <thead>
          <tr className="small muted">
            <td>Group</td>
            <td className="r">Dialled</td>
            <td className="r">Landed</td>
            <td className="r">Right dial</td>
          </tr>
        </thead>
        <tbody>
          {loads.map((ld) => {
            const gs = groups.filter((g) => g.load === ld);
            const m = combineDope(gs.map((g) => g.dope!.elevation));
            const card = cardFor(ld);
            const cardVal = card ? cardAt(card, distanceYd) : null;
            const cardDial = cardVal != null ? fromMoa(cardVal, unit) : null;
            return [
              loads.length > 1 && (
                <tr key={'h' + ld}>
                  <td colSpan={4} className="small muted" style={{ paddingTop: 10 }}>
                    {names(ld)}
                  </td>
                </tr>
              ),
              ...gs.map((g) => (
                <tr key={g.id} className="tap" onClick={() => onOpen(g)}>
                  <td>
                    <strong>{g.label || '–'}</strong>
                  </td>
                  <td className="r nowrap">{g.dial.e != null ? f2(g.dial.e) : '–'}</td>
                  <td className="r nowrap">{up(g.dope!.centreUp)}</td>
                  <td className="r nowrap">
                    {up(g.dope!.elevation)}
                    {g.dope!.se != null && <div className="small muted">± {f2(g.dope!.se)}</div>}
                  </td>
                </tr>
              )),
              m && (
                <tr key={'m' + ld}>
                  <td colSpan={3}>
                    <strong>Today, mean of {m.n}</strong>
                  </td>
                  <td className="r nowrap">
                    <strong className="accent">{up(m.mean)}</strong>
                    <div className="small muted">
                      {m.se != null && `± ${f2(m.se)} `}
                      {unit}
                    </div>
                  </td>
                </tr>
              ),
              m && (
                <tr key={'c' + ld}>
                  <td colSpan={3} className="small">
                    {cardDial != null ? (
                      <>Dope card{card!.inputs.tempF != null ? ` (${Math.round(card!.inputs.tempF)}°F)` : ''}</>
                    ) : (
                      <span className="muted">No stored dope card for this load and zero</span>
                    )}
                  </td>
                  <td className="r small">
                    {cardDial != null && (
                      <>
                        {up(cardDial)} · today {Math.abs(m.mean - cardDial) < 0.05 ? 'matches' : `${up(m.mean - cardDial)} of it`}
                      </>
                    )}
                  </td>
                </tr>
              ),
            ];
          })}
        </tbody>
      </table>
      <p className="small muted" style={{ marginBottom: 0 }}>
        {air ? `Air today: ${air}. ` : 'No temperature or pressure for today: add them below, as the card depends on them. '}
        Each day's value is kept against the rifle's zero and load and trues the dope card on the Dope tab. Wind is a hold, never dope.
      </p>
    </Card>
  );
}

export function Session({ id }: { id: string }) {
  const { view, data, busy, error } = useSession(id);
  const ammo = useLive(() => all('ammo')) ?? [];
  const cards = useLive(() => all('cards')) ?? [];
  const derivedAll = useLive(() => allDerived()) ?? [];
  const [msg, setMsg] = useState('');
  const [drag, setDrag] = useState(false);
  const [typing, setTyping] = useState<string | null>(null);
  const reading = useReadingSet();
  if (view === null) return <Header title="Session not found" back="" />;
  if (!view) return null;
  const { sess, rifle, scope, parts } = view;
  const unit = scope?.unit ?? null;
  const R = data?.result;
  const differs = rifle ? suppressorDiffersFromZero(rifle, sess.suppressorId) : false;

  const items: Item[] = [];
  if (R) {
    for (const g of R.groups) {
      const cap = sess.groups.find((c) => c.id === g.id) as LocalGroup;
      const t = g.stats.s.t ?? g.stats.reads[g.stats.reads.length - 1]?.t ?? -1;
      items.push({ kind: 'group', t, g, cap });
    }
    for (const b of R.blanks) items.push({ kind: 'blank', t: b.t ?? Infinity, b });
    items.sort((a, b) => a.t - b.t);
  }
  for (const cap of sess.groups.filter((g) => !g.read)) items.push({ kind: 'unread', t: Infinity, cap });
  // A waiting group carries the dial from the last group before it (read ones by time, then waiting ones in order).
  const carriedFor = new Map<string, Carried | null>();
  {
    const read = [...(R?.groups ?? [])].filter((g) => g.dial.e != null).sort((a, b) => (a.stats.s.t ?? 0) - (b.stats.s.t ?? 0)).pop();
    const prior = priorDialFor(sess, derivedAll, zeroKey(rifle ? zeroAt(rifle, sess.date) : null));
    let run: Carried | null = read ? { e: read.dial.e!, src: read.label || 'the last group' } : prior ? { e: prior.e, src: prior.src } : null;
    sess.groups
      .filter((g) => !g.read)
      .forEach((g, i) => {
        carriedFor.set(g.id, run);
        if (g.overrides.dialE != null) run = { e: g.overrides.dialE, src: `waiting screenshot ${i + 1}` };
      });
  }
  const cardDialFor = (load: string | null) => {
    const c = cards.find((x) => x.rifleId === sess.rifleId && x.ammoId === load && x.zeroKey === zeroKey(rifle ? zeroAt(rifle, sess.date) : null));
    const v = c ? cardAt(c, sess.distanceYd) : null;
    return v != null ? fromMoa(v, unit) : null;
  };

  const nameOf = (aid: string | null) => ammo.find((a: Ammo) => a.id === aid)?.name ?? 'Load not set';
  const several = (R?.loads.length ?? 0) > 1;
  const one = !several ? R?.loads[0] : undefined;
  const st = one?.stats;
  const best = R?.groups.length ? R.groups.reduce((b, g) => (g.stats.size < b.stats.size ? g : b)) : null;
  const day = !several ? combineDope(R?.groups.filter((g) => unit && g.dope).map((g) => g.dope!.elevation) ?? []) : null;
  const zero = rifle ? zeroAt(rifle, sess.date) : null;
  const zk = zeroKey(zero);
  const usedLoads = [...new Set([sess.ammoId, ...(R?.groups.map((g) => g.load) ?? [])].filter((x): x is string => !!x))];
  const offZero = usedLoads.filter((l) => loadDiffersFromZero(zero, l));
  const take = async (files: FileList | null) => files?.length && setMsg(await addFiles(sess, [...files]));
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    take(e.dataTransfer.files);
  };

  const blankShots = (b: BlankResult, v: number | null) =>
    saveSession(sess, (c) => {
      const o = c.blanks.find((x) => x.id === b.id);
      if (o) o.shots = v;
      else c.blanks.push({ id: b.id, key: b.key, shots: v });
    });
  const blankLoad = (b: BlankResult, v: string | null) =>
    saveSession(sess, (c) => {
      const o = c.blanks.find((x) => x.id === b.id);
      if (o) o.load = v;
      else c.blanks.push({ id: b.id, key: b.key, load: v });
    });
  const blankNote = (b: BlankResult, v: string) =>
    saveSession(sess, (c) => {
      const o = c.blanks.find((x) => x.id === b.id);
      if (o) o.note = v;
      else c.blanks.push({ id: b.id, key: b.key, note: v });
    });

  return (
    <>
      <Header
        title={`${sess.date} · ${sess.distanceYd} yd`}
        back=""
        sub={
          <>
            {rifle?.name ?? 'Rifle not in the library'} · {view.ammo?.name ?? 'no load set'}
            {busy && ' · analysing…'}
          </>
        }
      />
      <main onDragOver={(e) => (e.preventDefault(), setDrag(true))} onDragLeave={() => setDrag(false)} onDrop={onDrop}>
        {differs && (
          <Card tone="warn" className="span">
            <span className="small">
              Shot with {parts.find((p) => p.id === sess.suppressorId)?.name ?? 'no suppressor'}, not the zero suppressor. Point of
              impact may differ: compare this session's dope with care.
            </span>
          </Card>
        )}
        {scope && !unit && (
          <Card tone="warn" className="span">
            <span className="small">
              {scope.name} has no MOA or mil set, so groups are measured but no dope is recorded.{' '}
              <a href={'#/part/' + scope.id}>Set the scope's unit</a>
            </span>
          </Card>
        )}
        {rifle && zero && !zero.ammoId && (
          <Card tone="warn" className="span">
            <span className="small">
              The load {rifle.name} was zeroed with isn't set, so its dope can't be tied to a load.{' '}
              <a href={'#/rifle/' + rifle.id}>Set the zero load</a>
            </span>
          </Card>
        )}
        {rifle &&
          offZero.map((l) => (
            <Card key={l} tone="warn" className="span">
              <span className="small">
                {nameOf(l)} is not the load the rifle is zeroed with ({nameOf(zero?.ammoId ?? null)}). Its dope is kept apart, as{' '}
                {nameOf(l)} on this zero. <a href={`#/change/${rifle.id}/${l}`}>Plan the dial for it</a>
              </span>
            </Card>
          ))}
        {error && (
          <Card tone="warn" className="span">
            <span className="small">The analysis stopped: {error}</span>
          </Card>
        )}

        {R && (
          <div className="tiles span">
            <Tile label="Groups" value={R.groups.length + R.blanks.length} sub={R.blanks.length ? `${R.blanks.length} with no screenshot` : 'with screenshots'} />
            <Tile label="Rounds" value={R.rounds} sub="on every part fired" />
            {best ? (
              <Tile label="Best group" value={f2(best.stats.size)} sub={`MOA · ${best.label || 'unnumbered'}${best.stats.holes.length ? `, ${best.stats.holes.length} shots` : ''}`} />
            ) : (
              <Tile label="Best group" value="–" sub="MOA" />
            )}
            <Tile label="Average group" value={f2(R.groups.length ? R.groups.reduce((t, g) => t + g.stats.size, 0) / R.groups.length : null)} sub={`MOA · ${R.groups.length} group${R.groups.length === 1 ? '' : 's'}`} />
            {several ? (
              <>
                <Tile label="Loads" value={R.loads.length} sub="velocity and dope per load, below" />
                {R.loads.slice(0, 2).map((L) => (
                  <Tile key={L.load ?? 'none'} label={nameOf(L.load)} value={L.stats.cm ? Math.round(L.stats.cm) : '–'} sub={L.stats.csd ? `fps · SD ${f2(L.stats.csd, 1)}` : 'fps'} />
                ))}
              </>
            ) : (
              <>
                <Tile label="Velocity" value={st?.cm ? Math.round(st.cm) : st?.sm ? Math.round(st.sm) : '–'} sub={st?.csd ? `SD ${f2(st.csd, 1)} fps clean` : 'fps'} />
                <Tile
                  label="Right dial, today"
                  value={day ? up(day.mean) : '–'}
                  sub={day ? `${day.se != null ? `± ${f2(day.se)} ` : ''}${unit} · ${day.n} group${day.n > 1 ? 's' : ''}` : unit ? 'dial not set' : 'scope unit not set'}
                />
                <Tile label="Vertical from speed" value={st && pct(st) != null ? `${pct(st)}%` : '–'} sub={st?.kSrc ? `slope from ${st.kSrc}` : 'needs readings matched to holes'} />
              </>
            )}
          </div>
        )}

        <div className="span" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2>Groups</h2>
          {!items.length && !busy && (
            <Card tone="quiet">
              <p className="small muted" style={{ margin: 0 }}>
                Add ShotMarker screenshots and the Xero CSV. Groups are matched to chrono strings by time and by the numbers written on
                the screenshots.
              </p>
            </Card>
          )}
          {items.map((it) => {
            if (it.kind === 'group') {
              const { g, cap } = it;
              const counted = g.shotsCounted;
              return (
                <Card key={g.id} onClick={() => go(`session/${sess.id}/group/${g.id}`)}>
                  <div className="row">
                    {cap.screenshotId && <Thumb id={cap.screenshotId} />}
                    <div className="grow">
                      <div className="between">
                        <span className="label">
                          {g.label || 'No number'}
                          {g.duplicateLabel && <span className="pill brick" style={{ marginLeft: 6 }}>number used twice</span>}
                          {(several || (g.load ?? null) !== (sess.ammoId ?? null)) && (
                            <span className="pill" style={{ marginLeft: 6 }}>
                              {nameOf(g.load)}
                            </span>
                          )}
                        </span>
                        <span className="big num">
                          {f2(g.stats.size)} <span className="small muted">MOA</span>
                        </span>
                      </div>
                      <div className="between small muted">
                        <span>
                          {hhmm(g.stats.s.t) || 'no time'} · {g.shots} shots
                          {g.stats.s.overrides?.shots != null ? ' (typed)' : ''}
                          {counted.shotMarker > 0 && counted.xero !== counted.shotMarker && ` · Xero ${counted.xero} / ShotMarker ${counted.shotMarker}`}
                        </span>
                        {g.expected && (
                          <span className={`pill ${g.expected.verdict === 'worse' ? 'brick' : g.expected.verdict === 'better' ? 'green' : ''}`}>
                            {g.expected.verdict}
                          </span>
                        )}
                      </div>
                      <DialLine g={g} unit={unit} />
                    </div>
                  </div>
                </Card>
              );
            }
            if (it.kind === 'blank') {
              const { b } = it;
              return (
                <Card key={b.id} tone="quiet">
                  <div className="between">
                    <span className="label">No screenshot</span>
                    <span className="small muted">
                      {b.manual ? 'added by hand' : `chrono ${span(b.reads[0]?.tt, b.reads[b.reads.length - 1]?.tt)}`}
                    </span>
                  </div>
                  <p className="small muted" style={{ margin: '4px 0 8px' }}>
                    {b.manual
                      ? 'A group with no screenshot and no chrono readings. Its shots count toward the rounds.'
                      : `${b.reads.length} readings with no screenshot. The shots count toward the rounds on the rifle.`}
                  </p>
                  <div className="grid2">
                    <NumIn label="Shots" value={b.shots} onCommit={(v) => blankShots(b, v)} hint={b.manual ? undefined : `${b.reads.length} on the Xero`} />
                    <TextIn label="Note" value={b.note} onCommit={(v) => blankNote(b, v)} />
                  </div>
                  <GroupSetup load={b.load} sessionLoad={sess.ammoId} ammo={ammo} onLoad={(v) => blankLoad(b, v)} />
                  {b.manual && (
                    <button className="btn ghost small" onClick={() => saveSession(sess, (c) => (c.blanks = c.blanks.filter((x) => x.id !== b.id)))}>
                      Remove
                    </button>
                  )}
                </Card>
              );
            }
            const { cap } = it;
            return (
              <Card key={cap.id} tone="warn">
                <div className="row">
                  <Thumb id={cap.screenshotId} />
                  <div className="grow">
                    <ReadStatus cap={cap} />
                    {typing !== cap.id && (
                      <div className="btns">
                        <button className="btn small" onClick={() => setTyping(cap.id)}>
                          {cap.reading?.draft ? 'Check values' : 'Type values'}
                        </button>
                        {readerAvailable && !reading.has(cap.id) && (
                          <button className="btn small" onClick={() => void readGroups(sess.id, [cap.id])}>
                            {cap.reading ? 'Read again' : 'Read'}
                          </button>
                        )}
                        <ConfirmButton
                          label="Remove"
                          ask="Remove this screenshot from the session?"
                          onConfirm={() => saveSession(sess, (c) => (c.groups = c.groups.filter((g) => g.id !== cap.id)))}
                        />
                      </div>
                    )}
                  </div>
                </div>
                <GroupSetup
                  load={cap.ammoId}
                  sessionLoad={sess.ammoId}
                  ammo={ammo}
                  onLoad={(v) => saveGroup(sess, cap.id, (g) => (g.ammoId = v))}
                  dial={cap.overrides.dialE ?? null}
                  carried={carriedFor.get(cap.id)}
                  cardDial={cardDialFor(cap.ammoId || sess.ammoId)}
                  unit={unit}
                  click={scope?.click}
                  onDial={(v) => saveGroup(sess, cap.id, (g) => (g.overrides.dialE = v))}
                />
                {typing === cap.id && (
                  <TypedRead
                    initial={cap.reading?.draft}
                    onCancel={() => setTyping(null)}
                    onSave={(r) => {
                      setTyping(null);
                      saveGroup(sess, cap.id, (g) => {
                        g.read = r;
                        // Checked by hand: the values are what was typed, the holes the reader's.
                        g.readBy = 'typed';
                      });
                    }}
                  />
                )}
              </Card>
            );
          })}

          <div className={`drop compact ${drag ? 'on' : ''}`}>
            <div className="compact-add">
              <label className="btn primary small">
                + Screenshots or Xero CSV
                <input type="file" multiple accept="image/*,.csv,text/csv" hidden onChange={(e) => (take(e.target.files), (e.target.value = ''))} />
              </label>
              <button className="btn small" onClick={() => saveSession(sess, (c) => c.blanks.push({ id: newId('blank'), manual: true, shots: 5 }))}>
                + Group with no screenshot
              </button>
            </div>
            <div className="small" style={{ marginTop: 6 }}>{msg || 'Or drop files here.'}</div>
          </div>
        </div>

        {unit && R && R.groups.some((g) => g.dope) && (
          <ElevationCheck
            groups={R.groups.filter((g) => g.dope)}
            cardFor={(ld) => cards.find((c) => c.rifleId === sess.rifleId && c.ammoId === ld && c.zeroKey === zk)}
            cond={sess.conditions}
            unit={unit}
            names={nameOf}
            distanceYd={sess.distanceYd}
            onOpen={(g) => go(`session/${sess.id}/group/${g.id}`)}
          />
        )}

        {R?.loads.map((L) => <LoadCard key={L.load ?? 'none'} L={L} name={nameOf(L.load)} several={several} />)}

        <Card>
          <h3>Session</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="grid2">
              <NumIn label="Distance, yd" value={sess.distanceYd} onCommit={(v) => v && saveSession(sess, (c) => (c.distanceYd = v))} />
              <NumIn
                label="Downrange speed, fps"
                value={sess.vDownrange}
                placeholder="from the screenshots"
                hint={!sess.vDownrange ? 'blank: each load from its screenshots' : undefined}
                onCommit={(v) => saveSession(sess, (c) => (c.vDownrange = v))}
              />
            </div>
            <Select
              label="Load (every group, unless the group names another)"
              value={sess.ammoId}
              options={[{ value: '', label: 'Not set' }, ...ammo.map((a) => ({ value: a.id, label: a.name }))]}
              onChange={(v) => saveSession(sess, (c) => (c.ammoId = v))}
            />
            <Select
              label="Suppressor"
              value={sess.suppressorId}
              options={[{ value: '', label: 'None' }, ...parts.filter((p) => p.kind === 'suppressor').map((p) => ({ value: p.id, label: p.name }))]}
              onChange={(v) => saveSession(sess, (c) => (c.suppressorId = v))}
            />
            <TextIn label="Notes" multiline value={sess.notes} onCommit={(v) => saveSession(sess, (c) => (c.notes = v))} />
            <p className="small muted" style={{ margin: 0 }}>
              {sess.reads.length} Xero readings{sess.xeroFiles.length ? ` from ${sess.xeroFiles.length} file(s)` : ''}
              {R?.assignment.how && ` · ${R.assignment.how}`}
              {R && R.assignment.extra.length > 0 && ` · ${R.assignment.extra.length} stray reading(s) counted`}
              {R && ` · engine ${R.engineVersion}`}
            </p>
            <div>
              <ConfirmButton
                label="Delete session"
                ask="Delete this session? Its files stay stored."
                onConfirm={async () => {
                  await remove('sessions', sess.id);
                  go('');
                }}
              />
            </div>
          </div>
        </Card>
      </main>
    </>
  );
}

/** What happened to a waiting screenshot: being read, read with checks to look at, or not read yet. */
function ReadStatus({ cap }: { cap: LocalGroup }) {
  const busy = useReading(cap.id);
  if (busy)
    return (
      <>
        <span className="label">Reading the screenshot…</span>
        <p className="small muted" style={{ margin: '2px 0 6px' }}>
          On the phone, no signal needed. A few seconds.
        </p>
      </>
    );
  const r = cap.reading;
  if (r?.flags.length)
    return (
      <>
        <span className="label">Read, with {r.flags.length === 1 ? 'one thing' : `${r.flags.length} things`} to check</span>
        <ul className="small" style={{ margin: '2px 0 6px', paddingLeft: 18 }}>
          {r.flags.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      </>
    );
  return (
    <>
      <span className="label">Waiting to be read</span>
      <p className="small" style={{ margin: '2px 0 6px' }}>
        {readerAvailable
          ? 'Not read yet. Set the load and the dial now if you like.'
          : 'Set the load and the dial now; type the values printed on the screenshot (the try-out has no reader).'}
      </p>
    </>
  );
}
