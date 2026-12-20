// The engine runs off the main thread: Monte Carlo takes a moment and the screen must stay responsive.
import { analyseSession, type SessionInput } from '@sharpshooterlog/engine';

self.onmessage = (e: MessageEvent<{ id: number; input: SessionInput }>) => {
  const { id, input } = e.data;
  try {
    self.postMessage({ id, result: analyseSession(input) });
  } catch (err) {
    self.postMessage({ id, error: String((err as Error)?.message ?? err) });
  }
};
