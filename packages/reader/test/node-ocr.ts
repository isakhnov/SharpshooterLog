import { createRequire } from 'node:module';
import { PNG } from 'pngjs';
import { tesseractOcr, type Img, type Ocr } from '../src/index.js';

const require = createRequire(import.meta.url);

/** Tesseract from node_modules, with the English model shipped in the repo's packages: no network. */
export async function nodeOcr(): Promise<{ ocr: Ocr; close: () => Promise<unknown> }> {
  const T = require('tesseract.js');
  const langPath = require.resolve('@tesseract.js-data/eng/package.json').replace(/package\.json$/, '4.0.0_best_int');
  const worker = await T.createWorker('eng', 1, { langPath, gzip: true, cacheMethod: 'none' });
  const encode = (im: Img) => {
    const p = new PNG({ width: im.width, height: im.height });
    p.data = Buffer.from(im.data);
    return PNG.sync.write(p);
  };
  return { ocr: tesseractOcr(worker, encode), close: () => worker.terminate() };
}

export function loadPng(path: string): Img {
  const fs = require('node:fs');
  const p = PNG.sync.read(fs.readFileSync(path));
  return { width: p.width, height: p.height, data: p.data };
}
