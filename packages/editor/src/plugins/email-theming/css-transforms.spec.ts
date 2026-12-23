import { afterEach, describe, expect, it } from 'vitest';
import {
  injectGlobalPlainCss,
  injectThemeCss,
  mergeCssJs,
  splitTopLevelAtRules,
  transformToCssJs,
} from './css-transforms';
import { DEFAULT_INBOX_FONT_SIZE_PX } from './themes';
import type { CssJs, PanelGroup } from './types';

describe('transformToCssJs', () => {
  it('returns empty object for non-array input', () => {
    const result = transformToCssJs(
      null as unknown as Parameters<typeof transformToCssJs>[0],
      DEFAULT_INBOX_FONT_SIZE_PX,
    );
    expect(result).toEqual({});

    const result2 = transformToCssJs(
      undefined as unknown as Parameters<typeof transformToCssJs>[0],
      DEFAULT_INBOX_FONT_SIZE_PX,
    );
    expect(result2).toEqual({});

    const result3 = transformToCssJs(
      'not-an-array' as unknown as Parameters<typeof transformToCssJs>[0],
      DEFAULT_INBOX_FONT_SIZE_PX,
    );
    expect(result3).toEqual({});
  });

  it('returns empty object for empty array', () => {
    const result = transformToCssJs([], DEFAULT_INBOX_FONT_SIZE_PX);
    expect(result).toEqual({});
  });

  it('transforms basic styles without units', () => {
    const styles: PanelGroup[] = [
      {
        title: 'Basic',
        inputs: [
          {
            label: 'Color',
            type: 'color',
            value: '#FF0000',
            prop: 'color',
            classReference: 'body',
          },
          {
            label: 'Background',
            type: 'color',
            value: '#FFFFFF',
            prop: 'backgroundColor',
            classReference: 'container',
          },
        ],
      },
    ];

    const result = transformToCssJs(styles, DEFAULT_INBOX_FONT_SIZE_PX);
    expect(result).toEqual({
      body: { color: '#FF0000' },
      container: { backgroundColor: '#FFFFFF' },
    });
  });

  it('appends units to numeric values', () => {
    const styles: PanelGroup[] = [
      {
        title: 'With Units',
        inputs: [
          {
            label: 'Width',
            type: 'number',
            value: 100,
            unit: 'px',
            prop: 'width',
            classReference: 'container',
          },
          {
            label: 'Height',
            type: 'number',
            value: 200,
            unit: 'px',
            prop: 'height',
            classReference: 'container',
          },
        ],
      },
    ];

    const result = transformToCssJs(styles, DEFAULT_INBOX_FONT_SIZE_PX);
    expect(result).toEqual({
      container: { width: '100px', height: '200px' },
    });
  });

  it('keeps the body fontSize in px', () => {
    const styles: PanelGroup[] = [
      {
        title: 'Font Size',
        inputs: [
          {
            label: 'Font Size',
            type: 'number',
            value: 26,
            unit: 'px',
            prop: 'fontSize',
            classReference: 'body',
          },
        ],
      },
    ];

    const result = transformToCssJs(styles, DEFAULT_INBOX_FONT_SIZE_PX);
    expect(result).toEqual({
      body: { fontSize: '26px' },
    });
  });

  it('includes container background when body is not white', () => {
    const styles: PanelGroup[] = [
      {
        title: 'Body',
        inputs: [
          {
            label: 'Background',
            type: 'color',
            value: '#F0F0F0',
            prop: 'backgroundColor',
            classReference: 'body',
          },
        ],
      },
      {
        title: 'Container',
        inputs: [
          {
            label: 'Background',
            type: 'color',
            value: '#FFFFFF',
            prop: 'backgroundColor',
            classReference: 'container',
          },
        ],
      },
    ];

    const result = transformToCssJs(styles, DEFAULT_INBOX_FONT_SIZE_PX);
    expect(result).toEqual({
      body: { backgroundColor: '#F0F0F0' },
      container: { backgroundColor: '#FFFFFF' },
    });
  });

  it('includes non-black text colors for body', () => {
    const styles: PanelGroup[] = [
      {
        title: 'Body',
        inputs: [
          {
            label: 'Color',
            type: 'color',
            value: '#333333',
            prop: 'color',
            classReference: 'body',
          },
        ],
      },
    ];

    const result = transformToCssJs(styles, DEFAULT_INBOX_FONT_SIZE_PX);
    expect(result).toEqual({
      body: { color: '#333333' },
    });
  });

  it('handles mixed input types and properties', () => {
    const styles: PanelGroup[] = [
      {
        title: 'Mixed Properties',
        inputs: [
          {
            label: 'Width',
            type: 'number',
            value: 600,
            unit: 'px',
            prop: 'width',
            classReference: 'container',
          },
          {
            label: 'Align',
            type: 'select',
            value: 'center',
            prop: 'align',
            classReference: 'container',
          },
          {
            label: 'Background',
            type: 'color',
            value: '#F5F5F5',
            prop: 'backgroundColor',
            classReference: 'container',
          },
        ],
      },
    ];

    const result = transformToCssJs(styles, DEFAULT_INBOX_FONT_SIZE_PX);
    expect(result).toEqual({
      container: {
        width: '600px',
        align: 'center',
        backgroundColor: '#F5F5F5',
      },
    });
  });

  it('handles multiple class references', () => {
    const styles: PanelGroup[] = [
      {
        title: 'Multiple Classes',
        inputs: [
          {
            label: 'Body Color',
            type: 'color',
            value: '#333333',
            prop: 'color',
            classReference: 'body',
          },
          {
            label: 'Link Color',
            type: 'color',
            value: '#0066CC',
            prop: 'color',
            classReference: 'link',
          },
          {
            label: 'Button Background',
            type: 'color',
            value: '#000000',
            prop: 'backgroundColor',
            classReference: 'button',
          },
        ],
      },
    ];

    const result = transformToCssJs(styles, DEFAULT_INBOX_FONT_SIZE_PX);
    expect(result).toEqual({
      body: { color: '#333333' },
      link: { color: '#0066CC' },
      button: { backgroundColor: '#000000' },
    });
  });

  it('handles string values with units', () => {
    const styles: PanelGroup[] = [
      {
        title: 'String Values',
        inputs: [
          {
            label: 'Width',
            type: 'number',
            value: 'auto',
            unit: 'px',
            prop: 'width',
            classReference: 'button',
          },
        ],
      },
    ];

    const result = transformToCssJs(styles, DEFAULT_INBOX_FONT_SIZE_PX);
    expect(result).toEqual({
      button: { width: 'auto' }, // Should not append unit for string values
    });
  });

  it('handles complex nested structure', () => {
    const styles: PanelGroup[] = [
      {
        title: 'Complex Theme',
        inputs: [
          {
            label: 'Body Background',
            type: 'color',
            value: '#FFFFFF',
            prop: 'backgroundColor',
            classReference: 'body',
          },
          {
            label: 'Container Background',
            type: 'color',
            value: '#FFFFFF',
            prop: 'backgroundColor',
            classReference: 'container',
          },
          {
            label: 'Container Width',
            type: 'number',
            value: 600,
            unit: 'px',
            prop: 'width',
            classReference: 'container',
          },
          {
            label: 'Padding Left',
            type: 'number',
            value: 20,
            unit: 'px',
            prop: 'paddingLeft',
            classReference: 'container',
          },
          {
            label: 'Padding Right',
            type: 'number',
            value: 20,
            unit: 'px',
            prop: 'paddingRight',
            classReference: 'container',
          },
          {
            label: 'Body Font Size',
            type: 'number',
            value: 16,
            unit: 'px',
            prop: 'fontSize',
            classReference: 'body',
          },
          {
            label: 'Body Color',
            type: 'color',
            value: '#000000',
            prop: 'color',
            classReference: 'body',
          },
        ],
      },
    ];

    const result = transformToCssJs(styles, DEFAULT_INBOX_FONT_SIZE_PX);
    expect(result).toEqual({
      body: {
        backgroundColor: '#FFFFFF',
        color: '#000000',
        fontSize: '16px',
      },
      container: {
        backgroundColor: '#FFFFFF',
        width: '600px',
        paddingLeft: '20px',
        paddingRight: '20px',
      },
    });
  });
});

