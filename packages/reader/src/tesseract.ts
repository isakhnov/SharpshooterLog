import type { Img } from './image.js';
import { PSM, type Ocr, type OcrLine } from './ocr.js';

/** The parts of a tesseract.js worker the reader uses. */
export interface TessWorker {
  setParameters(p: Record<string, string>): Promise<unknown>;
  recognize(image: unknown, opts?: unknown, output?: unknown): Promise<{ data: { text: string; blocks?: { paragraphs: { lines: { text: string; bbox: OcrLine['bbox']; words: { text: string; bbox: OcrLine['bbox'] }[] }[] }[] }[] | null } }>;
}

/**
 * Text recognition over a tesseract.js worker. `encode` turns an RGBA image into what the worker
 * takes: PNG bytes in Node, a canvas or ImageData in the browser.
 */
export function tesseractOcr(worker: TessWorker, encode: (im: Img) => unknown | Promise<unknown>): Ocr {
  let queue: Promise<unknown> = Promise.resolve();
  return {
    read(im, { mode, chars }) {
      // One recognition at a time: parameters are per worker.
      const job = queue.then(async () => {
        // A fixed resolution: Tesseract would otherwise estimate one per image (and log it).
        await worker.setParameters({ tessedit_pageseg_mode: PSM[mode], tessedit_char_whitelist: chars ?? '', preserve_interword_spaces: '1', user_defined_dpi: '300' });
        const r = await worker.recognize(await encode(im), {}, { text: true, blocks: true });
        const lines: OcrLine[] = (r.data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l) => ({ text: l.text.trim(), bbox: l.bbox, words: l.words.map((w) => ({ text: w.text, bbox: w.bbox })) }))));
        return { text: r.data.text, lines };
      });
      queue = job.catch(() => undefined);
      return job;
    },
  };
}
