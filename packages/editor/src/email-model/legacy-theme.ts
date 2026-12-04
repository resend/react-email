import type { JSONContent } from '@tiptap/core';
import { getMergedCssJs } from '../plugins/email-theming/extension';
import { inferThemeFromPanelStyles } from '../plugins/email-theming/normalization';
import { DEFAULT_INBOX_FONT_SIZE_PX } from '../plugins/email-theming/themes';
import type { EditorTheme, PanelGroup } from '../plugins/email-theming/types';
import { DEFAULT_THEME } from './theme';
import type { Align, EmailTheme } from './types';

export type CssRecord = Record<string, string | number | undefined>;
export type Side = 'Top' | 'Right' | 'Bottom' | 'Left';

const SIDE_INDEX: Record<Side, number> = {
  Top: 0,
  Right: 1,
  Bottom: 2,
  Left: 3,
};

const round = (value: number) => Math.round(value * 100) / 100;

export function toPx(value: unknown, emPx: number): number | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'number') return value;
  const match = /^(-?[\d.]+)(px|em|rem|%)?$/.exec(String(value).trim());
  if (!match) return null;
  const amount = Number.parseFloat(match[1]!);
  if (!Number.isFinite(amount)) return null;
  if (match[2] === 'em' || match[2] === 'rem') return round(amount * emPx);
  if (match[2] === '%') return null;
  return amount;
}

export function sideValue(
  style: CssRecord,
  prop: 'padding' | 'margin',
  side: Side,
): unknown {
  const direct = style[`${prop}${side}`];
  if (direct !== undefined) return direct;
  const shorthand = style[prop];
  if (shorthand === undefined || shorthand === null) return undefined;
  const parts = String(shorthand).trim().split(/\s+/);
  const expanded = [
    parts[0],
    parts[1] ?? parts[0],
    parts[2] ?? parts[0],
    parts[3] ?? parts[1] ?? parts[0],
  ];
  return expanded[SIDE_INDEX[side]];
}

export function lineHeightPercent(
  value: unknown,
  fontPx: number,
): number | null {
  if (value === undefined || value === null || value === '') return null;
  const text = String(value).trim();
  const amount = Number.parseFloat(text);
  if (!Number.isFinite(amount)) return null;
  if (text.endsWith('%')) return round(amount);
  if (text.endsWith('px')) return round((amount / fontPx) * 100);
  return round(amount * 100);
}

