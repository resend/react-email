# @react-email/editor

## 1.9.3

### Patch Changes

- 7ec802f: Fix `require('@react-email/editor/core')` crashing when it is the first editor entry point loaded.
- d998f75: Strip control characters before checking pasted URL schemes and reject `data:image/svg+xml` images.
- 5943f7d: Fix typing, undo and paste becoming slow in long documents.
- e1aaad8: Build with TypeScript 7. The published types are equivalent and still work with TypeScript 5.
- Updated dependencies [0eddf08]
- Updated dependencies [69c87e4]
- Updated dependencies [ccff4c8]
- Updated dependencies [4596dfb]
- Updated dependencies [e7d8d72]
- Updated dependencies [08bbb2f]
- Updated dependencies [7be7f53]
- Updated dependencies [7d473db]
- Updated dependencies [e1aaad8]
  - react-email@6.11.24

## 1.9.2

### Patch Changes

- Updated dependencies [c06b2a8]
- Updated dependencies [1a7add6]
  - react-email@6.11.23

## 1.9.1

### Patch Changes

- bea0cbf: Show buttons on the canvas at the same size as in the sent email, and keep a button's line height above 120% in the sent email.
- f8978f8: `@import` in the theme's custom CSS does not load on the canvas. The sent email keeps it.
- bacaae0: Apply `@font-face` and `@keyframes` from the theme's custom CSS on the canvas, by keeping them outside the editor scope selector instead of nesting them where browsers drop them.
- 4ff129a: Fix the root, `/extensions` and `/ui` entry points failing to import under strict pnpm installs.
- 495529e: Keep repeated spaces the editor shows in the sent email, instead of letting email clients collapse them to one.
- Updated dependencies [ee14bba]
  - react-email@6.11.22

## 1.9.0

### Minor Changes

- 589b5d3: Add a way to customize the font family from the theme through some email-safe fonts.

## 1.8.17

### Patch Changes

- cef5270: Fix the theme's text size not reaching recipients: the body font size is now sent in `px`, so Apple Mail and Outlook show the same size as the editor instead of their own default.
- ec6b2f2: Show dividers on the canvas with the theme's thickness, the same as in the sent email.
- 82a1994: Fix changes to a selected divider's styles, such as its spacing, being ignored.
- 5cf10eb: Custom CSS no longer overrides theme styles in the editor canvas, matching the rendered email where theme styles are inlined
- d7fdb52: Give the link URL input in the bubble menu's link selector an accessible name.
- cef5270: Show body text at 16px on phones when the theme's font size is smaller, so emails stay readable in mobile email apps.
- 5f07a41: Expose the slash command menu to screen readers, so the highlighted option is announced as you move through it with the arrow keys.
- 24f12db: Keep blank lines the editor shows in the sent email: empty headings, empty bullets, lines with only spaces, and the line after a line break at the end of a block.
- Updated dependencies [cc221cc]
- Updated dependencies [b04d4b8]
- Updated dependencies [68d2574]
  - react-email@6.11.21

## 1.8.16

### Patch Changes

- 135f817: Give Inspector property controls and side and corner inputs accessible names.
- Updated dependencies [da5924f]
- Updated dependencies [efafe18]
- Updated dependencies [7ca4be4]
- Updated dependencies [48e223b]
- Updated dependencies [98723e4]
- Updated dependencies [aa76665]
- Updated dependencies [4963206]
  - react-email@6.11.20

## 1.8.15

### Patch Changes

- 2781ba8: Remove the `hast-util-from-html` dependency.
- Updated dependencies [5281e8b]
  - react-email@6.11.19

## 1.8.14

### Patch Changes

- 16c633f: Add `appendTo` and `options` props to `BubbleMenu.Root`. Since 1.8.10 they were no longer forwarded to the TipTap menu when passed as extra props.

## 1.8.13

### Patch Changes

- e77461c: Fix theme font sizes rendering larger or smaller than the size typed. They are still emitted in `em`, now relative to the parent size instead of a fixed 14px.
- Updated dependencies [f468f95]
  - react-email@6.11.18

