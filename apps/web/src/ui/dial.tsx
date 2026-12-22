import type { GroupResult, ScreenRead, Unit } from '@sharpshooterlog/engine';
import { useState } from 'react';
import { NumIn, Src, TextIn, f2, lr, up } from './kit';

/** Where the elevation came from, in a word or two: typed, written, carried from #4. */
export const eSource = (g: GroupResult) =>
  g.dial.eSrc === 'carried'
    ? `carried from ${g.dial.carriedFrom || 'the group before'}`
    : g.dial.eSrc === 'written on the screenshot'
      ? 'written'
      : g.dial.eSrc;
const wSource = (g: GroupResult) => (g.dial.wSrc === 'written on the screenshot' ? 'written' : g.dial.wSrc);

/** "12.75 up · typed · no hold → right dial 12.86 up ± 0.11". Elevation is dialled; wind is a hold. */
export function DialLine({ g, unit }: { g: GroupResult; unit: Unit | null }) {
  return (
    <div className="dial-line">
      {g.dial.e == null ? (
        <span className="muted">Elevation not set</span>
      ) : (
        <>
          <strong>{up(g.dial.e)}</strong> <Src>{eSource(g)}</Src>
        </>
      )}
      {' · '}
      {g.dial.w == null ? (
        <span className="muted">no hold</span>
      ) : (
        <>
          hold {lr(g.dial.w)} <Src>{wSource(g)}</Src>
        </>
      )}
      {unit && g.dope && (
        <div>
          → right dial <strong className="accent">{up(g.dope.elevation)}</strong>
          {g.dope.se != null && <> ± {f2(g.dope.se)}</>}
        </div>
      )}
    </div>
  );
}

type Draft = Partial<Record<keyof ScreenRead, string>>;
const FIELDS: [keyof ScreenRead, string][] = [
  ['x_moa', 'X centre (R +)'],
  ['y_moa', 'Y centre (up +)'],
  ['size_moa', 'Size'],
  ['width_moa', 'Width'],
  ['height_moa', 'Height'],
  ['xsd_moa', 'X SD'],
  ['ysd_moa', 'Y SD'],
  ['v_fps', 'Velocity, fps'],
];

/**
 * Type the values printed on a ShotMarker screenshot, or check and complete what the phone's reader
 * got (`initial`, whose holes are kept). What is saved is stored as the read, like any other raw input.
 */
export function TypedRead({ onSave, onCancel, initial }: { onSave: (r: ScreenRead) => void; onCancel: () => void; initial?: ScreenRead | null }) {
  const [d, setD] = useState<Draft>(() =>
    Object.fromEntries(
      (['time', 'handwritten', ...FIELDS.map(([k]) => k)] as (keyof ScreenRead)[])
        .filter((k) => initial?.[k] != null && initial[k] !== '')
        .map((k) => [k, String(initial![k])]),
    ),
  );
  const set = (k: keyof ScreenRead) => (v: number | string | null) => setD({ ...d, [k]: v == null ? '' : String(v) });
  const n = (k: keyof ScreenRead) => (d[k] != null && d[k] !== '' ? Number(d[k]) : null);
  const ok = n('y_moa') != null && n('size_moa') != null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
      <div className="grid2">
        <TextIn label="Time on the screenshot" placeholder="11:24" value={d.time} onCommit={set('time')} />
        <TextIn label="Written on it" placeholder="#7 12 3/4 x 1/2 L" value={d.handwritten} onCommit={set('handwritten')} />
      </div>
      <div className="grid2">
        {FIELDS.map(([k, label]) => (
          <NumIn key={k} label={`${label}${k.endsWith('moa') ? ', MOA' : ''}`} value={n(k)} onCommit={set(k)} />
        ))}
      </div>
      <div className="btns">
        <button
          className="btn primary small"
          disabled={!ok}
          onClick={() =>
            onSave({
              ...initial,
              time: d.time || null,
              handwritten: d.handwritten || null,
              ...Object.fromEntries(FIELDS.map(([k]) => [k, n(k)])),
            })
          }
        >
          Save values
        </button>
        <button className="btn small" onClick={onCancel}>
          Cancel
        </button>
        {!ok && <span className="small muted">Y centre and size are needed.</span>}
      </div>
    </div>
  );
}
