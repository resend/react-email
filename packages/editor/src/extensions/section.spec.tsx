import { render } from 'react-email';
import { DEFAULT_STYLES } from '../utils/default-styles';
import { Section } from './section';

// Resolved style matching snapshot: section only (text-align from getTextAlignment in component)
const sectionStyle = { ...DEFAULT_STYLES.section };

describe('Section Node', () => {
  it('renders React Email properly', async () => {
    const Component = Section.config.renderToReactEmail;
    expect(Component).toBeDefined();
    expect(
      await render(
        <Component
          node={{
            type: 'section',
            attrs: {
              class: 'node-section',
              alignment: 'center',
            },
          }}
          style={sectionStyle}
          extension={Section}
        >
          Section content
        </Component>,
        { pretty: true },
      ),
    ).toMatchSnapshot();
  });

  it('does not float a max-width section through the table align attribute', async () => {
    const Component = Section.config.renderToReactEmail;
    const html = await render(
      <Component
        node={{
          type: 'section',
          attrs: {
            alignment: 'left',
            style:
              'width:100%;max-width:480px;margin-left:auto;margin-right:auto',
          },
        }}
        style={sectionStyle}
        extension={Section}
      >
        Section content
      </Component>,
    );
    const sectionTable = html.match(/<table[^>]*max-width:480px[^>]*>/)?.[0];

    expect(sectionTable).toBeDefined();
    expect(sectionTable).not.toContain('align=');
    expect(sectionTable).toContain('text-align:left');
  });
});
