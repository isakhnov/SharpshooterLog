import type { Unit } from '@sharpshooterlog/engine';
import type { Ammo } from '../store/types';
import { NumIn, Select, f2 } from './kit';

export interface Carried {
  e: number;
  src: string;
}

/**
 * What you set when you add a group: the load it was fired with and the elevation dialled. The dial
 * carries from the group before unless you change it; ± steps one click, and the dope card's value
 * for the distance is one tap away. Wind stays a hold, set on the group.
 */
export function GroupSetup({
  load,
  sessionLoad,
  ammo,
  onLoad,
  dial,
  carried,
  cardDial,
  unit,
  click,
  onDial,
}: {
  load: string | null | undefined;
  sessionLoad: string | null;
  ammo: Ammo[];
  onLoad: (id: string | null) => void;
  /** Leave out for a group with no screenshot: it has no centre, so no dial to record. */
  dial?: number | null;
  carried?: Carried | null;
  cardDial?: number | null;
  unit?: Unit | null;
  click?: number | null;
  onDial?: (v: number | null) => void;
}) {
  const name = (id: string | null) => ammo.find((a) => a.id === id)?.name ?? 'not set';
  const step = click ?? (unit === 'mil' ? 0.1 : 0.25);
  const now = dial ?? carried?.e ?? null;
  const nudge = (d: number) => onDial?.(Math.round(((now ?? 0) + d) * 1000) / 1000);
  return (
    <div className="grid2" style={{ marginTop: 8 }}>
      <Select
        label="Load"
        value={load || ''}
        options={[{ value: '', label: `Session's: ${name(sessionLoad)}` }, ...ammo.filter((a) => a.id !== sessionLoad).map((a) => ({ value: a.id, label: a.name }))]}
        onChange={(v) => onLoad(v || null)}
      />
      {onDial && (
        <div>
          <NumIn
            label={`Elevation dialled${unit ? `, ${unit}` : ''}`}
            value={dial ?? null}
            placeholder={carried ? String(carried.e) : 'not set'}
            hint={dial != null ? 'changed here: later groups carry it' : carried ? `carried from ${carried.src}` : '12 3/4 or 12.75'}
            onCommit={onDial}
          />
          <div className="btns" style={{ marginTop: 4 }}>
            <button className="btn small" disabled={now == null} onClick={() => nudge(-step)} aria-label="One click down">
              −{f2(step, step < 0.1 ? 3 : 2).replace(/0$/, '')}
            </button>
            <button className="btn small" disabled={now == null} onClick={() => nudge(step)} aria-label="One click up">
              +{f2(step, step < 0.1 ? 3 : 2).replace(/0$/, '')}
            </button>
            {cardDial != null && Math.abs(cardDial - (now ?? Infinity)) > 0.001 && (
              <button className="btn small" onClick={() => onDial(Math.round(cardDial / step) * step)}>
                Dope card {f2(Math.round(cardDial / step) * step)}
              </button>
            )}
            {dial != null && carried && (
              <button className="btn ghost small" onClick={() => onDial(null)}>
                Keep {carried.e}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