function borderColor(value: unknown): string | null {
  if (!value) return null;
  const match = /(#[0-9a-f]{3,8}|rgba?\([^)]*\))/i.exec(String(value));
  return match ? match[1]! : null;
}

export interface LegacyTheme {
  css: Record<string, CssRecord>;
  basePx: number;
  theme: EmailTheme;
}

export function legacyTheme(global: JSONContent | undefined): LegacyTheme {
  const data = (global?.attrs?.data ?? {}) as {
    styles?: PanelGroup[];
    theme?: string;
  };
  const styles = Array.isArray(data.styles) ? data.styles : undefined;
  const name: EditorTheme =
    data.theme === 'basic' || data.theme === 'minimal'
      ? data.theme
      : (inferThemeFromPanelStyles(styles) ?? 'basic');
  const css = getMergedCssJs(name, styles) as unknown as Record<
    string,
    CssRecord
  >;
  const get = (key: string): CssRecord => css[key] ?? {};
  const basePx = toPx(get('body').fontSize, DEFAULT_INBOX_FONT_SIZE_PX) ?? 14;
  const body = get('body');
  const container = get('container');
  const theme: EmailTheme = { ...DEFAULT_THEME };

  const width = toPx(container.width ?? container.maxWidth, basePx);
  if (width) theme.width = width;
  const align = container.align;
  if (align === 'left' || align === 'center' || align === 'right') {
    theme.align = align as Align;
  }
  for (const side of ['Top', 'Right', 'Bottom', 'Left'] as const) {
    theme[`padding${side}`] =
      toPx(sideValue(container, 'padding', side), basePx) ?? 0;
  }
  theme.borderRadius = toPx(container.borderRadius, basePx) ?? 0;
  theme.backgroundColor = String(body.backgroundColor ?? '#ffffff');
  theme.contentBackgroundColor = String(
    container.backgroundColor ?? theme.backgroundColor,
  );
  theme.fontFamily = String(body.fontFamily ?? DEFAULT_THEME.fontFamily);
  theme.textColor = String(body.color ?? container.color ?? '#000000');
  theme.fontSize = basePx;
  theme.lineHeight =
    lineHeightPercent(container.lineHeight ?? body.lineHeight, basePx) ??
    DEFAULT_THEME.lineHeight;

  const paragraphPx = toPx(get('paragraph').fontSize, basePx) ?? basePx;
  theme.paragraphPaddingTop =
    toPx(sideValue(get('paragraph'), 'padding', 'Top'), paragraphPx) ?? 0;
  theme.paragraphPaddingBottom =
    toPx(sideValue(get('paragraph'), 'padding', 'Bottom'), paragraphPx) ?? 0;

  for (const level of [1, 2, 3] as const) {
    const heading = get(`h${level}`);
    const size = toPx(heading.fontSize, basePx) ?? theme[`h${level}Size`];
    theme[`h${level}Size`] = size;
    theme[`h${level}PaddingTop`] =
      toPx(sideValue(heading, 'padding', 'Top'), size) ?? 0;
  }
  const h1 = get('h1');
  theme.headingWeight = Number(h1.fontWeight ?? theme.headingWeight);
  for (const level of [2, 3] as const) {
    const weight = Number(get(`h${level}`).fontWeight ?? theme.headingWeight);
    theme[`h${level}Weight`] = weight === theme.headingWeight ? null : weight;
  }
  theme.headingLineHeight =
    lineHeightPercent(h1.lineHeight, theme.h1Size) ?? theme.headingLineHeight;
  if (h1.color) theme.headingColor = String(h1.color);

  const list = get('list');
  const item = get('listItem');
  theme.listIndent = round(
    (toPx(sideValue(list, 'padding', 'Left'), basePx) ?? 0) +
      (toPx(sideValue(item, 'margin', 'Left'), basePx) ?? 0),
  );
  theme.listPaddingBottom =
    toPx(sideValue(list, 'padding', 'Bottom'), basePx) ?? 0;
  theme.listItemPaddingTop =
    toPx(sideValue(item, 'padding', 'Top'), basePx) ?? 0;
  theme.listItemPaddingBottom =
    toPx(sideValue(item, 'padding', 'Bottom'), basePx) ?? 0;

  const link = get('link');
  if (link.color) theme.linkColor = String(link.color);
  if (link.textDecoration) theme.linkUnderline = link.textDecoration !== 'none';

  const button = get('button');
  const buttonPx = toPx(button.fontSize, basePx) ?? basePx;
  if (button.backgroundColor) {
    theme.buttonBackgroundColor = String(button.backgroundColor);
  }
  if (button.color) theme.buttonColor = String(button.color);
  theme.buttonFontSize = buttonPx;
  theme.buttonWeight = Number(button.fontWeight ?? theme.buttonWeight);
  theme.buttonRadius =
    toPx(button.borderRadius, buttonPx) ?? theme.buttonRadius;
  theme.buttonPaddingX =
    toPx(sideValue(button, 'padding', 'Left'), buttonPx) ??
    theme.buttonPaddingX;
  theme.buttonPaddingY =
    toPx(sideValue(button, 'padding', 'Top'), buttonPx) ?? theme.buttonPaddingY;

  theme.imageRadius = toPx(get('image').borderRadius, basePx) ?? 0;

  const hr = get('hr');
  theme.dividerThickness =
    toPx(hr.borderTopWidth, basePx) ?? theme.dividerThickness;
  theme.dividerColor = borderColor(hr.borderColor) ?? theme.dividerColor;
  theme.dividerSpacing =
    toPx(sideValue(hr, 'padding', 'Bottom'), basePx) ?? theme.dividerSpacing;

  const quote = get('blockquote');
  theme.blockquoteColor = String(quote.color ?? theme.blockquoteColor);
  theme.blockquoteFontSize = toPx(quote.fontSize, basePx) ?? basePx;
  theme.blockquoteBorderColor =
    borderColor(quote.borderLeft) ?? theme.blockquoteBorderColor;

  return { css, basePx, theme };
}
