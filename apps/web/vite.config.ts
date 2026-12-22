import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Tesseract's worker, its engine (with and without SIMD) and the English model, served from ocr/ so the
// screenshot reader works offline. The model is the one the reader's tests run against.
const require = createRequire(import.meta.url);
const OCR: Record<string, string> = {
  'worker.min.js': 'tesseract.js/dist/worker.min.js',
  'tesseract-core-simd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'tesseract-core-lstm.wasm.js': 'tesseract.js-core/tesseract-core-lstm.wasm.js',
  'eng.traineddata.gz': '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
};
function ocrFiles(): Plugin {
  const path = (name: string) => require.resolve(OCR[name]);
  return {
    name: 'ocr-files',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = req.url?.match(/\/ocr\/([^/?]+)/)?.[1];
        if (!name || !OCR[name]) return next();
        res.setHeader('Content-Type', name.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
        fs.createReadStream(path(name)).pipe(res);
      });
    },
    generateBundle() {
      for (const name of Object.keys(OCR)) this.emitFile({ type: 'asset', fileName: `ocr/${name}`, source: fs.readFileSync(path(name)) });
    },
  };
}

// The engine and model are used from source, so the app always runs the same code the tests pin.
// `--mode demo` builds the try-out: one self-contained HTML file, kept in memory only.
export default defineConfig(({ mode }) => ({
  plugins: mode === 'demo' ? [react(), viteSingleFile()] : [react(), ocrFiles()],
  base: './',
  resolve: {
    alias: {
      '@sharpshooterlog/engine': here('../../packages/engine/src/index.ts'),
      '@sharpshooterlog/model': here('../../packages/model/src/index.ts'),
      '@sharpshooterlog/reader': here('../../packages/reader/src/index.ts'),
      '@seed': here('../../packages/model/seed'),
      '@fixtures': here('../../packages/engine/test/fixtures'),
    },
  },
  // A classic worker: module workers don't start in a sandboxed frame such as the try-out's.
  worker: { format: 'iife' },
  server: { fs: { allow: ['../..'] } },
  build: { outDir: mode === 'demo' ? 'dist-demo' : 'dist' },
}));
