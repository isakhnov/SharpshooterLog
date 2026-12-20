import type { SessionInput, SessionResult, Unit } from '@sharpshooterlog/engine';
import type { Scope } from '@sharpshooterlog/model';
import { allDerived, get, getDerived, putDerived } from '../store/db';
import type { LocalSession } from '../store/types';
import { inputKey, priorDialFor, summarise, toInput } from './input';

let worker: Worker | null = null;
const cache = new Map<string, SessionResult>();
let seq = 0;
const waiting = new Map<number, { res: (r: SessionResult) => void; rej: (e: Error) => void }>();

function run(input: SessionInput): Promise<SessionResult> {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      const w = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if (e.data.error) w?.rej(new Error(e.data.error));
      else w?.res(e.data.result);
    };
  }
  const id = ++seq;
  return new Promise((res, rej) => {
    waiting.set(id, { res, rej });
    worker!.postMessage({ id, input });
  });
}

/** The scope unit of a session's rifle, or null when it is not set (then no dope is recorded). */
export async function unitOf(sess: LocalSession): Promise<Unit | null> {
  const rifle = await get('rifles', sess.rifleId);
  const scope = rifle ? ((await get('parts', rifle.scopeId)) as Scope | undefined) : undefined;
  return scope?.unit ?? null;
}

export interface Analysed {
  input: SessionInput;
  result: SessionResult;
  unit: Unit | null;
}

/** Analyse a session and keep its summary for lists and the dope table. */
export async function analyse(sess: LocalSession): Promise<Analysed> {
  const unit = await unitOf(sess);
  const input = toInput(sess, unit, priorDialFor(sess, await allDerived()));
  const key = inputKey(input);
  // The same inputs always give the same result, so a repeat visit doesn't rerun Monte Carlo.
  let result = cache.get(key);
  if (!result) {
    result = await run(input);
    cache.set(key, result);
    if (cache.size > 20) cache.delete(cache.keys().next().value as string);
  }
  const have = await getDerived(sess.id);
  if (!have || have.inputKey !== key || have.engineVersion !== result.engineVersion)
    await putDerived(summarise(sess, result, unit, key));
  return { input, result, unit };
}
