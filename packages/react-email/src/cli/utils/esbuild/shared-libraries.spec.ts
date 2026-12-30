import { build, type Plugin } from 'esbuild';
import { sharedLibraries } from './shared-libraries.js';

const bundle = async (contents: string, plugins: Plugin[] = []) => {
  const result = await build({
    bundle: true,
    format: 'cjs',
    jsx: 'automatic',
    logLevel: 'silent',
    platform: 'node',
    plugins: [...plugins, sharedLibraries()],
    stdin: { contents, loader: 'tsx', resolveDir: __dirname },
    write: false,
  });
  return result.outputFiles[0]!.text;
};

const run = (code: string) => {
  const module = { exports: {} as Record<string, any> };
  new Function('module', 'exports', 'require', code)(
    module,
    module.exports,
    require,
  );
  return module.exports;
};

test('bundles use the same copy of a shared library', async () => {
  const code = await bundle(`
    import React, { createElement } from 'react';
    export { React, createElement };
    export const element = <p />;
    export const server = () => import('react-dom/server');
  `);

  const first = run(code);
  const second = run(code);
  expect(first.createElement).toBeTypeOf('function');
  expect(first.React.createElement).toBe(first.createElement);
  expect(second.createElement).toBe(first.createElement);
  expect(first.element.type).toBe('p');

  const server = await first.server();
  expect(server.renderToStaticMarkup(first.element)).toBe('<p></p>');
  expect(server.default.renderToStaticMarkup).toBe(server.renderToStaticMarkup);
});

test('other packages are still bundled', async () => {
  const code = await bundle(`
    import { marked } from 'marked';
    export { marked };
  `);

  expect(code).not.toMatch(/require\(/);
  expect(run(code).marked).not.toBe(run(code).marked);
});

test('a library replaced by another plugin is left alone', async () => {
  const code = await bundle(
    "import { createElement } from 'react'; export { createElement };",
    [
      {
        name: 'replace-react',
        setup(build) {
          build.onResolve({ filter: /^react$/ }, () => ({
            path: 'react',
            namespace: 'replacement',
          }));
          build.onLoad({ filter: /.*/, namespace: 'replacement' }, () => ({
            contents: "export const createElement = 'replaced';",
          }));
        },
      },
    ],
  );

  expect(run(code).createElement).toBe('replaced');
});

test('a library aliased to another package is left alone', async () => {
  const code = await bundle(
    "import { marked } from 'react'; export { marked };",
    [
      {
        name: 'alias-react',
        setup(build) {
          build.initialOptions.alias = { react: 'marked' };
        },
      },
    ],
  );

  expect(code).not.toMatch(/require\(/);
  expect(run(code).marked).toBeTypeOf('function');
});
