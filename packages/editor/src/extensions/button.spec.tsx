import { render } from 'react-email';
import { DEFAULT_STYLES } from '../utils/default-styles';
import { Button } from './button';

const buttonStyle = { ...DEFAULT_STYLES.reset, ...DEFAULT_STYLES.button };

describe('EditorButton Node', () => {
  it('renders React Email properly', async () => {
    const Component = Button.config.renderToReactEmail;
    expect(Component).toBeDefined();
    expect(
      await render(
        <Component
          node={{
            type: 'button',
            attrs: {
              class: 'button',
              href: 'https://example.com',
              alignment: 'center',
            },
          }}
          style={buttonStyle}
          extension={Button}
        >
          Click me
        </Component>,
        { pretty: true },
      ),
    ).toMatchSnapshot();
  });

  it('keeps a line height above 120% on the button text in the sent email', async () => {
    const Component = Button.config.renderToReactEmail;
    const html = await render(
      <Component
        node={{
          type: 'button',
          attrs: {
            href: 'https://example.com',
            style: 'line-height:150%;font-size:16px',
          },
        }}
        style={buttonStyle}
        extension={Button}
      >
        Click me
      </Component>,
    );
    expect(html).toContain('<span style="line-height:150%">Click me</span>');
  });

  it('leaves the button text alone without a larger line height', async () => {
    const Component = Button.config.renderToReactEmail;
    const html = await render(
      <Component
        node={{
          type: 'button',
          attrs: { href: 'https://example.com', style: 'line-height:100%' },
        }}
        style={buttonStyle}
        extension={Button}
      >
        Click me
      </Component>,
    );
    expect(html).not.toContain('<span style="line-height:100%">');
  });
});
