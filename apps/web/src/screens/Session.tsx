import { useState, type DragEvent } from 'react';
import { combineDope, parseXero, type BlankResult, type GroupResult } from '@sharpshooterlog/engine';
import { suppressorDiffersFromZero } from '@sharpshooterlog/model';
import { saveGroup, saveSession, useSession } from '../lib/useSession';
import { addFile, all, newId, remove } from '../store/db';
import type { LocalGroup, LocalSession } from '../store/types';
import { DialLine, TypedRead, eSource } from '../ui/dial';
import { Thumb } from '../ui/files';
import { Card, Header, NumIn, Select, TextIn, Tile, f2, go, hhmm, up, useLive } from '../ui/kit';

const span = (a?: string, b?: string) => {
  const x = (a ?? '').slice(0, 5);
  const y = (b ?? '').slice(0, 5);
  return x === y ? x : `${x}–${y}`;
};

type Item =
  | { kind: 'group'; t: number; g: GroupResult; cap: LocalGroup }
  | { kind: 'blank'; t: number; b: BlankResult }
  | { kind: 'unread'; t: number; cap: LocalGroup };

/** Add screenshots and Xero files. Screenshots wait to be read; Xero readings merge into the session. */
async function addFiles(sess: LocalSession, files: File[]): Promise<string> {
  const msgs: string[] = [];
  const newGroups: LocalGroup[] = [];
  let reads = sess.reads.slice();
  const xeroFiles = sess.xeroFiles.slice();
  for (const f of files) {
    if (f.type.startsWith('image/')) {
      const stored = await addFile(f);
      if (sess.groups.some((g) => g.screenshotId === stored.id) || newGroups.some((g) => g.screenshotId === stored.id)) {
        msgs.push(`${f.name} is already in this session.`);
        continue;
      }
      newGroups.push({ id: newId('g'), screenshotId: stored.id, read: null, readBy: null, overrides: {} });
    } else if (/\.csv$/i.test(f.name) || f.type.includes('csv') || f.type === 'text/plain') {
      try {
        const got = parseXero(await f.text());
        const stored = await addFile(f);
        if (!xeroFiles.includes(stored.id)) xeroFiles.push(stored.id);
        const seen = new Set(reads.map((r) => `${r.tt}|${r.v}`));
        const add = got.filter((r) => !seen.has(`${r.tt}|${r.v}`));
        const base = reads.length;
        reads = [...reads, ...add.map((r, i) => ({ ...r, n: base + i + 1 }))];
        msgs.push(`${f.name}: ${add.length} readings added${got.length > add.length ? `, ${got.length - add.length} already here` : ''}.`);
      } catch (e) {
        msgs.push(`${f.name}: not a Xero file (${(e as Error).message}).`);
      }
    } else msgs.push(`${f.name}: not a screenshot or a Xero CSV.`);
  }
  await saveSession(sess, (c) => {
    c.groups.push(...newGroups);
    c.reads = reads;
    c.xeroFiles = xeroFiles;
  });
  if (newGroups.length) msgs.unshift(`${newGroups.length} screenshot(s) added.`);
  return msgs.join(' ');
}

