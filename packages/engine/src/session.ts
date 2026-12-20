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

export interface SessionResult {
  engineVersion: string;
  assignment: Pick<Assignment, 'clusters' | 'extra' | 'droppedPins' | 'how'>;
  stats: SessionStats;
  groups: GroupResult[];
  blanks: BlankResult[];
  ladder: Ladder | null;
  /** Rounds fired this session: groups, placeholders and stray readings. */
  rounds: number;
}

/** The whole analysis of one session from its raw inputs and overrides. */
export function analyseSession(input: SessionInput): SessionResult {
  const unit = input.unit ?? 'MOA';
  const a = assign(input.strings, input.reads, input.blanks ?? []);
  const stats = analyse(a.strings, {
    distanceYd: input.distanceYd,
    vDownrange: input.vDownrange,
    inclinationDeg: input.inclinationDeg,
  });
  const dialMap = dials(a.strings, input.priorDial ?? null);
  const labels = a.strings.map((x) => groupLabel(x.s));
  const groups: GroupResult[] = stats.strings.map((sr, i) => {
    const s: StringInput = sr.s;
    const counted = autoShots(s, sr.reads);
    const typed = s.overrides?.shots;
    const shots = typed != null ? +typed : counted;
    const dial = dialMap.get(s.id) as DialState;
    const label = labels[i];
    return {
      id: s.id,
      label,
      stats: sr,
      expected: expectGroup(stats, sr),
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
    stats,
    groups,
    blanks,
    ladder: ladder(stats),
    rounds,
  };
}
