import { render } from 'react-email';
import { Paragraph } from './paragraph';

describe('Paragraph Node', () => {
  it('keeps vertical padding in Outlook for Windows', async () => {
    const Component = Paragraph.config.renderToReactEmail;
    const node = {
      type: 'paragraph',
      attrs: { style: 'padding-top:18px;padding-bottom:0.5em' },
    };
    const html = await render(
      <Component
        node={node}
        style={{ margin: 0, padding: 0 }}
        extension={Paragraph}
      />,
    );
    expect(html).toContain('mso-margin-top-alt:18px');
    expect(html).toContain('mso-margin-bottom-alt:0.5em');
  });
});
