import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  worker: { format: 'es' },
  build: { target: 'es2020', sourcemap: true },
  test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 60000 },
});
