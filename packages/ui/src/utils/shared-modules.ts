import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { build, type Metafile, type Plugin } from 'esbuild';
import { isErr } from './result';
import { createContext, runBundledCode } from './run-bundled-code';

const sharedPackages = [
  'css-tree',
  'html-to-text',
  'prettier',
  'react',
  'react-dom',
  'tailwindcss',
].join('|');
const sharedSpecifierRegex = new RegExp(`^(?:${sharedPackages})(?:/|$)`);
const sharedPathRegex = new RegExp(
  `[\\\\/]node_modules[\\\\/](?:${sharedPackages})[\\\\/](?!.*[\\\\/]node_modules[\\\\/])`,
);

const externalPrefix = 'react-email-shared:';
const commonJsNamespace = 'react-email-shared-commonjs';
const requireSharedName = 'reactEmailRequireShared';

type ModuleFormat = 'esm' | 'cjs';
type RequireShared = (modulePath: string) => Record<string, unknown>;

interface SharedBundle {
  formats: ReadonlyMap<string, ModuleFormat>;
  script: vm.Script | undefined;
  isFresh: () => Promise<boolean>;
}

const readFingerprint = async (files: string[]) => {
  const fingerprints = await Promise.all(
    files.map(async (file) => {
      try {
        const stats = await fs.promises.stat(file);
        return `${stats.ino}:${stats.size}:${stats.mtimeMs}:${stats.ctimeMs}`;
      } catch {
        return 'missing';
      }
    }),
  );
  return fingerprints.join('\n');
};

const createFreshnessCheck = async (metafile: Metafile) => {
  const files = new Set<string>();
  for (const input of Object.keys(metafile.inputs)) {
    const file = path.resolve(input);
    files.add(file);
    const packageRoot =
      /^.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+/.exec(file)?.[0];
    if (packageRoot) {
      files.add(path.join(packageRoot, 'package.json'));
    }
  }
  const fileList = [...files];
  const fingerprint = await readFingerprint(fileList);
  return async () => (await readFingerprint(fileList)) === fingerprint;
};

const emptyBundle: SharedBundle = {
  formats: new Map(),
  script: undefined,
  isFresh: async () => true,
};

const buildSharedBundle = async (
  modulePaths: string[],
  plugins: Plugin[],
): Promise<SharedBundle> => {
  const entries = modulePaths.map((modulePath) => {
    const literal = JSON.stringify(modulePath);
    return `${literal}: () => require(${literal})`;
  });
  const result = await build({
    bundle: true,
    stdin: {
      contents: `module.exports = {${entries.join(',')}}`,
      resolveDir: process.cwd(),
      loader: 'js',
    },
    plugins,
    platform: 'node',
    format: 'cjs',
    write: false,
    metafile: true,
    logLevel: 'silent',
    loader: { '.js': 'jsx' },
  });
  const formats = new Map<string, ModuleFormat>();
  for (const [input, { format }] of Object.entries(result.metafile.inputs)) {
    formats.set(path.resolve(input), format ?? 'cjs');
  }
  return {
    formats: new Map(
      modulePaths.map((modulePath) => [
        modulePath,
        formats.get(modulePath) ?? 'cjs',
      ]),
    ),
    script: new vm.Script(
      `(function (module, exports, require) {${result.outputFiles[0]!.text}\n})`,
      { filename: 'react-email-shared-modules.js' },
    ),
    isFresh: await createFreshnessCheck(result.metafile),
  };
};

let bundleQueue: Promise<SharedBundle> = Promise.resolve(emptyBundle);

export const getSharedBundle = (
  requiredPaths: Iterable<string> = [],
  plugins: Plugin[] = [],
): Promise<SharedBundle> => {
  const required = [...requiredPaths];
  const next = bundleQueue.then(async (current) => {
    const reusable = (await current.isFresh()) ? current : emptyBundle;
    if (required.every((modulePath) => reusable.formats.has(modulePath))) {
      return reusable;
    }
    return buildSharedBundle(
      [...new Set([...reusable.formats.keys(), ...required])],
      plugins,
    );
  });
  bundleQueue = next.catch(() => emptyBundle);
  return next;
};

