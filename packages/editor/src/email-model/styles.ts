import type {
  Box,
  ButtonAttrs,
  ColumnAttrs,
  DividerAttrs,
  EmailTheme,
  ImageAttrs,
  SectionAttrs,
  TextBlockAttrs,
} from './types';

export type Style = Record<string, string>;

const px = (value: number) => `${value}px`;

export function padding(box: Partial<Box>): Style {
  const top = box.paddingTop ?? 0;
  const right = box.paddingRight ?? 0;
  const bottom = box.paddingBottom ?? 0;
  const left = box.paddingLeft ?? 0;
  if (!top && !right && !bottom && !left) return {};
  return { padding: `${px(top)} ${px(right)} ${px(bottom)} ${px(left)}` };
}

export function bodyStyle(theme: EmailTheme): Style {
  return { backgroundColor: theme.backgroundColor, margin: '0' };
}

export function containerStyle(theme: EmailTheme): Style {
  return {
    maxWidth: px(theme.width),
    width: '100%',
    backgroundColor: theme.contentBackgroundColor,
    ...(theme.borderRadius ? { borderRadius: px(theme.borderRadius) } : {}),
    fontFamily: theme.fontFamily,
    fontSize: px(theme.fontSize),
    lineHeight: `${theme.lineHeight}%`,
    color: theme.textColor,
    overflowWrap: 'break-word',
    ...padding(theme),
  };
}

export function sectionStyle(attrs: SectionAttrs): Style {
  const style: Style = { ...padding(attrs) };
  if (attrs.borderRadius) style.borderRadius = px(attrs.borderRadius);
  if (attrs.backgroundColor) style.backgroundColor = attrs.backgroundColor;
  if (attrs.align) style.textAlign = attrs.align;
  return style;
}

export function rowWidth(columns: Pick<ColumnAttrs, 'width'>[]): number | null {
  let total = 0;
  for (const column of columns) {
    if (column.width == null) return null;
    total += column.width;
  }
  return total;
}

export function rowTableStyle(width: number | null): Style {
  return width == null
    ? { width: '100%' }
    : { width: px(width), tableLayout: 'fixed' };
}

export function columnStyle(attrs: ColumnAttrs): Style {
  const style: Style = {
    ...padding(attrs),
    verticalAlign: attrs.verticalAlign,
    boxSizing: 'border-box',
  };
  if (attrs.width != null) style.width = px(attrs.width);
  if (attrs.backgroundColor) style.backgroundColor = attrs.backgroundColor;
  if (attrs.color) style.color = attrs.color;
  return style;
}

export function blockWrapperStyle(attrs: Partial<Box>): Style {
  return { ...padding(attrs) };
}

export function imageStyle(attrs: ImageAttrs): Style {
  const style: Style = {};
  if (attrs.borderRadius != null) style.borderRadius = px(attrs.borderRadius);
  style.maxWidth = '100%';
  return style;
}

export function buttonStyle(attrs: ButtonAttrs): Style {
  const style: Style = {};
  if (attrs.backgroundColor) style.backgroundColor = attrs.backgroundColor;
  if (attrs.color) style.color = attrs.color;
  if (attrs.borderRadius != null) style.borderRadius = px(attrs.borderRadius);
  if (attrs.buttonPaddingY != null) {
    style.paddingTop = px(attrs.buttonPaddingY);
    style.paddingBottom = px(attrs.buttonPaddingY);
  }
  if (attrs.buttonPaddingX != null) {
    style.paddingLeft = px(attrs.buttonPaddingX);
    style.paddingRight = px(attrs.buttonPaddingX);
  }
  return style;
}

export function dividerStyle(attrs: DividerAttrs): Style {
  return {
    border: 'none',
    borderTop: `${attrs.thickness}px solid ${attrs.color}`,
    margin: '0',
    width: '100%',
  };
}

export function textBlockStyle(attrs: TextBlockAttrs): Style {
  const style: Style = {};
  for (const key of [
    'paddingTop',
    'paddingRight',
    'paddingBottom',
    'paddingLeft',
  ] as const) {
    const value = attrs[key];
    if (value != null && value !== 0) style[key] = px(value);
  }
  if (attrs.fontSize != null) style.fontSize = px(attrs.fontSize);
  if (attrs.lineHeight != null) style.lineHeight = `${attrs.lineHeight}%`;
  if (attrs.letterSpacing != null)
    style.letterSpacing = px(attrs.letterSpacing);
  if (attrs.color) style.color = attrs.color;
  if (attrs.align) style.textAlign = attrs.align;
  return style;
}

