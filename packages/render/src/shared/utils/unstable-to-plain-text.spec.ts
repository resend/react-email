import { toPlainText } from './to-plain-text';
import { unstableToPlainText } from './unstable-to-plain-text';

describe('toPlainTextUnstable', () => {
  it('skips images by default', () => {
    const html =
      '<p>Hello</p><img src="test.jpg" alt="Test Image"><p>World</p>';
    const result = unstableToPlainText(html);

    expect(result).toBe(toPlainText(html));
  });

  it('inserts line breaks for text in between paragraphs too', () => {
    const html = '<p>He</p>ll<p>o</p>';
    const result = unstableToPlainText(html);

    expect(result).toBe(toPlainText(html));
  });

  it('does not separate inline tags inside a block', () => {
    const html = '<p>He<b>ll</b>o</p>';
    const result = unstableToPlainText(html);

    expect(result).toBe(toPlainText(html));
  });

  it.each([
    'data-skip-in-text',
    'DATA-SKIP-IN-TEXT',
    'DaTa-SkIp-In-TeXt',
  ])('skips elements with %s="true"', (attribute) => {
    const html = `<p>Visible</p><span ${attribute}="true">Hidden</span><p>Also visible</p>`;
    const result = unstableToPlainText(html);

    expect(result).toBe(toPlainText(html));
  });

  it.each(['href', 'HREF', 'HrEf'])('formats links with %s', (attribute) => {
    const html = `<a ${attribute}="https://example.com/Pay?Key=Value&amp;Other=Two">Click here</a>`;
    const result = unstableToPlainText(html);

    expect(result).toBe(toPlainText(html));
  });

  it('hides link href if same as text', () => {
    const html = '<a href="https://example.com">https://example.com</a>';
    const result = unstableToPlainText(html);

    expect(result).toBe(toPlainText(html));
  });

  it('hides a link href matching its text even after preceding text', () => {
    // the pending space before the link must not defeat the text === href match
    const html =
      '<!--$--><p style="font-size:14px;line-height:24px;margin-top:16px;margin-bottom:16px">Hi <a href="mailto:x@y.z">x@y.z</a></p><!--/$-->';
    const result = unstableToPlainText(html);

    expect(result).toBe('Hi x@y.z');
    expect(result).toBe(toPlainText(html));
  });

  it('skips HTML comments, including React Suspense markers and MSO conditionals', () => {
    // Suspense markers and MSO conditionals are not content
    const html =
      '<!--$--><a href="https://a.b" style="line-height:100%;text-decoration:none;display:inline-block;max-width:100%;mso-padding-alt:0px" target="_blank"><span><!--[if mso]><i style="mso-font-width:0%;mso-text-raise:0px" hidden></i><![endif]--></span><span style="max-width:100%;display:inline-block;line-height:120%;mso-padding-alt:0px">Go</span><span><!--[if mso]><i style="mso-font-width:0%" hidden>&#8203;</i><![endif]--></span></a><!--/$-->';
    const result = unstableToPlainText(html);

    expect(result).toBe('Go https://a.b');
    expect(result).toBe(toPlainText(html));
  });

  it('drops <head> content, including <style>, from the output', () => {
    // React always renders a real <head>/<body> for a full email document,
    // and Tailwind/global CSS ends up as a <style> tag inside it — this
    // must never leak into plain text as raw CSS.
    const html =
      '<html><head><style>.foo { color: red; }</style><title>Subject</title></head><body><p>Hello world</p></body></html>';
    const result = unstableToPlainText(html);

    expect(result).toBe(toPlainText(html));
  });

  it('drops a <title> that React 18 leaves inside <body>', () => {
    const html =
      '<html><head></head><body><table><tbody><tr><td><title>Your login code is 482913</title><p>Hi Ana,</p></td></tr></tbody></table></body></html>';

    expect(unstableToPlainText(html)).toBe('Hi Ana,');
    expect(toPlainText(html)).toBe('Hi Ana,');
  });

  it('preserves heading case and separates every block with one blank line', () => {
    // Intentional deviations from toPlainText: html-to-text uppercases
    // headings, which destroys casing ("iPhone" → "IPHONE") and trips
    // all-caps spam heuristics; and it varies separation per tag (div 1
    // newline, p 2), so spacing depends on which element a component
    // happens to render. Headings keep their extra leading break.
    const html = '<h1>Title</h1><p>Body text</p><div>One</div><div>Two</div>';
    const result = unstableToPlainText(html);

    expect(result).toBe('Title\n\nBody text\n\nOne\n\nTwo');
  });

  it('renders nested unordered lists with indentation', () => {
    const html =
      '<ul><li>One<ul><li>Nested A</li><li>Nested B</li></ul></li><li>Two</li></ul>';
    const result = unstableToPlainText(html);

    expect(result).toBe(toPlainText(html));
  });

  it.each([
    'start',
    'START',
    'StArT',
  ])('numbers ordered lists, honoring a %s offset', (attribute) => {
    const html = `<ol ${attribute}="&#53;"><li>One</li><li>Two</li></ol>`;
    const result = unstableToPlainText(html);

    expect(result).toBe(toPlainText(html));
  });

  it('does not lowercase attribute values', () => {
    const html = '<span DATA-SKIP-IN-TEXT="TRUE">Visible</span>';

    expect(unstableToPlainText(html)).toBe(toPlainText(html));
    expect(unstableToPlainText(html)).toBe('Visible');
  });

  // Duplicate attributes are invalid HTML; retain the existing last-wins convention.
  it.each([
    ['href', 'href'],
    ['href', 'HREF'],
    ['HREF', 'href'],
  ])('uses the last duplicate %s/%s attribute', (first, last) => {
    const html = `<a ${first}="https://first.example" ${last}="https://last.example">Link</a>`;

    expect(unstableToPlainText(html)).toBe('Link https://last.example');
  });

  it('defaults empty or malformed ordered list starts to 1', () => {
    for (const start of ['', 'invalid']) {
      const html = `<ol start="${start}"><li>One</li><li>Two</li></ol>`;

      expect(unstableToPlainText(html)).toBe(' 1. One\n 2. Two');
    }
  });

  it('puts each table cell on its own line', () => {
    const html =
      '<table><tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></table>';
    const result = unstableToPlainText(html);

    expect(result).toBe('A\nB\nC\nD');
    expect(result).toBe(toPlainText(html));
  });

  it('ignores an empty table cell before the content', () => {
    const html = '<table><tr><td></td><td>Left</td><td>Right</td></tr></table>';
    const result = unstableToPlainText(html);

    expect(result).toBe('Left\nRight');
    expect(result).toBe(toPlainText(html));
  });

  it('turns an empty table cell between content into a blank line', () => {
    const html = '<table><tr><td>Left</td><td></td><td>Right</td></tr></table>';
    const result = unstableToPlainText(html);

    expect(result).toBe('Left\n\nRight');
    expect(result).toBe(toPlainText(html));
  });

  it('separates a nested table from its siblings inside the same cell', () => {
    const html =
      '<table><tr>' +
      '<td><table><tr><td>Col A</td></tr></table></td>' +
      '<td><table><tr><td>Col B</td></tr></table></td>' +
      '</tr></table>';
    const result = unstableToPlainText(html);

    expect(result).toBe(toPlainText(html));
  });

  it('quotes blockquote content and draw a horizontal rule', () => {
    const html = '<blockquote>Quoted text</blockquote><hr><p>After</p>';
    const result = unstableToPlainText(html);

    expect(result).toBe(toPlainText(html));
  });

  it('does not wrap long lines — toPlainText sets wordwrap: false', () => {
    // html-to-text wraps at 80 columns by default, but toPlainText turns
    // that off, so long paragraphs and long URLs stay on one line.
    for (const html of [
      '<p>The quick brown fox jumps over the lazy dog and then keeps on running through the quiet green field until sunset.</p>',
      '<p>see https://example.com/a/very/long/path/that/never/ever/ends/and/keeps/going/forever/and/ever okay</p>',
    ]) {
      expect(unstableToPlainText(html)).toBe(toPlainText(html));
    }
  });

  it('prefixes long blockquote content without wrapping it', () => {
    const html =
      '<blockquote>The quick brown fox jumps over the lazy dog and then keeps on running through the quiet green field until sunset.</blockquote>';
    const result = unstableToPlainText(html);

    expect(result).toBe(toPlainText(html));
  });

  it('stacks <br> breaks additively on top of block separation', () => {
    // <br> is a hard break: "a<br><br>b" is two newlines (added, not
    // maxed), and it stacks on top of the surrounding blocks' separation.
    for (const html of ['a<br>b<br><br>c', '<p>a<br></p><p>b</p>']) {
      expect(unstableToPlainText(html)).toBe(toPlainText(html));
    }
  });

  it('keeps <br> breaks at the start and end of the output', () => {
    // Unlike block separation, hard breaks survive at the output's edges.
    for (const html of ['<p><br>a</p>', 'a<br>', '<p><br><br>a</p>']) {
      expect(unstableToPlainText(html)).toBe(toPlainText(html));
    }
  });

  it('commits breaks from empty blocks between content', () => {
    for (const html of ['<p>A</p><p></p><p>B</p>', 'A<div><p></p></div>B']) {
      expect(unstableToPlainText(html)).toBe(toPlainText(html));
    }
  });

  it('drops whitespace after a <br>', () => {
    for (const html of [
      'a<br> b',
      'a<br>\n  b',
      'a<br> <br> b',
      '<br> a',
      'a<br> <b>b</b>',
      'a<a href="https://example.com">b<br></a>',
      'a<br> &nbsp;b',
      '<pre>a<br> b</pre>',
    ]) {
      expect(unstableToPlainText(html)).toBe(toPlainText(html));
    }
  });

  it('ignores lists without content', () => {
    for (const html of [
      '<p>a</p><ul></ul><p>b</p>',
      '<p>a</p><ol></ol><p>b</p>',
      '<p>a</p><ul> </ul><p>b</p>',
      '<p>a</p><ul></ul>',
      '<ul><li>a<ol></ol>b</li></ul>',
    ]) {
      expect(unstableToPlainText(html)).toBe(toPlainText(html));
    }
    expect(
      unstableToPlainText('<p>a</p><ul><!--$--><!--/$--></ul><p>b</p>'),
    ).toBe('a\n\nb');
  });

  it('suppresses the href of fragment-only links', () => {
    const html = '<a href="#section">jump</a>';
    const result = unstableToPlainText(html);

    expect(result).toBe(toPlainText(html));
  });

  it('renders anchors without an href as plain text', () => {
    const html = '<a>bare</a>';
    const result = unstableToPlainText(html);

    expect(result).toBe(toPlainText(html));
  });

  it('strips the mailto: scheme from link hrefs', () => {
    const html = '<a href="mailto:x@y.com">mail me</a>';
    const result = unstableToPlainText(html);

    expect(result).toBe(toPlainText(html));
  });

  it('preserves whitespace inside <pre>', () => {
    const html = '<pre>line  one\n  indented</pre>';
    const result = unstableToPlainText(html);

    expect(result).toBe(toPlainText(html));
  });

  it('collapses zero-width spaces like whitespace', () => {
    const html = '<p>a​​b</p>';
    const result = unstableToPlainText(html);

    expect(result).toBe(toPlainText(html));
  });

  it('preserves non-breaking spaces verbatim', () => {
    const html = '<p>a&nbsp;&nbsp;b</p>';
    const result = unstableToPlainText(html);

    expect(result).toBe(toPlainText(html));
  });

  it('separates th like td', () => {
    const html =
      '<table><caption>Cap</caption><tr><th>H</th><td>D</td></tr></table>';
    const result = unstableToPlainText(html);

    expect(result).toBe('Cap\nH\nD');
    expect(result).toBe(toPlainText(html));
  });

  it('runs definition lists together', () => {
    const html = '<dl><dt>Term</dt><dd>Def</dd></dl>';
    const result = unstableToPlainText(html);

    expect(result).toBe(toPlainText(html));
  });

  it('renders <wbr> as nothing', () => {
    const html = '<p>side<wbr>walk</p>';
    const result = unstableToPlainText(html);

    expect(result).toBe(toPlainText(html));
  });
});
