import type { SessionInput, SessionResult, Unit } from '@sharpshooterlog/engine';
import { zeroAt, zeroKey, type Scope } from '@sharpshooterlog/model';
import { allDerived, get, getDerived, putDerived } from '../store/db';
import type { LocalSession } from '../store/types';
import { inputKey, priorDialFor, summarise, toInput } from './input';
import AnalysisWorker from './worker?worker&inline';

let worker: Worker | null = null;
const cache = new Map<string, SessionResult>();
let seq = 0;
const waiting = new Map<number, { res: (r: SessionResult) => void; rej: (e: Error) => void }>();

let noWorker = false;

/** Run the engine in a worker; if a worker can't start here, run it on the page instead. */
async function run(input: SessionInput): Promise<SessionResult> {
  if (noWorker) return (await import('@sharpshooterlog/engine')).analyseSession(input);
  try {
    return await runInWorker(input);
  } catch (e) {
    if (!(e instanceof WorkerFailed)) throw e;
    noWorker = true;
    return (await import('@sharpshooterlog/engine')).analyseSession(input);
  }
}

class WorkerFailed extends Error {}

function runInWorker(input: SessionInput): Promise<SessionResult> {
  if (!worker) {
    // Inlined as a blob, so the try-out page needs no second file.
    worker = new AnalysisWorker();
    worker.onmessage = (e) => {
      const w = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if (e.data.error) w?.rej(new Error(e.data.error));
      else w?.res(e.data.result);
    };
    worker.onerror = (e) => {
      e.preventDefault?.();
      worker?.terminate();
      worker = null;
      for (const w of waiting.values()) w.rej(new WorkerFailed('worker did not start'));
      waiting.clear();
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
  const rifle = await get('rifles', sess.rifleId);
  const zk = zeroKey(rifle ? zeroAt(rifle, sess.date) : null);
  const input = toInput(sess, unit, priorDialFor(sess, await allDerived(), zk));
  const key = inputKey(input);
  // The same inputs always give the same result, so a repeat visit doesn't rerun Monte Carlo.
  let result = cache.get(key);
  if (!result) {
    result = await run(input);
    cache.set(key, result);
    if (cache.size > 20) cache.delete(cache.keys().next().value as string);
  }
  const have = await getDerived(sess.id);
  if (!have || have.inputKey !== key || have.engineVersion !== result.engineVersion || have.zeroKey !== zk)
    await putDerived(summarise(sess, result, unit, key, zk));
  return { input, result, unit };
}