export type ThemedElement =
  | 'p'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'a'
  | 'button'
  | 'img'
  | 'ul'
  | 'ol'
  | 'li'
  | 'blockquote'
  | 'pre'
  | 'code';

export function themeStyle(element: ThemedElement, theme: EmailTheme): Style {
  const heading = (size: number): Style => ({
    margin: '0',
    fontSize: px(size),
    lineHeight: `${theme.headingLineHeight}%`,
    fontWeight: String(theme.headingWeight),
    ...(theme.headingFontFamily ? { fontFamily: theme.headingFontFamily } : {}),
    ...(theme.headingColor ? { color: theme.headingColor } : {}),
    whiteSpace: 'pre-wrap',
  });
  switch (element) {
    case 'p':
      return { margin: '0', whiteSpace: 'pre-wrap' };
    case 'h1':
      return heading(theme.h1Size);
    case 'h2':
      return heading(theme.h2Size);
    case 'h3':
      return heading(theme.h3Size);
    case 'a':
      return {
        color: theme.linkColor,
        textDecoration: theme.linkUnderline ? 'underline' : 'none',
      };
    case 'button':
      return {
        backgroundColor: theme.buttonBackgroundColor,
        color: theme.buttonColor,
        borderRadius: px(theme.buttonRadius),
        paddingTop: px(theme.buttonPaddingY),
        paddingBottom: px(theme.buttonPaddingY),
        paddingLeft: px(theme.buttonPaddingX),
        paddingRight: px(theme.buttonPaddingX),
        whiteSpace: 'pre-wrap',
      };
    case 'img':
      return { borderRadius: px(theme.imageRadius) };
    case 'ul':
    case 'ol':
      return { margin: '0', paddingLeft: '26px' };
    case 'li':
      return { margin: '0', whiteSpace: 'pre-wrap' };
    case 'blockquote':
      return {
        margin: '0',
        paddingLeft: '12px',
        borderLeft: '3px solid #d1d5db',
      };
    case 'pre':
      return {
        margin: '0',
        padding: '12px 16px',
        borderRadius: '4px',
        backgroundColor: '#f4f4f5',
        whiteSpace: 'pre-wrap',
        fontFamily: 'ui-monospace, Menlo, Consolas, monospace',
      };
    case 'code':
      return {
        fontFamily: 'ui-monospace, Menlo, Consolas, monospace',
        backgroundColor: '#f4f4f5',
        borderRadius: '4px',
        padding: '1px 4px',
      };
  }
}

const THEMED_SELECTORS: Record<ThemedElement, string> = {
  p: 'p',
  h1: 'h1',
  h2: 'h2',
  h3: 'h3',
  a: 'a:not(.email-button)',
  button: 'a.email-button',
  img: 'img',
  ul: 'ul',
  ol: 'ol',
  li: 'li',
  blockquote: 'blockquote',
  pre: 'pre',
  code: ':not(pre) > code',
};

export const toKebab = (key: string) =>
  key.replace(/[A-Z]/g, (match) => `-${match.toLowerCase()}`);

export function styleToCss(style: Style): string {
  let css = '';
  for (const key in style) {
    css += `${toKebab(key)}:${style[key]};`;
  }
  return css;
}

export function mergeStyles(...styles: (Style | undefined)[]): Style {
  return Object.assign({}, ...styles);
}

/**
 * The canvas gets theme defaults from one stylesheet generated by the same
 * `themeStyle` function the email renderer inlines, so both sides share a
 * single source. Node overrides are inline on both sides, so they win on
 * both sides.
 */
export function canvasThemeCss(theme: EmailTheme, scope: string): string {
  let css = `${scope}{white-space:normal;font-variant-ligatures:normal;font-feature-settings:normal;}\n`;
  for (const element of Object.keys(THEMED_SELECTORS) as ThemedElement[]) {
    css += `${scope} ${THEMED_SELECTORS[element]}{${styleToCss(themeStyle(element, theme))}}\n`;
  }
  return css;
}

export function fontFaceCss(theme: EmailTheme): string {
  return theme.fonts
    .map(
      (font) =>
        `@font-face{font-family:'${font.family}';src:url('${font.url}');font-weight:${font.weight ?? '100 900'};font-style:${font.style ?? 'normal'};}`,
    )
    .join('\n');
}

const AT_RULE_BLOCK = /@(font-face|import)[^{;]*(\{[^}]*\}|;)/g;

export function splitCustomCss(css: string): {
  global: string;
  scoped: string;
} {
  const global = (css.match(AT_RULE_BLOCK) ?? []).join('\n');
  const scoped = css.replace(AT_RULE_BLOCK, '').trim();
  return { global, scoped };
}
