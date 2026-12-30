import { defineConfig } from 'vitest/config';
import { findSpecsNeedingIsolation } from '../../vitest.isolation';

const isolatedSpecs = findSpecsNeedingIsolation(__dirname);
const exclude = ['**/node_modules/**', '**/.next/**'];

export default defineConfig({
  test: {
    globals: true,
    environment: 'happy-dom',
    testTimeout: 30_000,
    server: {
      deps: {
        external: [/\/packages\/[^/]+\/dist\//],
      },
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          isolate: false,
          exclude: [...exclude, ...isolatedSpecs],
        },
      },
      {
        extends: true,
        test: { name: 'unit-isolated', include: isolatedSpecs, exclude },
      },
    ],
  },
  esbuild: {
    tsconfigRaw: {
      compilerOptions: {
        jsx: 'react-jsx',
      },
    },
  },
});
