import { createReadStream, existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const localDir = resolve(__dirname, 'templates');
const fixturesDir =
  process.env.BENCH_FIXTURES ??
  (existsSync(localDir)
    ? localDir
    : '/mnt/project-files/broadcast-editor-engine-bench/fixtures');

function benchFixtures(): Plugin {
  return {
    name: 'bench-fixtures',
    configureServer(server) {
      server.middlewares.use('/bench-fixtures/index', (_req, res) => {
        const names = existsSync(fixturesDir)
          ? readdirSync(fixturesDir)
              .filter((name) => name.endsWith('.json'))
              .map((name) => name.slice(0, -5))
              .sort()
          : [];
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(names));
      });
      server.middlewares.use('/bench-fixtures', (req, res, next) => {
        const file = resolve(fixturesDir, `.${req.url ?? ''}`);
        if (!file.startsWith(fixturesDir) || !existsSync(file)) return next();
        res.setHeader('Content-Type', 'application/json');
        createReadStream(file).pipe(res);
      });
    },
  };
}

export default defineConfig({
  root: __dirname,
  plugins: [react({}), benchFixtures()],
  server: { port: 5180, strictPort: true },
  build: { target: 'es2022' },
  esbuild: { target: 'es2022' },
  optimizeDeps: { esbuildOptions: { target: 'es2022' } },
});
