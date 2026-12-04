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
  h2Weight: null,
  h3Weight: null,
  headingLineHeight: 144,
  h1Size: 31.5,
  h2Size: 25.2,
  h3Size: 19.6,
  linkColor: '#0670DB',
  linkUnderline: true,
  buttonBackgroundColor: '#000000',
  buttonColor: '#ffffff',
  buttonRadius: 4,
  buttonPaddingX: 12,
  buttonPaddingY: 7,
  buttonFontSize: 12.25,
  buttonWeight: 500,
  imageRadius: 0,
  paragraphPaddingTop: 7,
  paragraphPaddingBottom: 7,
  h1PaddingTop: 12.25,
  h2PaddingTop: 9.8,
  h3PaddingTop: 7.62,
  listIndent: 29.4,
  listPaddingBottom: 18.2,
  listItemPaddingTop: 8.4,
  listItemPaddingBottom: 0,
  dividerColor: '#eaeaea',
  dividerThickness: 2,
  dividerSpacing: 14,
  blockquoteColor: '#7e8a9a',
  blockquoteFontSize: 15.4,
  blockquoteBorderColor: '#acb3be',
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
