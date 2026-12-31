import { renderToStaticMarkup } from 'react-dom/server';
import { CodeBlock } from './code-block.js';
import type { PrismLanguage } from './languages-available.js';
import { dracula } from './themes.js';

describe('<CodeBlock> component', () => {
  it('highlights code in the given language', () => {
    const html = renderToStaticMarkup(
      <CodeBlock code="const a = 1;" language="javascript" theme={dracula} />,
    );

    expect(html).toContain('<span style="color:#8be9fd">const</span>');
    expect(html).toContain('<span style="color:#bd93f9">1</span>');
  });

  it('throws for a language that does not exist', () => {
    expect(() =>
      renderToStaticMarkup(
        <CodeBlock
          code="const a = 1;"
          // @ts-expect-error
          language="not-a-language"
          theme={dracula}
        />,
      ),
    ).toThrow('There is no language defined on Prism called not-a-language');
  });

  const renderLines = (code: string, language: PrismLanguage) =>
    renderToStaticMarkup(
      <CodeBlock code={code} language={language} theme={dracula} />,
    )
      .replace(/^.*<code>|<\/code>.*$/gs, '')
      .split('<br/>')
      .slice(0, -1);

  const textOf = (html: string) =>
    html
      .replace(/<[^>]*>/g, '')
      .replaceAll('\xA0\u200D\u200B', ' ')
      .replaceAll('&quot;', '"');

  const colorsOf = (html: string) => [
    ...new Set(
      [...html.matchAll(/<span(?: style="color:([^"]*)")?>/g)].map(
        ([, color]) => color,
      ),
    ),
  ];

  it('highlights every line of a comment as a comment', () => {
    const lines = renderLines(
      '/**\n * Return this\n\n * if it exists.\n */\nconst a = 1;',
      'javascript',
    );

    expect(lines.map(textOf)).toEqual([
      '/**',
      ' * Return this',
      '',
      ' * if it exists.',
      ' */',
      'const a = 1;',
    ]);
    for (const index of [0, 1, 3, 4]) {
      expect(colorsOf(lines[index]!)).toEqual([dracula.comment!.color]);
    }
    expect(lines[5]).toContain('<span style="color:#8be9fd">const</span>');
  });

  it('highlights every line of a string nested in other tokens', () => {
    const lines = renderLines('const a = `\n  new b\n  from`;', 'javascript');

    expect(lines.map(textOf)).toEqual(['const a = `', '  new b', '  from`;']);
    expect(lines[1]).toContain(
      '<span style="color:#50fa7b">\xA0\u200D\u200B\xA0\u200D\u200Bnew\xA0\u200D\u200Bb</span>',
    );
    expect(lines[2]).toContain(
      '<span style="color:#50fa7b">\xA0\u200D\u200B\xA0\u200D\u200Bfrom</span>',
    );
  });

  it('highlights the attributes of a tag that spans lines', () => {
    const lines = renderLines('<a\n  href="x"\n>y</a>', 'html');

    expect(lines.map(textOf)).toEqual([
      '&lt;a',
      '  href="x"',
      '&gt;y&lt;/a&gt;',
    ]);
    expect(lines[1]).toContain('<span style="color:#50fa7b">href</span>');
  });

  it('keeps the spaces of a token that ends in a newline', () => {
    const lines = renderLines('+ added line\n+ second line', 'diff');

    expect(lines[0]).toContain('> added line</span>');
    expect(lines[1]).toContain('> second line</span>');
  });

  it.each(['\r\n', '\r'])('splits lines on %j', (newline) => {
    const lines = ['/*', ' for', '*/', '', 'const a = 1;', ''];

    expect(renderLines(lines.join(newline), 'javascript')).toEqual(
      renderLines(lines.join('\n'), 'javascript'),
    );
  });
});
