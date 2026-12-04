# Editor lab: email-native model prototype

A local page that runs the current editor and the email-native model side by
side on the same documents, with the sent email rendered next to the canvas.

## Run it

From the repository root:

```sh
pnpm install
pnpm turbo run build --filter='@react-email/editor^...'
pnpm --filter @react-email/editor lab
```

Open http://localhost:5180. The header switches between **Current editor** and
**Email-native model** and between documents (abandoned cart, an 843 KB
document, a 1,001-level nested import, blank). The right pane is the HTML that
would be sent, re-rendered 250 ms after each edit. `?preview=0` hides it.

In the email-native model:

- The toolbar inserts sections, 2 or 3 column rows, images, buttons and
  dividers, and formats text.
- The inspector on the right edits whatever holds the caret. Its breadcrumb
  (Email / Section / Row / Column / block) picks the level, so a paragraph in
  a column and the column itself are separate targets.
- Every size is a typed number in px. Fonts are a typed list on the Email
  level, and Global CSS stays available for anything without a control.

## How it works

- `src/email-model/` holds the model: `emailBody > emailSection > (block |
  emailRow > emailColumn > block)`, with typed attributes instead of CSS
  strings.
- `components.tsx` is the one renderer. Sections, rows, columns, images,
  buttons and dividers are react-email components. The canvas node views
  render the same components to markup (cached per set of attributes) and
  ProseMirror fills in the content, so canvas and email share one box model.
- Text blocks stay plain Tiptap. Theme defaults come from one function that
  the canvas applies as a scoped stylesheet and the email inlines.
- `renderEmail(json)` renders the sent HTML from JSON alone, so it can run on
  the server instead of in the browser at autosave.
- `convertLegacyDocument(json)` imports documents of the current schema and
  promotes known Global CSS (fonts, heading weight) into typed settings.

## Benchmarks

With the lab running:

```sh
pnpm --filter @react-email/editor lab:fidelity   # 8 canvas vs sent checks
pnpm --filter @react-email/editor lab:perf -- --runs 3 --docs cart,large,deep
```

Results are written to `lab/bench/results/`. Set `CHROMIUM_PATH` to use a
specific Chromium build. `?fixture=<name>` loads a JSON file from
`BENCH_FIXTURES` (defaults to the shared engine-comparison fixtures folder).
