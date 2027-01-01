import { render } from '@react-email/render';
import { Head } from '../head/index.js';
import { Html } from '../html/index.js';
import { Tailwind } from '../tailwind/index.js';
import { Body } from './index.js';
import { marginProperties, paddingProperties } from './margin-properties.js';

describe('<Body> component', () => {
  it('renders children correctly', async () => {
    const testMessage = 'Test message';
    const html = await render(<Body>{testMessage}</Body>);
    expect(html).toContain(testMessage);
  });

  it('passes style and other props correctly', async () => {
    const style = { backgroundColor: 'red' };
    const html = await render(
      <Body data-testid="body-test" style={style}>
        Test
      </Body>,
    );
    expect(html).toContain('style="background-color:red"');
    expect(html).toContain('data-testid="body-test"');
  });

  it('renders correctly', async () => {
    const actualOutput = await render(<Body>Lorem ipsum</Body>);
    expect(actualOutput).toMatchInlineSnapshot(
      `"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><body dir="ltr" lang="en"><!--$--><!--body--><table border="0" width="100%" cellPadding="0" cellSpacing="0" role="presentation" align="center"><tbody><tr><td dir="ltr" lang="en">Lorem ipsum</td></tr></tbody></table><!--/$--></body>"`,
    );
  });

  describe('margin resetting behavior', () => {
    for (const property of marginProperties) {
      it(`should reset the ${property} property when it comes from props`, async () => {
        const actualOutput = await render(
          <Body style={{ [property]: 10 }}>Random text</Body>,
        );
        expect(actualOutput).toMatchSnapshot();
      });
    }
  });

  it('resets body padding to override client default', async () => {
    const actualOutput = await render(
      <Body style={{ padding: '20px', backgroundColor: 'pink' }}>
        Random text
      </Body>,
    );

    const bodyStyle =
      actualOutput.match(/<body[^>]*style="([^"]*)"/)?.[1] ?? '';
    const tdStyle = actualOutput.match(/<td[^>]*style="([^"]*)"/)?.[1] ?? '';

    expect(bodyStyle).toContain('padding:0');
    expect(bodyStyle).toContain('background-color:pink');
    expect(bodyStyle).not.toContain('padding:20px');
    expect(tdStyle).toContain('padding:20px');
  });

  describe('padding resetting behavior', () => {
    for (const property of paddingProperties) {
      it(`resets the ${property} property on body when it comes from props`, async () => {
        const actualOutput = await render(
          <Body style={{ [property]: '10px' }}>Random text</Body>,
        );
        const kebabProperty = property.replace(
          /[A-Z]/g,
          (match) => `-${match.toLowerCase()}`,
        );
        const bodyStyle =
          actualOutput.match(/<body[^>]*style="([^"]*)"/)?.[1] ?? '';
        const tdStyle =
          actualOutput.match(/<td[^>]*style="([^"]*)"/)?.[1] ?? '';

        expect(bodyStyle).toContain(`${kebabProperty}:0`);
        expect(tdStyle).toContain(`${kebabProperty}:10px`);
      });
    }
  });

  describe('with classes that cannot be inlined', () => {
    const renderTags = async (className: string, tdClassName?: string) => {
      const html = await render(
        <Html>
          <Tailwind>
            <Head />
            <Body className={className} tdClassName={tdClassName}>
              Random text
            </Body>
          </Tailwind>
        </Html>,
      );
      return {
        body: html.match(/<body[^>]*>/)?.[0] ?? '',
        td: html.match(/<td[^>]*>/)?.[0] ?? '',
      };
    };

    it('applies background classes to both the body and the inner cell', async () => {
      const { body, td } = await renderTags('bg-white dark:bg-black');

      expect(body).toContain('class="dark_bg-black"');
      expect(td).toContain('class="dark_bg-black"');
    });

    it('moves text color classes to the inner cell', async () => {
      const { body, td } = await renderTags('text-black dark:text-white');

      expect(body).not.toContain('dark_text-white');
      expect(td).toContain('class="dark_text-white"');
    });

    it('moves padding classes to the inner cell so they do not add up', async () => {
      const { body, td } = await renderTags('p-4 md:p-10');

      expect(body).not.toContain('md_p-10');
      expect(body).toContain('padding:0');
      expect(td).toContain('class="md_p-10"');
    });

    it('keeps margin and custom classes on the body', async () => {
      const { body, td } = await renderTags('m-4 md:m-10 my-class');

      expect(body).toContain('class="md_m-10 my-class"');
      expect(td).not.toContain('class=');
    });

    it('keeps the tdClassName that was passed in', async () => {
      const { td } = await renderTags('dark:text-white', 'my-cell');

      expect(td).toContain('class="my-cell dark_text-white"');
    });
  });
});