export const sharedModulesPlugin = (
  bundle: SharedBundle,
  missingPaths: Set<string>,
): Plugin => {
  const alreadyResolving = Symbol('already resolving');
  return {
    name: 'react-email-shared-modules',
    setup(b) {
      b.onResolve({ filter: sharedSpecifierRegex }, async (args) => {
        if (args.pluginData === alreadyResolving) return null;
        const result = await b.resolve(args.path, {
          importer: args.importer,
          kind: args.kind,
          namespace: args.namespace,
          resolveDir: args.resolveDir,
          with: args.with,
          pluginData: alreadyResolving,
        });
        if (
          result.errors.length > 0 ||
          result.external ||
          result.namespace !== 'file' ||
          result.suffix !== '' ||
          !sharedPathRegex.test(result.path)
        ) {
          return null;
        }

        const format = bundle.formats.get(result.path);
        if (format === undefined) {
          missingPaths.add(result.path);
        }
        if (bundle.formats.size === 0) return null;
        if (format !== 'cjs' && args.kind !== 'require-call') {
          return { path: `${externalPrefix}${result.path}`, external: true };
        }
        return {
          path: `${result.path}.cjs`,
          namespace: commonJsNamespace,
          pluginData: result.path,
        };
      });

      b.onLoad({ filter: /.*/, namespace: commonJsNamespace }, (args) => ({
        contents: `module.exports = ${requireSharedName}(${JSON.stringify(args.pluginData)});`,
        loader: 'js',
      }));
    },
  };
};

export const createSharedModulesContext = (
  filename: string,
  bundle: SharedBundle,
) => {
  const context = createContext(filename, {
    shouldIncludeSourceReference: false,
  });
  const module: { exports: Record<string, () => Record<string, unknown>> } = {
    exports: {},
  };
  bundle.script?.runInContext(context)(module, module.exports, context.require);
  const requireShared: RequireShared = (modulePath) =>
    module.exports[modulePath]!();
  context[requireSharedName] = requireShared;

  return {
    context,
    resolveModule: (specifier: string) =>
      specifier.startsWith(externalPrefix)
        ? requireShared(specifier.slice(externalPrefix.length))
        : undefined,
  };
};

interface HtmlUtilities {
  pretty: (html: string) => Promise<string>;
  toPlainText: (html: string) => string;
}

interface LoadedHtmlUtilities {
  value?: HtmlUtilities;
  isFresh: () => Promise<boolean>;
}

const htmlUtilities = new Map<string, Promise<LoadedHtmlUtilities>>();

const loadHtmlUtilities = async (
  renderModulePath: string,
  plugins: Plugin[],
): Promise<LoadedHtmlUtilities> => {
  const result = await build({
    bundle: true,
    stdin: {
      contents: `export { pretty, toPlainText } from ${JSON.stringify(renderModulePath)};`,
      resolveDir: path.dirname(renderModulePath),
      loader: 'js',
    },
    plugins,
    platform: 'node',
    format: 'esm',
    write: false,
    metafile: true,
    logLevel: 'silent',
    loader: { '.js': 'jsx' },
  });
  const isFresh = await createFreshnessCheck(result.metafile);
  const running = await runBundledCode(
    result.outputFiles[0]!.text,
    renderModulePath,
  );
  if (isErr(running)) return { isFresh };
  const value = running.value as Partial<HtmlUtilities>;
  if (
    typeof value.pretty !== 'function' ||
    typeof value.toPlainText !== 'function'
  ) {
    return { isFresh };
  }
  return { value: value as HtmlUtilities, isFresh };
};

export const getHtmlUtilities = async (
  renderModulePath: string,
  plugins: Plugin[] = [],
): Promise<HtmlUtilities | undefined> => {
  const cached = htmlUtilities.get(renderModulePath);
  if (cached) {
    const loaded = await cached;
    if (await loaded.isFresh()) {
      return loaded.value;
    }
  }
  const current = htmlUtilities.get(renderModulePath);
  if (current && current !== cached) {
    return (await current).value;
  }
  const loading = loadHtmlUtilities(renderModulePath, plugins).catch(
    (): LoadedHtmlUtilities => ({ isFresh: async () => false }),
  );
  htmlUtilities.set(renderModulePath, loading);
  return (await loading).value;
};
