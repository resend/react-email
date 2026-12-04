import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { createServer, type ViteDevServer } from 'vite';
import { defineConfig } from 'vitest/config';
import type { BrowserCommand } from 'vitest/node';

const staticFiles = `/@fs${resolve(__dirname, '../../apps/demo/emails/static')}/`;

// A plain Vite server renders the templates in Node: the browser project stubs
// the render package, so the tests cannot do it themselves.
let templates: Promise<ViteDevServer> | undefined;

const baseline: BrowserCommand<[name: string]> = async (_, name) => {
  templates ??= createServer({
    configFile: false,
    root: __dirname,
    appType: 'custom',
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  const module = await (await templates).ssrLoadModule(
    '/src/engine/baseline.ts',
  );
  const html: string = await module.renderTemplate(name);
  return html.replaceAll('"/static/', `"${staticFiles}`);
};

/**
 * Stub for `@react-email/render` in the browser test environment.
 * The render package depends on Node-only modules (`prettier`) that
 * Vite cannot resolve in the browser. Only the render package is
 * stubbed — components are resolved from the real `react-email` source.
 */
const renderStub = resolve(__dirname, 'src/__tests__/stub-module.ts');

export default defineConfig({
  test: {
    globals: true,
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'happy-dom',
          include: ['src/**/*.spec.ts', 'src/**/*.spec.tsx'],
          exclude: ['src/**/*.browser.spec.tsx'],
        },
      },
      {
        extends: true,
        plugins: [react({})],
        resolve: {
          alias: {
            '@react-email/render': renderStub,
          },
        },
        test: {
          name: 'browser',
          include: ['src/**/*.browser.spec.tsx'],
          browser: {
            commands: { baseline },
            enabled: true,
            provider: playwright(),
            instances: [{ browser: 'chromium' }],
            headless: true,
          },
        },
      },
    ],
  },
});
