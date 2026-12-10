import { describe, expect, it } from 'vitest';
import { getMobileFontSizeCss } from './mobile-font-size';

describe('getMobileFontSizeCss', () => {
  it('raises a body size under 16px to 16px on narrow screens', () => {
    expect(getMobileFontSizeCss('14px')).toBe(
      '@media (max-width:480px){.mobile-text{font-size:16px !important}}',
    );
  });

  it.each([
    ['16px'],
    ['18px'],
    ['1em'],
    [undefined],
  ])('returns null for %s', (size) => {
    expect(getMobileFontSizeCss(size)).toBeNull();
  });
});
