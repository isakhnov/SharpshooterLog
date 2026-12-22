// Turn a captured session into the engine's input. Pure: the same session always gives the same input.
import {
  stringFromRead,
  stringFromScreen,
  type SessionInput,
  type SessionResult,
  type StringInput,
  type Unit,
} from '@sharpshooterlog/engine';
import type { LocalGroup, LocalSession, SessionDerived } from '../store/types';

/** The string the engine sees for a group, or null while its screenshot waits to be read. */
export function groupString(g: LocalGroup, sessionLoad: string | null = null): StringInput | null {
  if (!g.read) return null;
  const s = (g.read.holes?.length ?? 0) >= 2 ? stringFromScreen(g.read, g.id) : stringFromRead(g.read, g.id);
  if (g.holesMoa) s.holes = g.holesMoa.map((h) => ({ ...h }));
  s.note = g.note ?? '';
  s.tech = !!g.technique;
  s.overrides = { ...g.overrides };
  s.load = g.ammoId || sessionLoad; // empty means "the session's load"
  return s;
}

/** Elevation carried from the rifle's last session at this distance, on the same zero. */
export function priorDialFor(sess: LocalSession, derived: SessionDerived[], zeroKey?: string): SessionInput['priorDial'] {
  const before = derived
    .filter((d) => d.sessionId !== sess.id && d.rifleId === sess.rifleId && d.distanceYd === sess.distanceYd)
    .filter((d) => zeroKey == null || d.zeroKey === zeroKey)
    .filter((d) => d.date < sess.date && d.lastDial != null)
    .sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  return before ? { e: before.lastDial as number, src: `the ${before.date} session` } : null;
}

export function toInput(sess: LocalSession, unit: Unit | null, prior: SessionInput['priorDial'] = null): SessionInput {
  const strings = sess.groups.map((g) => groupString(g, sess.ammoId)).filter((s): s is StringInput => !!s);
  return {
    distanceYd: sess.distanceYd,
    // Typed, or left to the engine to take per load from the screenshots.
    vDownrange: sess.vDownrange ?? null,
    inclinationDeg: sess.conditions.inclinationDeg ?? null,
    unit: unit ?? 'MOA',
    reads: sess.reads,
    strings,
    blanks: sess.blanks,
    priorDial: prior,
  };
}

/** Changes whenever anything the analysis depends on changes. */
export const inputKey = (input: SessionInput) => JSON.stringify(input);

export function summarise(
  sess: LocalSession,
  R: SessionResult,
  unit: Unit | null,
  key: string,
  zeroKey = 'no zero',
): SessionDerived {
  const withDial = R.groups.filter((g) => g.dial.e != null);
  return {
    sessionId: sess.id,
    engineVersion: R.engineVersion,
    computedAt: new Date().toISOString(),
    inputKey: key,
    rifleId: sess.rifleId,
    date: sess.date,
    distanceYd: sess.distanceYd,
    rounds: R.rounds,
    unit,
    zeroKey,
    groups: R.groups.map((g) => ({
      id: g.id,
      label: g.label,
      ammoId: g.load,
      size: g.stats.size,
      shots: g.shots,
      vm: g.stats.nv ? g.stats.vm : null,
      nv: g.stats.nv,
      elevation: unit && g.dope ? g.dope.elevation : null,
      se: unit && g.dope ? g.dope.se : null,
    })),
    lastDial: withDial.length ? (withDial[withDial.length - 1].dial.e as number) : null,
  };
}
