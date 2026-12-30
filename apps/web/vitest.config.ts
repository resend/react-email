import path from 'node:path';
import { loadEnvConfig } from '@next/env';
import { defineConfig } from 'vitest/config';
import { findSpecsNeedingIsolation } from '../../vitest.isolation';

loadEnvConfig(__dirname, true);

const isolatedSpecs = findSpecsNeedingIsolation(__dirname);
const exclude = ['**/node_modules/**', '**/.next/**'];

export default defineConfig({
  test: {
    globals: true,
    environment: 'jsdom',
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
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
