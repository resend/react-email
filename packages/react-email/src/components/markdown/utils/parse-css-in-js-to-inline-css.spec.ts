import { parseCssInJsToInlineCss } from './parse-css-in-js-to-inline-css.js';

describe('parseCssInJsToInlineCss', () => {
  it('returns an empty string for undefined styles', () => {
    expect(parseCssInJsToInlineCss(undefined)).toBe('');
  });

  it('converts camelCase properties to kebab-case', () => {
    expect(parseCssInJsToInlineCss({ fontFamily: 'serif' })).toBe(
      'font-family:serif',
    );
  });

  it('keeps the leading dash of vendor-prefixed properties', () => {
    expect(
      parseCssInJsToInlineCss({
        WebkitTextSizeAdjust: '100%',
        MozOsxFontSmoothing: 'grayscale',
        msHighContrastAdjust: 'none',
      }),
    ).toBe(
      '-webkit-text-size-adjust:100%;-moz-osx-font-smoothing:grayscale;-ms-high-contrast-adjust:none',
    );
  });

  it('does not add a dash to Outlook mso- properties', () => {
    expect(
      parseCssInJsToInlineCss({
        msoLineHeightRule: 'exactly',
      } as unknown as React.CSSProperties),
    ).toBe('mso-line-height-rule:exactly');
  });

  it('appends px to numeric values of numerical properties', () => {
    expect(parseCssInJsToInlineCss({ fontSize: 16 })).toBe('font-size:16px');
  });

  it.each([
    ['borderSpacing', 'border-spacing:8px'],
    ['columnGap', 'column-gap:8px'],
    ['outlineOffset', 'outline-offset:8px'],
    ['textUnderlineOffset', 'text-underline-offset:8px'],
  ])('appends px to a numeric %s', (property, expected) => {
    expect(parseCssInJsToInlineCss({ [property]: 8 })).toBe(expected);
  });

  it.each([
    ['fontWeight', 'font-weight:2'],
    ['lineHeight', 'line-height:2'],
    ['opacity', 'opacity:2'],
    ['WebkitLineClamp', 'line-clamp:2'],
    ['--scale', '--scale:2'],
  ])('keeps a numeric %s without a unit', (property, expected) => {
    expect(parseCssInJsToInlineCss({ [property]: 2 })).toContain(expected);
  });

  it('joins multiple declarations with a semicolon', () => {
    expect(parseCssInJsToInlineCss({ color: 'red', fontSize: 16 })).toBe(
      'color:red;font-size:16px',
    );
  });

  it('escapes double quotes so they do not break the style attribute', () => {
    const result = parseCssInJsToInlineCss({
      fontFamily: '"Times New Roman", serif',
    });

    expect(result).toBe('font-family:&quot;Times New Roman&quot;, serif');
    expect(result).not.toContain('"');
  });

  it('does not corrupt double-quoted values into apostrophes', () => {
    const result = parseCssInJsToInlineCss({
      fontFamily: '"Times New Roman", serif',
    });

    // `&#x27;` is the apostrophe entity and would silently change the
    // quoted font name; a double quote must be escaped as `&quot;`.
    expect(result).not.toContain('&#x27;');
  });
});