## 1.8.12

### Patch Changes

- Updated dependencies [742923e]
- Updated dependencies [ec221a5]
  - react-email@6.11.17

## 1.8.11

### Patch Changes

- 20695c6: Even out the spacing around nested list items in the default themes. Top-level lists now have a bit more space above them.

## 1.8.10

### Patch Changes

- react-email@6.11.16

## 1.8.9

### Patch Changes

- Updated dependencies [07931a7]
  - react-email@6.11.15

## 1.8.8

### Patch Changes

- Updated dependencies [a560d38]
  - react-email@6.11.14

## 1.8.7

### Patch Changes

- a9123f3: Fix the bubble menu losing its layout and theme in Next.js 16.4 production builds with Turbopack. The `data-re-bubble-menu` attribute, `className` and `style` now go on an inner element, not on TipTap's positioned element.
- 1c0a117: Fix the Uppercase toggle in the inspector text panel so it shows as pressed when the selection has the uppercase mark.
- Updated dependencies [bd2ca02]
- Updated dependencies [c2b937f]
  - react-email@6.11.13

## 1.8.6

### Patch Changes

- Updated dependencies [303f790]
  - react-email@6.11.12

## 1.8.5

### Patch Changes

- 8503517: Fix pasted or dragged content nesting a second container and theme inside the email body.
- d1e3c79: Select all (Mod-a) in the email body now selects the body instead of the whole document.

## 1.8.4

### Patch Changes

- Updated dependencies [9f75920]
  - react-email@6.11.11

## 1.8.3

### Patch Changes

- Updated dependencies [64fa975]
- Updated dependencies [f20a697]
  - react-email@6.11.10

## 1.8.2

### Patch Changes

- 927ce0d: The bubble menu, slash command menu, inspector and placeholder styles now use logical CSS properties, so they mirror correctly when the editor sits in a right-to-left (`dir="rtl"`) page. Left-to-right layouts are unchanged.
- Updated dependencies [bc2becd]
- Updated dependencies [44169a6]
- Updated dependencies [de32c06]
- Updated dependencies [d38e9a2]
  - react-email@6.11.9

## 1.8.1

### Patch Changes

- Updated dependencies [2cf6a55]
- Updated dependencies [e3121ee]
  - react-email@6.11.8

## 1.8.0

### Minor Changes

- 36b931d: add a `pretty` option to `composeReactEmail` (defaults to `true`). Pass `pretty: false` to skip the Prettier pass when only `unformattedHtml` is needed; `html` then equals `unformattedHtml`. Prettier is slow on large emails and overflows the call stack on very deeply nested layouts (e.g. Stripo or Mailchimp imports), which made the whole compose reject even though the caller never used the formatted output.

## 1.7.22

### Patch Changes

- Updated dependencies [d8a0778]
- Updated dependencies [2b3d241]
  - react-email@6.11.7

## 1.7.21

### Patch Changes

- 8270604: Skip the deferred class, style and alignment resets on Enter when the editor is destroyed before the next frame, and raise the tiptap ranges to ^3.32.2

## 1.7.20

### Patch Changes

- 5a6605d: Keep the default button readable in Apple Mail dark mode by serializing a pure black background as `#010101` and pinning a light label with `-webkit-text-fill-color`.

## 1.7.19

### Patch Changes

- 7ccccf8: Load the Prism grammars a code block language depends on, and resolve language aliases, before highlighting it. `shell` code blocks now highlight as Bash, and a `php` block no longer loads PHP without `markup-templating`, which made every later highlight on the page throw.

## 1.7.18

### Patch Changes

- c3354ea: Load react-email's `CodeBlock`, with its Prism grammars and themes, only when an email with a code block is rendered, instead of in every bundle that mounts the editor.

## 1.7.17

### Patch Changes

- 10e9b0c: Bump `@tiptap/*` to 3.32.0.
- Updated dependencies [a959dbb]
  - react-email@6.11.6

