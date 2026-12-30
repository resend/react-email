import { build } from 'esbuild';
import { renderToStaticMarkup } from 'react-dom/server';
import * as codeBlockLanguages from '../../code-block-languages.js';
import {
  css,
  javascript,
  markup,
  typescript,
} from '../../code-block-languages.js';
import { CodeBlock } from './code-block.js';
import { createCodeBlock } from './create-code-block.js';
import type { PrismLanguage } from './languages-available.js';
import { prismComponents } from './prism.js';
import { dracula } from './themes.js';

const sample = `// comment
# comment
<p class="a" style="color: red" onclick="go()">text &amp; more</p>
<?php echo "hello $name"; ?>
import { a } from 'b'; const total = await add(1, 0x2f) + 3.5e10;
def method(self, name="value"): return None if x == y else [1, 2]
SELECT id, name FROM users WHERE id = 1 AND name LIKE '%a%';
.class:hover, #id { margin: 0 auto !important }
{ "key": [true, false, null], "other": -1.2 }
# Title **bold** [link](https://example.com) \`code\`
{{ value | filter }} {% if a %} b {% endif %} <%= c %> @media $variable`;

describe('createCodeBlock()', () => {
  it('renders the languages it was given exactly like <CodeBlock>', () => {
    const OptInCodeBlock = createCodeBlock([javascript, typescript, css]);
    const props = {
      code: 'const a: number = 1;',
      fontFamily: 'monospace',
      lineNumbers: true,
      theme: dracula,
      className: 'code',
      style: { margin: 0 },
    };

    for (const language of ['javascript', 'js', 'ts', 'css'] as const) {
      const html = renderToStaticMarkup(
        <OptInCodeBlock {...props} language={language} />,
      );
      expect(html).toBe(
        renderToStaticMarkup(<CodeBlock {...props} language={language} />),
      );
    }
  });

  it('supports every language of <CodeBlock>', { timeout: 60_000 }, () => {
    const languages = Object.values(codeBlockLanguages);
    const names = languages.flatMap((language): string[] => language.names);
    expect(names.sort()).toEqual(
      prismComponents.flatMap((component) => component.names).sort(),
    );

    const different = languages.flatMap((language) => {
      const OptInCodeBlock = createCodeBlock<string>([language]);
      return language.names.filter((name) => {
        const props = { code: sample, theme: dracula };
        return (
          renderToStaticMarkup(
            <OptInCodeBlock {...props} language={name} />,
          ) !==
          renderToStaticMarkup(
            <CodeBlock {...props} language={name as PrismLanguage} />,
          )
        );
      });
    });
    expect(different).toEqual([]);
  });

  it('throws for a language it was not given', () => {
    const OptInCodeBlock = createCodeBlock([markup]);
    expect(() =>
      renderToStaticMarkup(
        <OptInCodeBlock
          code="const a = 1;"
          // @ts-expect-error
          language="javascript"
          theme={dracula}
        />,
      ),
    ).toThrow(
      'javascript is not one of the languages passed to createCodeBlock',
    );
  });

  it('only bundles the languages it was given', async () => {
    const bundle = async (contents: string) => {
      const { outputFiles } = await build({
        bundle: true,
        external: ['react', 'react/jsx-runtime'],
        format: 'esm',
        jsx: 'automatic',
        minify: true,
        stdin: { contents, resolveDir: import.meta.dirname },
        write: false,
      });
      return outputFiles[0]!.text;
    };

    const everyLanguage = await bundle(`
      export { CodeBlock } from './index.ts';
    `);
    const onlyJson = await bundle(`
      import { createCodeBlock } from './index.ts';
      import { json } from '../../code-block-languages.ts';
      export const CodeBlock = createCodeBlock([json]);
    `);

    expect(everyLanguage).toContain('brainfuck');
    expect(onlyJson).toContain('json');
    expect(onlyJson).not.toContain('brainfuck');
    expect(onlyJson.length).toBeLessThan(everyLanguage.length / 10);
  });
});
