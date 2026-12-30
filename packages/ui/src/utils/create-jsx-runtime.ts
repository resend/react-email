import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';

let jsxRuntimePromiseCache: Promise<string> | undefined;

/**
 * Bundles the JSX runtime with the specified {@link cwd}. This is needed because the JSX runtime
 * imports React's which is forcefully the production one if the `NODE_ENV` is set to `production`,
 * even though we want to use the development one.
 *
 * It bundles into `/node_modules/.react-email-jsx-runtime` with the root being the {@link cwd}.
 */
export const createJsxRuntime = (
  cwd: string,
  originalJsxRuntimePath: string,
): Promise<string> => {
  if (!jsxRuntimePromiseCache) {
    jsxRuntimePromiseCache = (async () => {
      const jsxRuntimePath = path.join(
        cwd,
        'node_modules',
        '.react-email-jsx-runtime',
      );
      await fs.promises.mkdir(jsxRuntimePath, { recursive: true });
      // `next build` prerenders pages across multiple worker processes, each writing these
      // shared files (the promise cache only dedupes within a process). An
      // in-place write isn't atomic, so a process can read a half-written runtime whose `jsxDEV`
      // is `undefined`, throwing `(void 0) is not a function`. Write to a temp file and rename
      // it into place atomically instead.
      const temporarySuffix = `${Math.random().toString(36).slice(2)}.tmp`;

      const manifestPath = path.join(jsxRuntimePath, 'package.json');
      const temporaryManifestPath = `${manifestPath}.${temporarySuffix}`;
      await fs.promises.writeFile(
        temporaryManifestPath,
        '{"type": "commonjs"}',
        'utf8',
      );
      await fs.promises.rename(temporaryManifestPath, manifestPath);

      const finalRuntimeFilePath = path.join(
        jsxRuntimePath,
        'jsx-dev-runtime.js',
      );
      const temporaryRuntimeFilePath = `${finalRuntimeFilePath}.${temporarySuffix}`;
      await esbuild.build({
        bundle: true,
        outfile: temporaryRuntimeFilePath,
        format: 'cjs',
        logLevel: 'silent',
        stdin: {
          resolveDir: cwd,
          sourcefile: 'jsx-dev-runtime.js',
          loader: 'js',
          contents: await fs.promises.readFile(
            path.join(originalJsxRuntimePath, 'jsx-dev-runtime.js'),
          ),
        },
      });
      await fs.promises.rename(temporaryRuntimeFilePath, finalRuntimeFilePath);

      return jsxRuntimePath;
    })();
  }

  return jsxRuntimePromiseCache!;
};
