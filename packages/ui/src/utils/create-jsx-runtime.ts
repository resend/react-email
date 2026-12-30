import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';

const packageJsonContents = '{"type": "commonjs"}';

let jsxRuntimePromiseCache: Promise<string> | undefined;

const getTemporaryPath = (filePath: string) =>
  `${filePath}.${Math.random().toString(36).slice(2)}.tmp`;

const hasPackageJson = async (packageJsonPath: string) => {
  const contents = await fs.promises
    .readFile(packageJsonPath, 'utf8')
    .catch(() => undefined);
  return contents === packageJsonContents;
};

const ensurePackageJson = async (directory: string) => {
  const packageJsonPath = path.join(directory, 'package.json');
  if (await hasPackageJson(packageJsonPath)) {
    return;
  }

  const temporaryPackageJsonPath = getTemporaryPath(packageJsonPath);
  await fs.promises.writeFile(
    temporaryPackageJsonPath,
    packageJsonContents,
    'utf8',
  );
  try {
    await fs.promises.rename(temporaryPackageJsonPath, packageJsonPath);
  } catch (exception) {
    await fs.promises.rm(temporaryPackageJsonPath, { force: true });
    if (!(await hasPackageJson(packageJsonPath))) {
      throw exception;
    }
  }
};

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
      await ensurePackageJson(jsxRuntimePath);
      // `next build` prerenders pages across multiple worker processes, each building this
      // shared `jsx-dev-runtime.js` (the promise cache only dedupes within a process). An
      // in-place write isn't atomic, so a process can read a half-written runtime whose `jsxDEV`
      // is `undefined`, throwing `(void 0) is not a function`. Write to a temp file and rename
      // it into place atomically instead.
      const finalRuntimeFilePath = path.join(
        jsxRuntimePath,
        'jsx-dev-runtime.js',
      );
      const temporaryRuntimeFilePath = getTemporaryPath(finalRuntimeFilePath);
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
