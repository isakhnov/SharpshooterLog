// Reads ShotMarker screenshots on the phone, offline: plain code plus Tesseract text recognition,
// shipped with the app. A read with any failed check is kept as a draft to look at, never used as is.
import { readShotMarker, tesseractOcr, type Img, type Ocr, type Reading } from '@sharpshooterlog/reader';
import { useSyncExternalStore } from 'react';
import { DEMO } from '../mode';

let ocrP: Promise<Ocr> | null = null;

/** Where the Tesseract files are served: next to the app, in ocr/. */
const base = () => new URL('ocr/', document.baseURI).href;

// A tiny module that only validates where WebAssembly SIMD is supported.
const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

function ocr(): Promise<Ocr> {
  ocrP ??= (async () => {
    const { createWorker } = await import('tesseract.js');
    // The engine is named, not left to Tesseract: its "relaxed SIMD" build may round differently on
    // different phones, and a read must be the same everywhere.
    const core = WebAssembly.validate(SIMD) ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js';
    const w = await createWorker('eng', 1, { workerPath: base() + 'worker.min.js', corePath: base() + core, langPath: base(), gzip: true, workerBlobURL: false, cacheMethod: 'none' });
    const encode = (im: Img) => {
      const c = document.createElement('canvas');
      c.width = im.width;
      c.height = im.height;
      c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(im.data), im.width, im.height), 0, 0);
      return c;
    };
    return tesseractOcr(w as never, encode);
  })().catch((e) => {
    ocrP = null;
    throw e;
  });
  return ocrP;
}

/** The reader runs in the app and on the web, not in the try-out (its files aren't in that one page). */
export const readerAvailable = !DEMO;

async function pixels(blob: Blob): Promise<Img> {
  const bm = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = bm.width;
  c.height = bm.height;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bm, 0, 0);
  const d = g.getImageData(0, 0, bm.width, bm.height);
  return { width: d.width, height: d.height, data: d.data };
}

// Which groups are being read now, for "Reading…" on their cards.
const busy = new Set<string>();
const subs = new Set<() => void>();
let snap = 0;
const bump = () => {
  snap++;
  subs.forEach((f) => f());
};
export const useReading = (gid: string) =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => (busy.has(gid) ? snap : -1),
  ) !== -1;

/** The groups being read now. */
export function useReadingSet(): ReadonlySet<string> {
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => snap,
  );
  return busy;
}

/** Read one screenshot. One at a time, in the order asked. */
let chain: Promise<unknown> = Promise.resolve();
export function readScreenshot(gid: string, blob: Blob): Promise<Reading> {
  busy.add(gid);
  bump();
  const job = chain.then(async () => readShotMarker(await pixels(blob), await ocr()));
  chain = job.catch(() => undefined);
  return job.finally(() => {
    busy.delete(gid);
    bump();
  });
}
