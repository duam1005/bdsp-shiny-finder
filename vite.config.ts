import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import pkg from './package.json' with { type: 'json' };

/** Emit sw.js with the full list of built files so the app works offline right after the first visit. */
function swPlugin(): Plugin {
  return {
    name: 'bdsp-sw',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const built = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const pub = readdirSync('public').map((f) => f);
      const files = ['/', '/index.html', ...new Set([...built, ...pub].map((f) => '/' + f))].filter((f, i, a) => f !== '/sw.js' && a.indexOf(f) === i);
      const version = createHash('sha256').update(files.join('|') + pkg.version).digest('hex').slice(0, 12);
      const src = readFileSync('src/sw-template.js', 'utf8')
        .replace('__PRECACHE__', JSON.stringify(files))
        .replace('__VERSION__', version);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: src });
    },
  };
}

export default defineConfig({
  plugins: [react(), swPlugin()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  worker: { format: 'es' },
  build: { target: ['es2020', 'safari15'], sourcemap: true },
  test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 120000 },
});
