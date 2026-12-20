import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// The engine and model are used from source, so the app always runs the same code the tests pin.
// `--mode demo` builds the try-out: one self-contained HTML file, kept in memory only.
export default defineConfig(({ mode }) => ({
  plugins: mode === 'demo' ? [react(), viteSingleFile()] : [react()],
  base: './',
  resolve: {
    alias: {
      '@sharpshooterlog/engine': here('../../packages/engine/src/index.ts'),
      '@sharpshooterlog/model': here('../../packages/model/src/index.ts'),
      '@seed': here('../../packages/model/seed'),
      '@fixtures': here('../../packages/engine/test/fixtures'),
    },
  },
  // A classic worker: module workers don't start in a sandboxed frame such as the try-out's.
  worker: { format: 'iife' },
  server: { fs: { allow: ['../..'] } },
  build: { outDir: mode === 'demo' ? 'dist-demo' : 'dist' },
}));