## 1.7.16

### Patch Changes

- react-email@6.11.5

## 1.7.15

### Patch Changes

- Updated dependencies [499caa6]
  - react-email@6.11.4

## 1.7.14

### Patch Changes

- cf6ab43: The slash command menu no longer throws `Cannot read properties of null (reading 'left')` when its anchor leaves the DOM while the menu is still open.
  - react-email@6.11.3

## 1.7.13

### Patch Changes

- Updated dependencies [7190dca]
- Updated dependencies [63f159a]
  - react-email@6.11.2

## 1.7.12

### Patch Changes

- Updated dependencies [54769fc]
- Updated dependencies [6926bac]
  - react-email@6.11.1

## 1.7.11

### Patch Changes

- 7d6ec3c: Run the slash command that was clicked when the categories are displayed out of array order.

## 1.7.10

### Patch Changes

- Updated dependencies [0432f96]
  - react-email@6.11.0

## 1.7.9

### Patch Changes

- Updated dependencies [e9939f0]
- Updated dependencies [1b45ed0]
  - react-email@6.10.0

## 1.7.8

### Patch Changes

- 91feb4b: Show the placeholder text on empty headings.

## 1.7.7

### Patch Changes

- f8bf344: fix table header cells being dropped when rendering to send HTML

## 1.7.6

### Patch Changes

- cd3b7f1: Fix the bubble menu's Left alignment button never reading as active for left-aligned (default) content, persist an explicit left alignment to the HTML, and resolve inherited alignment from aligned ancestors (for example a paragraph inside a center-aligned table cell) so the button no longer reports `left` while the content is visually centered.
- Updated dependencies [0250981]
  - react-email@6.9.5

## 1.7.5

### Patch Changes

- react-email@6.9.4

## 1.7.4

### Patch Changes

- 62eb793: Buttons now render with `box-sizing: border-box`, so a full-width padded button no longer overflows its container in delivered emails. Buttons with an explicit size plus padding render slightly smaller, matching the canvas.

## 1.7.3

### Patch Changes

- react-email@6.9.3

## 1.7.2

### Patch Changes

- b039b36: Preserve paragraph `style` and `class` attributes when splitting a paragraph with Enter

## 1.7.1

### Patch Changes

- react-email@6.9.2

## 1.7.0

### Minor Changes

- 45404a5: make the container center aligned on the basic theme

## 1.6.14

### Patch Changes

- 730b2ca: Fix duplicated containers when the enforcer races collaborative sync

## 1.6.13

### Patch Changes

- 7cc03ce: remove padding and margin reset from body style reset

## 1.6.12

### Patch Changes

- 2f595da: Fix code blocks losing their theme, language and styling when an email is imported back into the editor.
- 81380ef: Make body margin and padding theme-driven instead of hardcoded on the email `<Body>`. The `minimal` theme's body panel now includes a Margin input and defaults its padding inputs to `0`, so body spacing is visible and editable in the inspector and can be overridden per document. The `basic` theme keeps its `margin: 0; padding: 0` body reset with unchanged output.

## 1.6.11

### Patch Changes

- Updated dependencies [ea02028]
- Updated dependencies [60c96a6]
  - react-email@6.9.1

## 1.6.10

### Patch Changes

- react-email@6.9.0

## 1.6.9

### Patch Changes

- 8e7964a: Zeroed composed body margins

## 1.6.8

### Patch Changes

- react-email@6.8.1

## 1.6.7

### Patch Changes

- 32d8d95: fix: apply inline styles stored on the `code` mark when composing the email

  The `code` mark's serializer only read styles from the text node's attrs, so inline CSS captured on the mark itself (e.g. background, padding, or font styles imported from existing HTML) was dropped from the composed email. The mark's `style` attr is now merged into the rendered `<code>` element.

- 87e8005: fix: skip editor-only filler paragraphs when composing the email

  The trailing empty paragraph the editor appends after a table or section (and the schema filler inside an otherwise empty cell) no longer renders as extra vertical space in the composed email. Intentional blank lines — empty paragraphs that follow a paragraph — are still rendered.

