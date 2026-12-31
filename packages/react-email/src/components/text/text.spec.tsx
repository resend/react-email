import { render } from '@react-email/render';
import { Text } from './index.js';

describe('<Text> component', () => {
  it('renders children correctly', async () => {
    const testMessage = 'Test message';
    const html = await render(<Text>{testMessage}</Text>);
    expect(html).toMatchInlineSnapshot(
      `"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><!--$--><p style="font-size:14px;line-height:24px;margin-top:16px;margin-bottom:16px">Test message</p><!--/$-->"`,
    );
  });

  it("gives priority to the user's style", async () => {
    const style = { margin: '12px', marginTop: '0px' };
    const html = await render(<Text style={style} />);
    expect(html).toMatchInlineSnapshot(
      `"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><!--$--><p style="font-size:14px;line-height:24px;margin:12px;margin-top:0px;margin-bottom:12px;margin-left:12px;margin-right:12px"></p><!--/$-->"`,
    );
  });

  it('passes style and other props correctly', async () => {
    const style = { fontSize: '16px' };
    const html = await render(<Text style={style}>Test</Text>);
    expect(html).toMatchInlineSnapshot(
      `"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><!--$--><p style="font-size:16px;line-height:24px;margin-top:16px;margin-bottom:16px">Test</p><!--/$-->"`,
    );
  });

  it('keeps CSS functions in the margin shorthand intact', async () => {
    const html = await render(
      <Text style={{ margin: 'calc(10px + 2px) 0' }}>Test</Text>,
    );
    expect(html).toContain('margin-top:calc(10px + 2px)');
    expect(html).toContain('margin-bottom:calc(10px + 2px)');
    expect(html).toContain('margin-right:0');
  });

  it('renders correctly', async () => {
    const actualOutput = await render(<Text>Lorem ipsum</Text>);
    expect(actualOutput).toMatchInlineSnapshot(
      `"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><!--$--><p style="font-size:14px;line-height:24px;margin-top:16px;margin-bottom:16px">Lorem ipsum</p><!--/$-->"`,
    );
  });

  it.each([
    [{ marginBlock: 0 }, '0', '0'],
    [{ marginBlock: '8px 12px' }, '8px', '12px'],
    [{ marginBlockStart: '4px' }, '4px', '16px'],
    [{ marginBlockEnd: '4px' }, '16px', '4px'],
    [{ margin: '10px', marginBlock: 0 }, '0', '0'],
    [{ marginBlock: 0, margin: '10px' }, '10px', '10px'],
    [{ marginBlock: undefined }, '16px', '16px'],
  ])('writes the right vertical margins for %o', async (style, top, bottom) => {
    const html = await render(<Text style={style}>Test</Text>);
    expect(html).toMatch(new RegExp(`margin-top:${top}[;"]`));
    expect(html).toMatch(new RegExp(`margin-bottom:${bottom}[;"]`));
  });
});
