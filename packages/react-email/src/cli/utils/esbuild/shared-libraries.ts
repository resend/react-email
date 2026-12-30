import path from 'node:path';
import type { PluginBuild } from 'esbuild';

const SHARED_LIBRARIES = new Set([
  'html-to-text',
  'prettier',
  'react',
  'react-dom',
  'tailwindcss',
]);

const NAMESPACE = 'shared-library';

export const sharedLibraries = () => ({
  name: 'shared-libraries',
  setup(build: PluginBuild) {
    const isResolving = Symbol('shared-libraries');

    build.onResolve({ filter: /^[a-z]/ }, async (args) => {
      if (args.pluginData === isResolving) return null;
      const library = args.path.split('/')[0]!;
      if (!SHARED_LIBRARIES.has(library)) return null;

      const result = await build.resolve(args.path, {
        kind: 'require-call',
        importer: args.importer,
        resolveDir: args.resolveDir,
        pluginData: isResolving,
      });
      if (
        result.errors.length > 0 ||
        result.external ||
        result.namespace !== 'file' ||
        !/\.c?js$/.test(result.path) ||
        !result.path.includes(
          `${path.sep}node_modules${path.sep}${library}${path.sep}`,
        )
      ) {
        return null;
      }

      return { path: result.path, namespace: NAMESPACE };
    });

    build.onResolve({ filter: /.*/, namespace: NAMESPACE }, (args) => ({
      path: args.path,
      external: true,
    }));

    build.onLoad({ filter: /.*/, namespace: NAMESPACE }, (args) => ({
      contents: `module.exports = require(${JSON.stringify(args.path)});`,
      loader: 'js',
    }));
  },
});
