import { analyse, expectGroup, ladder, type GroupExpectation, type Ladder, type SessionStats, type StringResult } from './analyse.js';
import { dials, groupDope, type DialState, type GroupDope } from './dope.js';
import { assign, type Assignment, type Blank } from './match.js';
import { groupLabel } from './screen.js';
import type { SessionInput, StringInput, XeroRead } from './types.js';
import { ENGINE_VERSION } from './version.js';

/** Shots counted by the devices: the larger of the Xero readings and the holes. */
export const autoShots = (s: { holes?: unknown[] }, reads: readonly XeroRead[]): number =>
  Math.max(reads.length, (s.holes || []).length);

export interface GroupResult {
  id: string;
  label: string;
  /** The load fired, as given on the string. */
  load: string | null;
  stats: StringResult;
  expected: GroupExpectation | null;
  /** Shots fired: typed, else counted. */
  shots: number;
  shotsCounted: { xero: number; shotMarker: number };
  dial: DialState;
  dope: GroupDope | null;
  /** Another group carries the same number. */
  duplicateLabel: boolean;
}

export interface BlankResult extends Blank {
  shots: number;
}

/** Statistics for the groups of one load: velocities only make sense among the same load. */
export interface LoadResult {
  load: string | null;
  stats: SessionStats;
  ladder: Ladder | null;
  groupIds: string[];
}

export interface SessionResult {
  engineVersion: string;
  assignment: Pick<Assignment, 'clusters' | 'extra' | 'droppedPins' | 'how'>;
  /** One entry per load, in the order each load was first fired. */
  loads: LoadResult[];
  groups: GroupResult[];
  blanks: BlankResult[];
  /** Rounds fired this session: groups, placeholders and stray readings. */
  rounds: number;
}

/** The whole analysis of one session from its raw inputs and overrides. */
export function analyseSession(input: SessionInput): SessionResult {
  const unit = input.unit ?? 'MOA';
  // Chrono readings are matched across the whole session; statistics are then worked out per load.
  const a = assign(input.strings, input.reads, input.blanks ?? []);
  // Downrange speed differs by load: typed for the session, else each load's ShotMarker readings.
  const vtOf = (part: { s: StringInput }[]) => {
    const v = part.map((x) => Number(x.s.panel.vt)).filter((n) => Number.isFinite(n) && n > 0);
    return v.length ? Math.round(v.reduce((t, n) => t + n, 0) / v.length) : null;
  };
  const keys: (string | null)[] = [];
  for (const x of a.strings) if (!keys.includes(x.s.load ?? null)) keys.push(x.s.load ?? null);
  const loads: LoadResult[] = keys.map((k) => {
    const part = a.strings.filter((x) => (x.s.load ?? null) === k);
    const stats = analyse(part, {
      distanceYd: input.distanceYd,
      vDownrange: input.vDownrange ?? vtOf(part),
      inclinationDeg: input.inclinationDeg,
    });
    return { load: k, stats, ladder: ladder(stats), groupIds: part.map((x) => x.s.id) };
  });
  // Elevation stays dialled whatever the load, so it carries across all groups in time order.
  const dialMap = dials(a.strings, input.priorDial ?? null);
  const labels = a.strings.map((x) => groupLabel(x.s));
  const statsOf = new Map<string, { A: SessionStats; sr: StringResult }>();
  for (const L of loads) for (const sr of L.stats.strings) statsOf.set(sr.s.id, { A: L.stats, sr });
  const groups: GroupResult[] = a.strings.map((x, i) => {
    const { A, sr } = statsOf.get(x.s.id)!;
    const s: StringInput = sr.s;
    const counted = autoShots(s, sr.reads);
    const typed = s.overrides?.shots;
    const shots = typed != null ? +typed : counted;
    const dial = dialMap.get(s.id) as DialState;
    const label = labels[i];
    return {
      id: s.id,
      label,
      load: s.load ?? null,
      stats: sr,
      expected: expectGroup(A, sr),
      shots,
      shotsCounted: { xero: sr.reads.length, shotMarker: s.holes.length },
      dial,
      dope: groupDope(s, dial, shots, unit),
      duplicateLabel: !!label && labels.filter((l) => l === label).length > 1,
    };
  });
  const blanks: BlankResult[] = a.blanks.map((b) => ({ ...b, shots: b.shots != null ? +b.shots : b.reads.length }));
  const rounds = groups.reduce((t, g) => t + g.shots, 0) + blanks.reduce((t, b) => t + b.shots, 0) + a.extra.length;
  return {
    engineVersion: ENGINE_VERSION,
    assignment: { clusters: a.clusters, extra: a.extra, droppedPins: a.droppedPins, how: a.how },
    loads,
    groups,
    blanks,
    rounds,
  };
}