describe('injectThemeCss', () => {
  const STYLE_ID = 'inject-theme-css-test';

  afterEach(() => {
    document.getElementById(STYLE_ID)?.remove();
  });

  it('maps body styles directly to the scope selector', () => {
    injectThemeCss(
      {
        body: { backgroundColor: '#f0f0f0' },
        container: { width: '600px' },
      } as CssJs,
      { styleId: STYLE_ID, scopeSelector: '.editor-scope' },
    );

    const styleTag = document.getElementById(STYLE_ID);

    expect(styleTag).not.toBeNull();
    expect(styleTag?.textContent).toContain(
      '.editor-scope{background-color:#f0f0f0;}',
    );
    expect(styleTag?.textContent).toContain(
      '.editor-scope .node-container{width:600px;}',
    );
    expect(styleTag?.textContent).not.toContain('.editor-scope .node-body');
  });

  it('sizes the canvas button like the sent button', () => {
    injectThemeCss(
      {
        button: {
          lineHeight: '100%',
          paddingTop: '0.625em',
          paddingLeft: '1.25em',
        },
      } as CssJs,
      { styleId: STYLE_ID, scopeSelector: '.editor-scope' },
    );

    expect(document.getElementById(STYLE_ID)?.textContent).toContain(
      '.editor-scope .node-button{line-height:120%;padding-top:10px;padding-left:20px;}',
    );
  });

  it('puts the divider defaults under the theme divider styles', () => {
    injectThemeCss(
      {
        hr: { borderWidth: 0, borderTopWidth: '2px' },
      } as CssJs,
      { styleId: STYLE_ID, scopeSelector: '.editor-scope' },
    );

    expect(document.getElementById(STYLE_ID)?.textContent).toContain(
      '.editor-scope .node-hr{width:100%;border:none;border-color:transparent;border-top:1px solid #eaeaea;border-width:0;border-top-width:2px;}',
    );
  });

  it('gives the divider its email defaults when the theme has no divider styles', () => {
    injectThemeCss({} as CssJs, {
      styleId: STYLE_ID,
      scopeSelector: '.editor-scope',
    });

    expect(document.getElementById(STYLE_ID)?.textContent).toContain(
      '.editor-scope .node-hr{width:100%;border:none;border-color:transparent;border-top:1px solid #eaeaea;}',
    );
  });

  it('applies reset styles through concrete node selectors', () => {
    injectThemeCss(
      {
        reset: { margin: '0', padding: '0' },
        paragraph: { fontSize: '1em' },
        list: { paddingLeft: '1.1em' },
        bulletList: { listStyleType: 'disc' },
        orderedList: { listStyleType: 'decimal' },
        nestedList: { paddingBottom: '0' },
        listParagraph: { padding: '0', margin: '0' },
      } as CssJs,
      { styleId: STYLE_ID, scopeSelector: '.editor-scope' },
    );

    const styleTag = document.getElementById(STYLE_ID);

    expect(styleTag?.textContent).toContain(
      '.editor-scope .node-paragraph:not(:where(.node-list *)){margin:0;padding:0;font-size:1em;}',
    );
    expect(styleTag?.textContent).toContain(
      '.editor-scope .node-list:not(:where(.node-list *)),.editor-scope .node-bulletList:not(:where(.node-list *)),.editor-scope .node-orderedList:not(:where(.node-list *)){margin:0;padding:0;padding-left:1.1em;}',
    );
    expect(styleTag?.textContent).toContain(
      '.editor-scope .node-bulletList{list-style-type:disc;}',
    );
    expect(styleTag?.textContent).toContain(
      '.editor-scope .node-orderedList{list-style-type:decimal;}',
    );
    expect(styleTag?.textContent).toContain(
      '.editor-scope .node-nestedList,.editor-scope .node-list .node-list',
    );
    expect(styleTag?.textContent).toContain(
      '.editor-scope .node-list .node-paragraph{margin:0;padding:0;}',
    );
    expect(styleTag?.textContent).not.toContain('.node-reset');
  });
});

