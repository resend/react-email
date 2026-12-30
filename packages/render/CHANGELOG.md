# @react-email/render

## 2.3.3

### Patch Changes

- 39812d3: Make `toPlainText` and `render` with `plainText: true` convert typical emails to text two to three times faster when no conversion options are passed.
- abd872e: fix `pretty` breaking `<![endif]-->` over two lines when inline content follows an Outlook conditional comment
- e1aaad8: Build with TypeScript 7. The published types are equivalent and still work with TypeScript 5.

## 2.3.2

### Patch Changes

- 12bc64c: fix(render): leave the `<title>` out of plain text, so `<Preview>` text no longer leads the plain-text version when the title renders inside `<body>`, as it does on React 18

## 2.3.1

### Patch Changes

- a126e56: Match HTML attribute names case-insensitively in unstable plain-text conversion, preserving link URLs, ordered-list offsets, and skip annotations.
- f147c14: Skip HTML comments and dedupe matching link URLs in unstable plain-text conversion.

## 2.3.0

### Minor Changes

- fe6b066: Put each table cell on its own line in plain text output, so `Row`/`Column` content no longer runs together

## 2.2.0

### Minor Changes

- 8748196: Update `html-to-text` to v10. The minimum supported Node.js version is now 20.19.0, matching `react-email`.

## 2.1.1

### Patch Changes

- f356e81: `render` now only loads `prettier` when `pretty: true` is used, so rendering without it no longer fails with "Failed to load external module prettier" in Next.js dev with Turbopack on Bun

## 2.1.0

### Minor Changes

- ba96cfa: introduce new `unstableToPlainText` and `unstableTextConversion` that sidesteps html-to-text

### Patch Changes

- 58d8c08: feat: add `data-text-format="dataTable"` to render tables as aligned columns in plain text

## 2.0.10

### Patch Changes

- c300cfb: Strip React's auto-injected `<link rel="preload" as="image">` resource hints from rendered email HTML. React adds one to the document `<head>` for every `<img>` during SSR, but email clients ignore preload hints, so they were just noise in the output. Other `<link>` tags (stylesheets, fonts, user-authored non-image preloads) are left untouched.

## 2.0.9

### Patch Changes

- 60a5b09: Add npm support metadata for the package homepage and issue tracker.

## 2.0.8

### Patch Changes

- e0e896f: Strip nul bytes from React 18 `renderToPipeableStream` output to prevent emails with multi-byte characters from being truncated.

## 2.0.7

### Patch Changes

- 7fc539d: fix export map ordering between convex and node

## 2.0.7-canary.0

### Patch Changes

- 7fc539d: fix export map ordering between convex and node

## 2.0.6

### Patch Changes

- f6cfef0: fix: await stream.allReady before reading renderToReadableStream output

## 2.0.5

### Patch Changes

- ecfc141: fix process crashes in client errors

## 2.0.4

### Patch Changes

- 635dc8f: fix ErrorBoundary breaking server rendering

## 2.0.3

### Patch Changes

- 366ae71: fix render going into client side rendering and breaking emails silently

## 2.0.2

### Patch Changes

- 159f6e4: fix custom selectors overwriting the ones we defined
- 12ff166: fix pipeable stream errors not being handled

## 2.0.2-canary.0

### Patch Changes

- 159f6e4: fix custom selectors overwriting the ones we defined

## 2.0.1

### Patch Changes

- 42aca9f: add fallback for m.default when importing react-dom
- 8b7a660: remove use of devEngines which npm detects

## 2.0.1-canary.0

### Patch Changes

- 42aca9f: add fallback for m.default when importing react-dom

## 2.0.0

### Major Changes

- 84e4e9e: Removes deprecated `renderAsync`.

  ## Migration

  Replace `renderAsync` with `render`. It should be a drop-in replacement, without any issues.

### Patch Changes

- dfe1477: Remove unused `react-promise-suspense`

## 2.0.0-canary.1

### Patch Changes

- dfe1477: Remove unused `react-promise-suspense`

## 2.0.0-canary.0

### Major Changes

- 84e4e9e: Removes deprecated `renderAsync`.

  ## Migration

  Replace `renderAsync` with `render`. It should be a drop-in replacement, without any issues.

## 1.4.0

### Minor Changes

- 4205615: disable wordwrap in `toPlainText` by default

## 1.3.2

### Patch Changes

- afe328b: fallback to renderToPipeableSream when WritableStream is unavailable

## 1.3.2-canary.0

### Patch Changes

- afe328b: fallback to renderToPipeableSream when WritableStream is unavailable

## 1.3.1

### Patch Changes

- e3f75cf: fixed multi-byte characters causing problems during stream reading

## 1.3.0

### Minor Changes

- ca13220: fix link duplication in plain text mode

## 1.2.3

### Patch Changes

- 4e43552: use edge exports in convex runtime

## 1.2.2

### Patch Changes

