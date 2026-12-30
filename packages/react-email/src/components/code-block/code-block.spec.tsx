import { renderToStaticMarkup } from 'react-dom/server';
import { CodeBlock } from './code-block.js';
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
});
