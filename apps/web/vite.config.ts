import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// The engine and model are used from source, so the app always runs the same code the tests pin.
export default defineConfig({
  plugins: [react()],
  base: './',
  resolve: {
    alias: {
      '@sharpshooterlog/engine': here('../../packages/engine/src/index.ts'),
      '@sharpshooterlog/model': here('../../packages/model/src/index.ts'),
      '@seed': here('../../packages/model/seed'),
      '@fixtures': here('../../packages/engine/test/fixtures'),
    },
  },
  worker: { format: 'es' },
  server: { fs: { allow: ['../..'] } },
});