- Updated dependencies [9605c04]
- Updated dependencies [d7743bc]
- Updated dependencies [7b32bf6]
  - react-email@6.8.0

## 1.6.6

### Patch Changes

- Updated dependencies [b448c3b]
  - react-email@6.7.0

## 1.6.5

### Patch Changes

- 86d235d: Remove dangling CSS file exports in package definition
- Updated dependencies [bc2f7e3]
  - react-email@6.6.9

## 1.6.4

### Patch Changes

- d89be14: Fix bubble menus and the Inspector losing the editor selection on click. The `FocusScopes` registry was wiped on every plugin reconfiguration; it now persists until the plugin is removed or the editor is destroyed.
- Updated dependencies [dca3c01]
  - react-email@6.6.8

## 1.6.3

### Patch Changes

- Updated dependencies [6a5ff2a]
- Updated dependencies [4cf4c72]
- Updated dependencies [fa77d55]
- Updated dependencies [fa52a04]
- Updated dependencies [fc8318c]
  - react-email@6.6.7

## 1.6.2

### Patch Changes

- 6313b3c: Avoid React key warnings when exporting editor content containing marked text. Serialized email nodes are now keyed at the mapped result boundary, so marks like bold, italic, and links no longer produce missing-key warnings during email export.

## 1.6.1

### Patch Changes

- 94bd4c8: Fix invalid `TextSelection` on blur. Clearing the selection on blur used `TextSelection.create(doc, 0)`, which resolves to the doc node (no inline content) and made ProseMirror log "TextSelection endpoint not pointing into a node with inline content (doc)". It now uses `Selection.atStart(doc)`, which resolves to the first valid cursor position.
- Updated dependencies [b4ac0d5]
- Updated dependencies [cb3c468]
  - react-email@6.6.6

## 1.6.0

### Minor Changes

- b897235: preserve image styles when replacing an image node

## 1.5.10

### Patch Changes

- f5eae02: Keep native list markers visible in dark-mode mail clients. Apple Mail / iOS auto-darken light emails by recoloring text but leave `list-style` markers at their original color, so bullets vanished on the darkened background. The serialized email head now ships a `prefers-color-scheme: dark` rule that gives `li::marker` an explicit color.

## 1.5.9

### Patch Changes

- react-email@6.6.5

## 1.5.8

### Patch Changes

- Updated dependencies [f8279be]
  - react-email@6.6.4

## 1.5.7

### Patch Changes

- react-email@6.6.3

## 1.5.6

### Patch Changes

- Updated dependencies [437c414]
  - react-email@6.6.2

## 1.5.5

### Patch Changes

- d6956c8: Fix the Strikethrough button in the typography inspector throwing "There is no mark type named 'line-through'". The `FORMAT_ITEMS` entry now uses the tiptap mark name `strike` instead of the CSS `text-decoration` value `line-through`.
- Updated dependencies [21bac49]
  - react-email@6.6.1

## 1.5.4

### Patch Changes

- Updated dependencies [16ff94c]
  - react-email@6.6.0

## 1.5.3

### Patch Changes

- Updated dependencies [d47825a]
- Updated dependencies [3875d2a]
  - react-email@6.5.0

## 1.5.2

### Patch Changes

- 0963d30: scrub `javascript:`, `vbscript:`, and non-image `data:` URLs from pasted HTML and drop `script`, `iframe`, `object`, `embed`, `meta`, and `base` elements. This pass now runs on every paste; previously, content carrying the editor's `node-*` class marker took a fast-path that skipped sanitization entirely and could be spoofed by hosting attacker HTML with the same class name. Legitimate intra-editor copy/paste still round-trips `class`, `style`, and `data-*` attributes as before.

## 1.5.1

### Patch Changes

- Updated dependencies [ba99365]
  - react-email@6.4.0

## 1.5.0

### Minor Changes

