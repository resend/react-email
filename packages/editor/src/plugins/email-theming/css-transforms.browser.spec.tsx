import { injectGlobalPlainCss } from './css-transforms';

const STYLE_ID = 'inject-global-plain-css-browser-test';
const SCOPE = '.editor-scope';
const IMPORT = '@import url(data:text/css,h2{color:red});';

function injectedRules(css: string) {
  injectGlobalPlainCss(css, { styleId: STYLE_ID, scopeSelector: SCOPE });
  const style = document.getElementById(STYLE_ID) as HTMLStyleElement;
  return [...style.sheet!.cssRules];
}

describe('injectGlobalPlainCss in a browser', () => {
  afterEach(() => {
    document.getElementById(STYLE_ID)?.remove();
  });

  it.each([
    ['leading', IMPORT],
    ['before a font', `${IMPORT}\n@font-face { font-family: A; }`],
    ['after an unterminated string', `@font-face "\n;${IMPORT}"\n;`],
    ['after a malformed url', `@font-face url(a");${IMPORT}@x url(");`],
  ])('loads no stylesheet from an @import %s', (_, css) => {
    expect(
      injectedRules(css).filter((rule) => rule instanceof CSSImportRule),
    ).toEqual([]);
  });

  it('applies the other at-rules', () => {
    const rules = injectedRules(
      `${IMPORT}
@font-face { font-family: A; src: local("Arial"); }
@keyframes fade { from { opacity: 0; } }
@property --brand { syntax: "<color>"; inherits: true; initial-value: red; }
@counter-style dash { system: cyclic; symbols: "-"; }
h1 { color: red; }`,
    );

    for (const type of [
      CSSFontFaceRule,
      CSSKeyframesRule,
      CSSPropertyRule,
      CSSCounterStyleRule,
    ]) {
      expect(rules.some((rule) => rule instanceof type)).toBe(true);
    }
  });
});