describe('injectGlobalPlainCss', () => {
  const STYLE_ID = 'inject-global-plain-css-test';
  const SCOPE = '.editor-scope';

  afterEach(() => {
    document.getElementById(STYLE_ID)?.remove();
  });

  it('injects css into a new <style> element', () => {
    injectGlobalPlainCss('.foo { color: red; }', {
      styleId: STYLE_ID,
      scopeSelector: SCOPE,
    });

    const styleTag = document.getElementById(STYLE_ID);
    expect(styleTag).not.toBeNull();
    expect(styleTag?.textContent).toBe(
      `:where(${SCOPE}) { .foo { color: red; } }`,
    );
  });

  it('adds no specificity from the scope, so theme rules win as inline styles do in the email', () => {
    injectThemeCss({ h1: { fontWeight: 600 } } as CssJs, {
      styleId: `${STYLE_ID}-theme`,
      scopeSelector: SCOPE,
    });
    injectGlobalPlainCss('h1, .title { font-weight: 400; }', {
      styleId: STYLE_ID,
      scopeSelector: SCOPE,
    });

    const themeCss = document.getElementById(`${STYLE_ID}-theme`)?.textContent;
    const customCss = document.getElementById(STYLE_ID)?.textContent;
    document.getElementById(`${STYLE_ID}-theme`)?.remove();

    expect(themeCss).toContain(`${SCOPE} .node-h1`);
    expect(customCss).toMatch(/^:where\(\.editor-scope\) \{/);
  });

  it('updates existing <style> textContent on subsequent calls', () => {
    injectGlobalPlainCss('.foo { color: red; }', {
      styleId: STYLE_ID,
      scopeSelector: SCOPE,
    });
    injectGlobalPlainCss('.bar { color: blue; }', {
      styleId: STYLE_ID,
      scopeSelector: SCOPE,
    });

    const styleTags = document.querySelectorAll(`#${STYLE_ID}`);
    expect(styleTags.length).toBe(1);
    expect(styleTags[0]?.textContent).toBe(
      `:where(${SCOPE}) { .bar { color: blue; } }`,
    );
  });

  it('clears existing <style> textContent when css is empty string', () => {
    injectGlobalPlainCss('.foo { color: red; }', {
      styleId: STYLE_ID,
      scopeSelector: SCOPE,
    });

    injectGlobalPlainCss('', { styleId: STYLE_ID, scopeSelector: SCOPE });

    const styleTag = document.getElementById(STYLE_ID);
    expect(styleTag).not.toBeNull();
    expect(styleTag?.textContent).toBe('');
  });

  it('clears existing <style> textContent when css is null', () => {
    injectGlobalPlainCss('.foo { color: red; }', {
      styleId: STYLE_ID,
      scopeSelector: SCOPE,
    });

    injectGlobalPlainCss(null, { styleId: STYLE_ID, scopeSelector: SCOPE });

    expect(document.getElementById(STYLE_ID)?.textContent).toBe('');
  });

  it('clears existing <style> textContent when css is undefined', () => {
    injectGlobalPlainCss('.foo { color: red; }', {
      styleId: STYLE_ID,
      scopeSelector: SCOPE,
    });

    injectGlobalPlainCss(undefined, {
      styleId: STYLE_ID,
      scopeSelector: SCOPE,
    });

    expect(document.getElementById(STYLE_ID)?.textContent).toBe('');
  });

  it('does not create a <style> element when css is empty and none exists', () => {
    injectGlobalPlainCss('', { styleId: STYLE_ID, scopeSelector: SCOPE });

    expect(document.getElementById(STYLE_ID)).toBeNull();
  });
});

describe('prototype pollution resistance', () => {
  const POISON_KEYS = ['__proto__', 'constructor', 'prototype'] as const;
  const POLLUTION_MARKER = 'polluted_marker_8b9c1f';

  afterEach(() => {
    // Belt-and-braces: scrub any pollution that may have leaked so a
    // failing assertion doesn't bleed into the rest of the suite.
    delete (Object.prototype as unknown as Record<string, unknown>)[
      POLLUTION_MARKER
    ];
    delete (Array.prototype as unknown as Record<string, unknown>)[
      POLLUTION_MARKER
    ];
  });

  it.each(
    POISON_KEYS,
  )('transformToCssJs does not pollute Object.prototype via classReference="%s"', (poisonKey) => {
    const styles = [
      {
        title: 'attack',
        inputs: [
          {
            classReference: poisonKey,
            prop: POLLUTION_MARKER,
            value: 'pwned',
          },
        ],
      },
    ] as unknown as PanelGroup[];

    transformToCssJs(styles, DEFAULT_INBOX_FONT_SIZE_PX);

    expect(({} as Record<string, unknown>)[POLLUTION_MARKER]).toBeUndefined();
    expect(
      (Object.prototype as unknown as Record<string, unknown>)[
        POLLUTION_MARKER
      ],
    ).toBeUndefined();
  });

  it('transformToCssJs stores poison keys as own properties on a prototype-less root', () => {
    const styles = [
      {
        title: 'attack',
        inputs: [
          {
            classReference: '__proto__',
            prop: 'color',
            value: 'red',
          },
        ],
      },
    ] as unknown as PanelGroup[];

    const result = transformToCssJs(styles, DEFAULT_INBOX_FONT_SIZE_PX);

    expect(Object.getPrototypeOf(result)).toBeNull();
    expect(Object.hasOwn(result, '__proto__')).toBe(true);
  });

  it('mergeCssJs does not mutate Object.prototype when fed a hostile __proto__ key', () => {
    // JSON.parse is the realistic vector: a payload with "__proto__" becomes
    // an own enumerable property on the parsed object, which `for...in` then
    // exposes.
    const hostile = JSON.parse(
      `{"__proto__":{"${POLLUTION_MARKER}":"pwned"}}`,
    ) as CssJs;

    const original = { body: { color: 'black' } } as unknown as CssJs;
    const merged = mergeCssJs(original, hostile);

    expect(
      (Object.prototype as unknown as Record<string, unknown>)[
        POLLUTION_MARKER
      ],
    ).toBeUndefined();
    expect(({} as Record<string, unknown>)[POLLUTION_MARKER]).toBeUndefined();
    expect(Object.getPrototypeOf(merged)).toBeNull();
  });

  it('mergeCssJs preserves legitimate keys when input contains a poison key', () => {
    const hostile = JSON.parse(
      `{"__proto__":{"x":1},"body":{"color":"blue"}}`,
    ) as CssJs;
    const merged = mergeCssJs({} as CssJs, hostile);

    expect(merged.body).toEqual({ color: 'blue' });
  });
});

describe('injectGlobalPlainCss at-rules', () => {
  const STYLE_ID = 'inject-global-plain-css-at-rules-test';
  const SCOPE = '.editor-scope';

  afterEach(() => {
    document.getElementById(STYLE_ID)?.remove();
  });

  it('keeps @font-face and @import outside the scope so they apply', () => {
    injectGlobalPlainCss(
      `@import url("https://fonts.example.com/serif.css");
@font-face { font-family: "Instrument Serif"; src: url("a.woff2") format("woff2"); }
h1 { font-family: "Instrument Serif", serif; }`,
      { styleId: STYLE_ID, scopeSelector: SCOPE },
    );

    expect(document.getElementById(STYLE_ID)?.textContent).toBe(
      `@import url("https://fonts.example.com/serif.css");
@font-face { font-family: "Instrument Serif"; src: url("a.woff2") format("woff2"); }
:where(${SCOPE}) { h1 { font-family: "Instrument Serif", serif; } }`,
    );
  });

  it('ignores an @import after a dark mode block it strips', () => {
    injectGlobalPlainCss(
      '@media (prefers-color-scheme: dark) { h1 { color: white; } }\n@import "a.css";',
      { styleId: STYLE_ID, scopeSelector: SCOPE },
    );

    expect(document.getElementById(STYLE_ID)?.textContent).toBe(
      `:where(${SCOPE}) { @import "a.css"; }`,
    );
  });

  it('keeps @media rules scoped, since nesting supports them', () => {
    injectGlobalPlainCss('@media (max-width: 600px) { .foo { color: red; } }', {
      styleId: STYLE_ID,
      scopeSelector: SCOPE,
    });

    expect(document.getElementById(STYLE_ID)?.textContent).toBe(
      `:where(${SCOPE}) { @media (max-width: 600px) { .foo { color: red; } } }`,
    );
  });
});

describe('splitTopLevelAtRules', () => {
  it('ignores braces and at-signs inside strings and comments', () => {
    const css = `.a::before { content: "@font-face {"; } /* @import "x"; */
@keyframes spin { from { transform: rotate(0); } to { transform: rotate(1turn); } }`;

    expect(splitTopLevelAtRules(css)).toEqual({
      hoisted:
        '@keyframes spin { from { transform: rotate(0); } to { transform: rotate(1turn); } }',
      scoped: `.a::before { content: "@font-face {"; } /* @import "x"; */
`,
    });
  });

  it('leaves escaped at-signs in selectors in place', () => {
    const css = '.\\@font-face { color: red; }';

    expect(splitTopLevelAtRules(css)).toEqual({ hoisted: '', scoped: css });
  });

  it('keeps semicolons inside an unquoted import url', () => {
    const css =
      '@import url(https://fonts.example.com/css?family=A;B);\n.a { color: red; }';

    expect(splitTopLevelAtRules(css)).toEqual({
      hoisted: '@import url(https://fonts.example.com/css?family=A;B);',
      scoped: '\n.a { color: red; }',
    });
  });

  it('hoists font-palette-values', () => {
    const css = '@font-palette-values --brand { font-family: A; }';

    expect(splitTopLevelAtRules(css)).toEqual({ hoisted: css, scoped: '' });
  });

  it.each([
    '@import',
    '@import url("https://fonts.example.com/serif.css")',
    '@font-face',
    '@font-face { font-family: A;',
    '@keyframes fade',
  ])('leaves an unfinished %s in place', (unfinished) => {
    const css = `h1 { color: red; }\n${unfinished}`;

    expect(splitTopLevelAtRules(css)).toEqual({ hoisted: '', scoped: css });
  });

  it('leaves an @import after a style rule in place, since browsers ignore it', () => {
    const css = 'h1 { color: red; }\n@import "a.css";';

    expect(splitTopLevelAtRules(css)).toEqual({ hoisted: '', scoped: css });
  });

  it('hoists an @import after comments, other imports and @layer statements', () => {
    expect(
      splitTopLevelAtRules(
        '/* fonts */ @layer base; @import "a.css"; @import "b.css"; h1 { color: red; }',
      ),
    ).toEqual({
      hoisted: '@import "a.css";\n@import "b.css";',
      scoped: '/* fonts */ @layer base;   h1 { color: red; }',
    });
  });

  it('scans a long unknown at-rule once', () => {
    const css = `${'@'.repeat(150_000)};`;

    expect(splitTopLevelAtRules(css)).toEqual({ hoisted: '', scoped: css });
  });

  it('leaves css without hoistable at-rules untouched', () => {
    expect(splitTopLevelAtRules('.a { color: red; }')).toEqual({
      hoisted: '',
      scoped: '.a { color: red; }',
    });
  });
});