- 3353e03: expose the unformatted (non-prettified) HTML from `composeReactEmail` as a new `unformattedHtml` field on the result. The existing `html` field is unchanged and still Prettier-formatted. Consumers that persist or send the email should prefer `unformattedHtml`, since `pretty()` indentation can inflate the byte size by 5–10× on deeply-nested table layouts (e.g. exports from Stripo or Mailchimp) and pushes the output past Gmail's 102 KB clipping threshold.

## 1.4.8

### Patch Changes

- f355fba: prevent prototype pollution in the email-theming plugin by building `cssJS` and merged theme objects from `Object.create(null)` so attacker-controlled `__proto__`, `constructor`, or `prototype` keys in panel-style input become regular own properties instead of mutating `Object.prototype`
  - react-email@6.3.3

## 1.4.7

### Patch Changes

- Updated dependencies [fbda5c8]
  - react-email@6.3.2

## 1.4.6

### Patch Changes

- Updated dependencies [c610dc0]
  - react-email@6.3.1

## 1.4.5

### Patch Changes

- react-email@6.3.0

## 1.4.4

### Patch Changes

- Updated dependencies [06f1d05]
- Updated dependencies [192d82a]
  - react-email@6.2.0

## 1.4.3

### Patch Changes

- Updated dependencies [1a61cb0]
  - react-email@6.1.5

## 1.4.2

### Patch Changes

- 962f753: Hide rich text bubble menu options when inline code is active

## 1.4.1

### Patch Changes

- 5c6c805: Blocks typing over the divider block and by mistake removing it from the content.
- Updated dependencies [1c386ce]
- Updated dependencies [ad6a9de]
  - react-email@6.1.4

## 1.4.0

### Minor Changes

- 1718669: Enable single columns deletion, and columns focus improvements.

## 1.3.10

### Patch Changes

- react-email@6.1.3

## 1.3.9

### Patch Changes

- react-email@6.1.2

## 1.3.8

### Patch Changes

- 9e4a577: reset styles for divider

## 1.3.7

### Patch Changes

- Updated dependencies [3c62bd0]
  - react-email@6.1.1

## 1.3.6

### Patch Changes

- Updated dependencies [47eeece]
  - react-email@6.1.0

## 1.3.5

### Patch Changes

- Updated dependencies [65525e0]
  - react-email@6.0.8

## 1.3.4

### Patch Changes

- Updated dependencies [87a2486]
  - react-email@6.0.7

## 1.3.3

### Patch Changes

- bbc9293: Source editor node defaults from the email theme reset.
- Updated dependencies [84bb7ab]
  - react-email@6.0.6

## 1.3.2

### Patch Changes

- dbd400d: fix bubble menu's node selector closing bubble menu

## 1.3.1

### Patch Changes

- react-email@6.0.5

## 1.3.0

### Minor Changes

- 26849a1: new cellspacing attribute for columns node, remove the gap for columns from default css

## 1.2.2

### Patch Changes

- 7b8df09: Clear the injected global CSS `<style>` element when the user empties global CSS in the editor. Previously, deleting all global CSS at once left the previously injected rules in the DOM, so the email editor preview kept showing stale styles.
- Updated dependencies [96af3a7]
- Updated dependencies [5cf57ae]
  - react-email@6.0.4

## 1.2.1

### Patch Changes

- Updated dependencies [bb51e5e]
  - react-email@6.0.3

## 1.2.0

### Minor Changes

- f2a8a42: - Add the `FocusScopes` extension to replace provider-based editor focus tracking.
  - Always wrap bubble menus and slash commands with editor focus scopes.
  - Improve reliability when handling `focusout` events from menus, inspector controls, and remounted focused elements.

### Patch Changes

- Updated dependencies [63b6e71]
  - react-email@6.0.2

## 1.1.2

### Patch Changes

- Updated dependencies [599b8c5]
  - react-email@6.0.1

## 1.1.1

### Patch Changes

- 2377e89: Emit active EmailTheming link styles in the Link mark's `renderHTML` so plain links carry inline color + underline in exported HTML. User inline styles still take precedence via the CSS cascade. `RESET_MINIMAL.link` now also ships `#0670DB` + underline.

