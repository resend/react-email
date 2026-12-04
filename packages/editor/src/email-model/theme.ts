import type { Box, EmailTheme } from './types';

export const ZERO_BOX: Box = {
  paddingTop: 0,
  paddingRight: 0,
  paddingBottom: 0,
  paddingLeft: 0,
};

export const DEFAULT_THEME: EmailTheme = {
  width: 600,
  align: 'center',
  backgroundColor: '#ffffff',
  contentBackgroundColor: '#ffffff',
  paddingTop: 32,
  paddingRight: 32,
  paddingBottom: 32,
  paddingLeft: 32,
  borderRadius: 0,
  fontFamily:
    "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  headingFontFamily: '',
  fonts: [],
  textColor: '#111111',
  fontSize: 14,
  lineHeight: 155,
  headingColor: null,
  headingWeight: 600,
  headingLineHeight: 120,
  h1Size: 32,
  h2Size: 24,
  h3Size: 20,
  linkColor: '#0670DB',
  linkUnderline: true,
  buttonBackgroundColor: '#000000',
  buttonColor: '#ffffff',
  buttonRadius: 4,
  buttonPaddingX: 12,
  buttonPaddingY: 7,
  imageRadius: 0,
  customCss: '',
};

export function resolveTheme(attrs: Partial<EmailTheme> | undefined | null) {
  const theme: EmailTheme = { ...DEFAULT_THEME };
  if (!attrs) {
    return theme;
  }
  for (const key of Object.keys(DEFAULT_THEME) as (keyof EmailTheme)[]) {
    const value = attrs[key];
    if (value !== undefined && value !== null) {
      (theme as unknown as Record<string, unknown>)[key] = value;
    }
  }
  return theme;
}
