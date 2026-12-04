import { createReadStream, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const fixturesDir =
  process.env.BENCH_FIXTURES ??
  '/mnt/project-files/broadcast-editor-engine-bench/fixtures';

function benchFixtures(): Plugin {
  return {
    name: 'bench-fixtures',
    configureServer(server) {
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