## 1.1.0

### Minor Changes

- f5b1338: add image bubble menu edit-link form and unlink button

### Patch Changes

- 1be5684: Do not preserve button href through HTML round-trip

## 1.0.2

### Patch Changes

- 4155ec9: fix slash command scrollbar extending past rounded corners

## 1.0.1

### Patch Changes

- 8e4226a: introduce paragraph option to the custom theme property

## 1.0.0

### Major Changes

- 3ea987b: avoid injecting undefined css values
- abb7e8d: add `getEmailHTML()` and `getEmailText()` to `EmailEditorRef`, remove `getHTML()`, rename `onChange` to `onUpdate`

### Minor Changes

- 274647c: add placeholder style
- c95a1e5: add `onUploadImage` prop to `EmailEditor` and merge image paste/drop handlers into a single plugin
- 783f16f: don't add an extra focus scope provider if there's already one present above Inspector.Root
- 18323bd: add trailing nodes for columns and sections
- 73ae830: New `ThemeConfig` API for custom theming

### Patch Changes

- 766cc41: remove placeholder from starter kit, keep it in standalone editor
- 08c2865: Add `children` prop to `EmailEditor` for composing UI like the Inspector sidebar inside the editor context
- ca6a71d: Render Table as a native `<table>` instead of `Section` to fix invalid `<tr>` inside `<td>` nesting in email output
- 289290b: improved default for inspector
- 7d587f3: Align `EmailEditor`'s `onReady` callback with `onUpdate` so it receives `EmailEditorRef`
- 07fb6f0: fix color pickers closing and not letting drag happen in root node
- 29a2cd9: remove line height from default inbox styles
- c9cfb15: `InspectorBreadcrumbSegment.node` is now always a `FocusedNode`; exports `getNodeMeta` for custom breadcrumb label/icon mapping.
- f3f988b: collapse `SlashCommand.Root` into `SlashCommand` and stop exporting internal `CommandList`/`CommandListProps`. Replace `<SlashCommand.Root ...>` with `<SlashCommand ...>`.
- Updated dependencies [a3a15ea]
- Updated dependencies [d0a7a52]
  - react-email@6.0.0

## 0.0.0-canary.51

### Major Changes

- abb7e8d: add `getEmailHTML()` and `getEmailText()` to `EmailEditorRef`, remove `getHTML()`, rename `onChange` to `onUpdate`

### Patch Changes

- 766cc41: remove placeholder from starter kit, keep it in standalone editor
- ca6a71d: Render Table as a native `<table>` instead of `Section` to fix invalid `<tr>` inside `<td>` nesting in email output
- 7d587f3: Align `EmailEditor`'s `onReady` callback with `onUpdate` so it receives `EmailEditorRef`
- 07fb6f0: fix color pickers closing and not letting drag happen in root node
  - react-email@6.0.0-canary.2

## 0.0.0-canary.50

### Major Changes

- 3ea987b: avoid injecting undefined css values

### Minor Changes

- 274647c: add placeholder style
- c95a1e5: add `onUploadImage` prop to `EmailEditor` and merge image paste/drop handlers into a single plugin
- 783f16f: don't add an extra focus scope provider if there's already one present above Inspector.Root
- 18323bd: add trailing nodes for columns and sections

### Patch Changes

- 29a2cd9: remove line height from default inbox styles
- f3f988b: collapse `SlashCommand.Root` into `SlashCommand` and stop exporting internal `CommandList`/`CommandListProps`. Replace `<SlashCommand.Root ...>` with `<SlashCommand ...>`.
  - react-email@6.0.0-canary.1

## 0.0.0-canary.49

### Patch Changes

- 08c2865: Add `children` prop to `EmailEditor` for composing UI like the Inspector sidebar inside the editor context
- Updated dependencies [a3a15ea]
- Updated dependencies [d0a7a52]
  - react-email@6.0.0-canary.0
