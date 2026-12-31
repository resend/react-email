import { parse, type StyleSheet } from 'css-tree';
import { getCustomProperties } from './get-custom-properties.js';
import { makeInlineStylesFor } from './make-inline-styles-for.js';

describe('makeInlineStylesFor()', async () => {
  it('works in simple use case', () => {
    const tailwindStyles = parse(`
      .bg-red-500 { background-color: #f56565; }
      .w-full { width: 100%; }
    `) as StyleSheet;

    expect(
      makeInlineStylesFor(
        tailwindStyles.children.toArray(),
        getCustomProperties(tailwindStyles),
      ),
    ).toMatchInlineSnapshot(`
      {
        "backgroundColor": "#f56565",
        "width": "100%",
      }
    `);
  });

  it('does basic local variable resolution', () => {
    const tailwindStyles = parse(`
      .btn {
        --btn-bg: #3490dc;
        --btn-text: #fff;
        background-color: var(--btn-bg);
        color: var(--btn-text);
        padding: 0.5rem 1rem;
        border-radius: 0.25rem;
      }
    `) as StyleSheet;

    expect(
      makeInlineStylesFor(
        tailwindStyles.children.toArray(),
        getCustomProperties(tailwindStyles),
      ),
    ).toMatchInlineSnapshot(`
      {
        "backgroundColor": "#3490dc",
        "borderRadius": "0.25rem",
        "color": "#fff",
        "padding": "0.5rem 1rem",
      }
    `);
  });

  it('strips Tailwind v4 variant-stacking var() refs with empty fallbacks', () => {
    // Tailwind v4 compiles `tabular-nums` to a font-variant-numeric value
    // where every optional variant slot is represented by an unresolved
    // var(--tw-..., ) with an empty fallback. Email clients do not support
    // CSS custom properties reliably, so these must collapse at inline time
    // (per CSS spec, an empty fallback resolves to empty string).
    const tailwindStyles = parse(`
      .tabular-nums {
        font-variant-numeric: var(--tw-ordinal,) var(--tw-slashed-zero,) var(--tw-numeric-figure,) tabular-nums var(--tw-numeric-fraction,);
      }
    `) as StyleSheet;

    expect(
      makeInlineStylesFor(
        tailwindStyles.children.toArray(),
        getCustomProperties(tailwindStyles),
      ),
    ).toMatchInlineSnapshot(`
      {
        "fontVariantNumeric": "tabular-nums",
      }
    `);
  });

  it('preserves user-authored empty-fallback var() refs (non --tw- prefix)', () => {
    // The collapse is scoped to Tailwind's --tw-* variant-stacking idiom.
    // A user-authored var(--my-color,) with an empty fallback must pass
    // through unchanged even though it syntactically matches the idiom --
    // the user opted into that semantic and the render target may define
    // --my-color at a higher scope.
    const userStyles = parse(`
      .thing {
        color: var(--my-color,);
        background: var(--brand,) var(--tw-custom,);
      }
    `) as StyleSheet;

    expect(
      makeInlineStylesFor(
        userStyles.children.toArray(),
        getCustomProperties(userStyles),
      ),
    ).toMatchInlineSnapshot(`
      {
        "background": "var(--brand,)",
        "color": "var(--my-color,)",
      }
    `);
  });

  it('collapses outer --tw-* var() that becomes empty after inner --tw-* var() collapses', () => {
    // Regression test for cubic-dev-ai P2 review on PR #3359:
    // pre-order traversal misses outer var(--tw-X, var(--tw-Y,)) because the
    // outer's fallback only becomes empty AFTER the inner collapses. Post-order
    // traversal fixes this.
    const tailwindStyles = parse(`
      .nested {
        font-variant-numeric: var(--tw-outer, var(--tw-inner,)) tabular-nums;
      }
    `) as StyleSheet;

    expect(
      makeInlineStylesFor(
        tailwindStyles.children.toArray(),
        getCustomProperties(tailwindStyles),
      ),
    ).toMatchInlineSnapshot(`
      {
        "fontVariantNumeric": "tabular-nums",
      }
    `);
  });

  it('falls back when a variable is set to a CSS-wide keyword', () => {
    const tailwindStyles = parse(`
      .text-shadow-lg {
        text-shadow: 0px 1px 2px var(--tw-text-shadow-color, black);
      }
      .text-shadow-initial {
        --tw-text-shadow-color: initial;
      }
      .bg-custom {
        background-color: var(--bg);
        --bg: initial;
      }
    `) as StyleSheet;

    expect(
      makeInlineStylesFor(
        tailwindStyles.children.toArray(),
        getCustomProperties(tailwindStyles),
      ),
    ).toMatchInlineSnapshot(`
      {
        "backgroundColor": "initial",
        "textShadow": "0px 1px 2px black",
      }
    `);
  });

  it('keeps an important declaration when a later rule sets the same property', () => {
    const tailwindStyles = parse(`
      .important { padding: 0.5rem !important; }
      .normal { padding: 1rem; color: red; }
    `) as StyleSheet;

    expect(
      makeInlineStylesFor(
        tailwindStyles.children.toArray(),
        getCustomProperties(tailwindStyles),
      ),
    ).toMatchInlineSnapshot(`
      {
        "color": "red",
        "padding": "0.5rem!important",
      }
    `);
  });

  it('lets a later important declaration replace an earlier important one', () => {
    const tailwindStyles = parse(`
      .first { padding: 0.5rem !important; }
      .second { padding: 1rem !important; }
    `) as StyleSheet;

    expect(
      makeInlineStylesFor(
        tailwindStyles.children.toArray(),
        getCustomProperties(tailwindStyles),
      ),
    ).toMatchInlineSnapshot(`
      {
        "padding": "1rem!important",
      }
    `);
  });

  it('keeps an important custom property when a later rule sets it', () => {
    const tailwindStyles = parse(`
      .important { --size: 0.5rem !important; padding: var(--size); }
      .normal { --size: 1rem; }
    `) as StyleSheet;

    expect(
      makeInlineStylesFor(
        tailwindStyles.children.toArray(),
        getCustomProperties(tailwindStyles),
      ),
    ).toMatchInlineSnapshot(`
      {
        "padding": "0.5rem",
      }
    `);
  });
});
