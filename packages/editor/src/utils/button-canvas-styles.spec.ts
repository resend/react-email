import { getButtonCanvasStyles } from './button-canvas-styles';

describe('getButtonCanvasStyles', () => {
  it('resolves em padding at 16px per em, like the sent button', () => {
    expect(
      getButtonCanvasStyles({
        paddingTop: '0.625em',
        paddingRight: '1.25em',
        padding: '0.5em 1rem',
      }),
    ).toEqual({
      paddingTop: '10px',
      paddingRight: '20px',
      padding: '8px 16px',
    });
  });

  it('leaves px padding and other properties alone', () => {
    const styles = { paddingTop: '12px', color: '#fff' };
    expect(getButtonCanvasStyles(styles)).toBe(styles);
  });

  it('always gives the text the 120% line height the sent button wraps it in', () => {
    expect(getButtonCanvasStyles({ lineHeight: '100%' })).toEqual({
      lineHeight: '120%',
    });
    expect(getButtonCanvasStyles({ lineHeight: '1' })).toEqual({
      lineHeight: '120%',
    });
    expect(getButtonCanvasStyles({ lineHeight: '150%' })).toEqual({
      lineHeight: '120%',
    });
    expect(getButtonCanvasStyles({ lineHeight: '24px' })).toEqual({
      lineHeight: '120%',
    });
  });

  it('adds the 120% line height to theme styles that set none', () => {
    expect(getButtonCanvasStyles({}, { isBase: true })).toEqual({
      lineHeight: '120%',
    });
    expect(getButtonCanvasStyles({})).toEqual({});
  });
});