export function Session({ id }: { id: string }) {
  const { view, data, busy, error } = useSession(id);
  const ammo = useLive(() => all('ammo')) ?? [];
  const [msg, setMsg] = useState('');
  const [drag, setDrag] = useState(false);
  const [typing, setTyping] = useState<string | null>(null);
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

  const dopeVals = R?.groups.filter((g) => unit && g.dope).map((g) => g.dope!.elevation) ?? [];
  const day = combineDope(dopeVals);
  const st = R?.stats;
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
        {error && (
          <Card tone="warn" className="span">
            <span className="small">The analysis stopped: {error}</span>
          </Card>
        )}

        {R && st && (
          <div className="tiles span">
            <Tile label="Groups" value={R.groups.length + R.blanks.length} sub={R.blanks.length ? `${R.blanks.length} with no screenshot` : 'with screenshots'} />
            <Tile label="Rounds" value={R.rounds} sub="on every part fired" />
            <Tile label="Velocity" value={st.cm ? Math.round(st.cm) : st.sm ? Math.round(st.sm) : '–'} sub={st.csd ? `SD ${f2(st.csd, 1)} fps clean` : 'fps'} />
            <Tile label="Avg size" value={f2(R.groups.length ? R.groups.reduce((t, g) => t + g.stats.size, 0) / R.groups.length : null)} sub="MOA" />
            <Tile
              label="Elevation dope"
              value={day ? up(day.mean) : '–'}
              sub={day ? `${day.se != null ? `± ${f2(day.se)} ` : ''}${unit} · ${day.n} group${day.n > 1 ? 's' : ''}` : unit ? 'dial not set' : 'scope unit not set'}
            />
            <Tile
              label="Vertical from speed"
              value={st.kUse != null && st.csd ? `${Math.round((100 * (st.kUse * st.csd) ** 2) / ((st.kUse * st.csd) ** 2 + (st.oUse ?? 0) ** 2))}%` : '–'}
              sub={st.kSrc ? `slope from ${st.kSrc}` : 'needs readings matched to holes'}
            />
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
                    <span className="label">Waiting to be read</span>
                    <p className="small" style={{ margin: '2px 0 6px' }}>
                      The screenshot is kept on the phone. Reading it needs the server, which is the next step of Phase 1. Until then,
                      type the values printed on it.
                    </p>
                    {typing !== cap.id && (
                      <div className="btns">
                        <button className="btn small" onClick={() => setTyping(cap.id)}>
                          Type values
                        </button>
                        <button
                          className="btn ghost small"
                          onClick={() => confirm('Remove this screenshot from the session?') && saveSession(sess, (c) => (c.groups = c.groups.filter((g) => g.id !== cap.id)))}
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                {typing === cap.id && (
                  <TypedRead
                    onCancel={() => setTyping(null)}
                    onSave={(r) => {
                      setTyping(null);
                      saveGroup(sess, cap.id, (g) => {
                        g.read = r;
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
          <Card>
            <h3>Dope from this session</h3>
            <table>
              <tbody>
                {R.groups
                  .filter((g) => g.dope)
                  .map((g) => (
                    <tr key={g.id} className="tap" onClick={() => go(`session/${sess.id}/group/${g.id}`)}>
                      <td>
                        <strong>{g.label || '–'}</strong> <span className="small src">{eSource(g)}</span>
                      </td>
                      <td className="r">
                        {up(g.dope!.elevation)}
                        {g.dope!.se != null && <span className="muted"> ± {f2(g.dope!.se)}</span>}
                      </td>
                    </tr>
                  ))}
                {day && (
                  <tr>
                    <td>
                      <strong>Mean, {sess.distanceYd} yd</strong>
                    </td>
                    <td className="r">
                      <strong className="accent">{up(day.mean)}</strong>
                      {day.se != null && <span className="muted"> ± {f2(day.se)}</span>} {unit}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            <p className="small muted" style={{ marginBottom: 0 }}>Elevation dialled minus each group's vertical centre. Wind holds are not dope.</p>
          </Card>
        )}

        {R?.ladder && (
          <Card>
            <h3>What would tighten it</h3>
            <p className="small muted" style={{ marginTop: 0 }}>Chance of a five-shot group under 0.5 MOA; each line keeps the changes above it.</p>
            <table>
              <tbody>
                {R.ladder.lines.map((l) => (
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
            {R.ladder.ammoNote && <p className="small muted">{R.ladder.ammoNote}</p>}
          </Card>
        )}

        <Card>
          <h3>Session</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="grid2">
              <NumIn label="Distance, yd" value={sess.distanceYd} onCommit={(v) => v && saveSession(sess, (c) => (c.distanceYd = v))} />
              <NumIn
                label="Downrange speed, fps"
                value={sess.vDownrange}
                placeholder={data?.input.vDownrange ? String(data.input.vDownrange) : ''}
                hint={!sess.vDownrange && data?.input.vDownrange ? 'from the screenshots' : undefined}
                onCommit={(v) => saveSession(sess, (c) => (c.vDownrange = v))}
              />
            </div>
            <Select
              label="Load"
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
            <button
              className="btn ghost small"
              style={{ alignSelf: 'flex-start' }}
              onClick={async () => {
                if (!confirm('Delete this session from the device? Its files stay stored.')) return;
                await remove('sessions', sess.id);
                go('');
              }}
            >
              Delete session
            </button>
          </div>
        </Card>
      </main>
    </>
  );
}
