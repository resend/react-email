import { render } from '@react-email/render';
import { Hr } from './index.js';

describe('<Hr> component', () => {
  it('passes styles and other props correctly', async () => {
    const style = {
      width: '50%',
      borderColor: 'black',
    };
    const html = await render(<Hr data-testid="hr-test" style={style} />);
    expect(html).toContain('width:50%');
    expect(html).toContain('border-color:black');
    expect(html).toContain('data-testid="hr-test"');
  });

  it('lets a custom borderColor color the divider', async () => {
    const html = await render(<Hr style={{ borderColor: 'black' }} />);
    expect(html).toContain(
      '<hr style="width:100%;border:none;border-top:1px solid #eaeaea;border-color:black"/>',
    );
  });

  it('lets a custom border replace the default one', async () => {
    const html = await render(<Hr style={{ border: '2px solid red' }} />);
    expect(html).toContain('<hr style="width:100%;border:2px solid red"/>');
  });

  it('draws no default line when border is none', async () => {
    const html = await render(
      <Hr style={{ border: 'none', borderBottom: '2px dashed blue' }} />,
    );
    expect(html).toContain(
      '<hr style="width:100%;border:none;border-bottom:2px dashed blue"/>',
    );
  });

  it('renders correctly', async () => {
    const actualOutput = await render(<Hr />);
    expect(actualOutput).toMatchInlineSnapshot(
      `"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><!--$--><hr style="width:100%;border:none;border-color:transparent;border-top:1px solid #eaeaea"/><!--/$-->"`,
    );
  });
});
