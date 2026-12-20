import { partsFired, type Barrel, type Library } from '@sharpshooterlog/model';
import type { LocalSession, SessionDerived } from '../store/types';

/** Rounds on every part and rifle: logged before, plus every session's count. */
export function roundCounts(lib: Library, sessions: LocalSession[], derived: SessionDerived[]) {
  const part = new Map<string, number>();
  const rifle = new Map<string, number>();
  const add = (m: Map<string, number>, id: string, n: number) => m.set(id, (m.get(id) ?? 0) + n);
  for (const p of lib.parts) add(part, p.id, (p as Barrel).roundsBefore ?? 0);
  for (const r of lib.rifles) add(rifle, r.id, r.roundsBefore ?? 0);
  for (const s of sessions) {
    const d = derived.find((x) => x.sessionId === s.id);
    const r = lib.rifles.find((x) => x.id === s.rifleId);
    if (!d || !r) continue;
    add(rifle, r.id, d.rounds);
    for (const id of partsFired(lib, r, s.suppressorId)) add(part, id, d.rounds);
  }
  return { part, rifle };
}
