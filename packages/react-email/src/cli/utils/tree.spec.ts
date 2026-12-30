import { tree } from './tree.js';

test('tree(__dirname, 2)', async () => {
  expect(await tree(__dirname, 2)).toMatchInlineSnapshot(`
    "utils
    ├── esbuild
    │   ├── escape-string-for-regex.ts
    │   ├── external-css-tree.spec.ts
    │   ├── external-css-tree.ts
    │   ├── inline-css-loader.ts
    │   ├── load-esbuild-plugins.ts
    │   └── renderring-utilities-exporter.ts
    ├── preview
    │   ├── hot-reloading
    │   ├── get-env-variables-for-preview-app.ts
    │   ├── index.ts
    │   ├── serve-static-file.spec.ts
    │   ├── serve-static-file.ts
    │   └── start-dev-server.ts
    ├── types
    │   ├── hot-reload-change.ts
    │   └── hot-reload-event.ts
    ├── conf.ts
    ├── email-clients.ts
    ├── get-emails-directory-metadata.spec.ts
    ├── get-emails-directory-metadata.ts
    ├── get-tracing-root-dir.spec.ts
    ├── get-tracing-root-dir.ts
    ├── get-ui-location.ts
    ├── index.ts
    ├── packageJson.ts
    ├── register-spinner-autostopping.spec.ts
    ├── register-spinner-autostopping.ts
    ├── spinner.spec.ts
    ├── spinner.ts
    ├── style-text.ts
    ├── tree.spec.ts
    └── tree.ts"
  `);
});
