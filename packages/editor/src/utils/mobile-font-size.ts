export const MOBILE_TEXT_CLASS = 'mobile-text';
export const MOBILE_MIN_FONT_SIZE_PX = 16;

export function getMobileFontSizeCss(
  bodyFontSize: string | number | undefined,
): string | null {
  const match = /^([\d.]+)px$/.exec(String(bodyFontSize ?? ''));
  if (!match || Number.parseFloat(match[1]) >= MOBILE_MIN_FONT_SIZE_PX) {
    return null;
  }
  return `@media (max-width:480px){.${MOBILE_TEXT_CLASS}{font-size:${MOBILE_MIN_FONT_SIZE_PX}px !important}}`;
}