- 174f9cd: fix builds failing with esbuild and react-dom@18

## 1.2.1

### Patch Changes

- 036c46c: fix MessageChannel errors on edge environments

## 1.2.0

### Minor Changes

- fc2f407: add toPlainText utility and deprecate plainText option on `render`

## 1.1.4

### Patch Changes

- f5f35f1: fix hydration markers on React canary/Next.js latest when rendering large email templates

## 1.1.3

### Patch Changes

- 19cc59c: fix browser version including errors in the output instead of throwing them

## 1.1.3-canary.0

### Patch Changes

- e22cc83: fix browser version including errors in the output instead of throwing them

## 1.1.2

### Patch Changes

- c6c03a4: fix react-dom/server import for the browser and some bundlers
- e4598ab: Fixes `pretty` option breaking CJS projects
- faa6944: accept React.ReactNode instead of React.ReactElement

## 1.1.2-canary.0

### Patch Changes

- 0405e2b: fix react-dom/server import for the browser and some bundlers

## 1.1.1

### Patch Changes

- a77ef6f: fix preview being rendered in plain-text

## 1.1.1-canary.0

### Patch Changes

- 57ddfd9: fix react-dom/server import for the browser and some bundlers

## 1.1.0

### Minor Changes

- 5d153a3: Deprecate the `pretty` option for `render` in favor of standalone `pretty` function

### Patch Changes

- 9aa033c: Use range of versions for dependencies

## 1.1.0-canary.1

### Patch Changes

- 9b1adb0: Use range of versions for dependencies

## 1.1.0-canary.0

### Minor Changes

- 32372da: Deprecate the `pretty` option for `render` in favor of standalone `pretty` function

## 1.0.6

### Patch Changes

- f4c5456: Update dependencies: `prettier@3.5.3`

## 1.0.5

### Patch Changes

- caa49b3: Fix extra `<` characters being kept when rendering if mso comments under certain conditions
- 337ac4e: Fix pretty option breaking button components
- b44c937: Fix unstable rendering when prettifying with the Preview component

## 1.0.5-canary.1

### Patch Changes

- dfc49b5: Fix extra `<` characters being kept when rendering if mso comments under certain conditions
- 301f54b: Fix unstable rendering when prettifying with the Preview component

## 1.0.5-canary.0

### Patch Changes

- ed2fa33: Fix pretty option breaking button components

## 1.0.4

### Patch Changes

- 1ff196a: Update prettier dependency.

## 1.0.3

### Patch Changes

- 467af4e: Use peerDependencies for react and react-dom
- b34aa90: Move react and react-dom to just dependencies for better DX
- da3e719: Use prettier's stadalone API instead of js-beautify
- fd3b9de: Remove uncessary destructuring of react-dom/server

## 1.0.3-canary.3

### Patch Changes

- 467af4e: Use peerDependencies for react and react-dom

## 1.0.3-canary.2

### Patch Changes

- 2ebf17f: Use prettier's stadalone API instead of js-beautify

## 1.0.3-canary.1

### Patch Changes

- 0f32e50: Remove uncessary destructuring of react-dom/server

## 1.0.3-canary.0

### Patch Changes

- f7833da: Move react and react-dom to just dependencies for better DX

## 1.0.2

### Patch Changes

- 4627675: Fix null characters in between chunks when using high-density characters

## 1.0.2-canary.0

### Patch Changes

- 0fab161: Fix null characters in between chunks when using high-density characters

## 1.0.1

### Patch Changes

- 7481b12: Add a wrapping Suspense to all email templates before rendering

## 1.0.0

### Major Changes

- f9483ec: Deprecated `renderAsync` and made `render` itself always async

  ## Why

  Three reasons:
  1. Better support of NextJS's latest versions
  2. Being ready for future React API deprecations
  3. Support for Suspense which allows for using async inside components

  See https://github.com/resend/react-email/discussions/1144 for more info.

  ## How to upgrade

  If you are using the old `render`, you will need to now treat the Promise
  that comes out of it, as it is now async. If you are using `renderAsync`,
  you can replace it with `render` and things should work the same.

### Patch Changes

- 3caaf53: Updated peer dependencies to allow for React 19 release candidated and React 19 itself

## 1.0.0-canary.1

### Major Changes

- 3f67038: Deprecated `renderAsync` and made `render` itself always async

  ## Why

  Three reasons:
  1. Better support of NextJS's latest versions
  2. Being ready for future React API deprecations
  3. Support for Suspense which allows for using async inside components

  See https://github.com/resend/react-email/discussions/1144 for more info.

  ## How to upgrade

  If you are using the old `render`, you will need to now treat the Promise
  that comes out of it, as it is now async. If you are using `renderAsync`,
  you can replace it with `render` and things should work the same.

## 0.0.18-canary.0

### Patch Changes

- a1c016b: Updated peer dependencies to allow for React 19 release candidated and React 19 itself
