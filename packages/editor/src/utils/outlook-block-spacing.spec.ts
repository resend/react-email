import { describe, expect, it } from 'vitest';
import { withOutlookBlockSpacing } from './outlook-block-spacing';

describe('withOutlookBlockSpacing', () => {
  it('mirrors vertical padding as Outlook margins', () => {
    expect(
      withOutlookBlockSpacing({
        margin: 0,
        padding: 0,
        paddingTop: '18px',
        paddingBottom: '0px',
      }),
    ).toEqual({
      margin: 0,
      padding: 0,
      paddingTop: '18px',
      paddingBottom: '0px',
      msoMarginTopAlt: '18px',
    });
  });

  it('reads the padding shorthand and keeps em units', () => {
    expect(withOutlookBlockSpacing({ padding: '0.5em 0 1em' })).toMatchObject({
      msoMarginTopAlt: '0.5em',
      msoMarginBottomAlt: '1em',
    });
  });

  it('lets a later longhand win over the shorthand', () => {
    expect(
      withOutlookBlockSpacing({ paddingTop: '8px', padding: '0' }),
    ).not.toHaveProperty('msoMarginTopAlt');
  });

  it('adds an existing margin in the same unit', () => {
    expect(
      withOutlookBlockSpacing({ marginTop: '4px', paddingTop: '8px' }),
    ).toMatchObject({ msoMarginTopAlt: '12px' });
  });

  it('leaves a margin in another unit to Outlook', () => {
    expect(
      withOutlookBlockSpacing({ marginTop: '1em', paddingTop: '8px' }),
    ).not.toHaveProperty('msoMarginTopAlt');
  });

  it('returns the same style when there is no vertical padding', () => {
    const style = { paddingLeft: '20px', color: 'red' };
    expect(withOutlookBlockSpacing(style)).toBe(style);
  });
});
