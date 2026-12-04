import type { JSONContent } from '@tiptap/core';

export interface Box {
  paddingTop: number;
  paddingRight: number;
  paddingBottom: number;
  paddingLeft: number;
}

export type Align = 'left' | 'center' | 'right';
export type VerticalAlign = 'top' | 'middle' | 'bottom';

export interface FontFace {
  family: string;
  url: string;
  weight?: string;
  style?: string;
}

export interface EmailTheme extends Box {
  width: number;
  align: Align;
  backgroundColor: string;
  contentBackgroundColor: string;
  borderRadius: number;
  fontFamily: string;
  headingFontFamily: string;
  fonts: FontFace[];
  textColor: string;
  fontSize: number;
  lineHeight: number;
  headingColor: string | null;
  headingWeight: number;
  h2Weight?: number | null;
  h3Weight?: number | null;
  headingLineHeight: number;
  h1Size: number;
  h2Size: number;
  h3Size: number;
  linkColor: string;
  linkUnderline: boolean;
  buttonBackgroundColor: string;
  buttonColor: string;
  buttonRadius: number;
  buttonPaddingX: number;
  buttonPaddingY: number;
  buttonFontSize: number;
  buttonWeight: number;
  imageRadius: number;
  paragraphPaddingTop: number;
  paragraphPaddingBottom: number;
  h1PaddingTop: number;
  h2PaddingTop: number;
  h3PaddingTop: number;
  listIndent: number;
  listPaddingBottom: number;
  listItemPaddingTop: number;
  listItemPaddingBottom: number;
  dividerColor: string;
  dividerThickness: number;
  dividerSpacing: number;
  blockquoteColor: string;
  blockquoteFontSize: number;
  blockquoteBorderColor: string;
  customCss: string;
}

export interface TextBlockAttrs {
  paddingTop?: number | null;
  paddingRight?: number | null;
  paddingBottom?: number | null;
  paddingLeft?: number | null;
  backgroundColor?: string | null;
  align?: Align | null;
  fontSize?: number | null;
  lineHeight?: number | null;
  letterSpacing?: number | null;
  color?: string | null;
}

export interface ListAttrs {
  color?: string | null;
  paddingBottom?: number | null;
}

export interface ListItemAttrs {
  paddingTop?: number | null;
  paddingBottom?: number | null;
}

export interface SectionAttrs extends Box {
  backgroundColor: string | null;
  color?: string | null;
  borderRadius: number;
  align: Align | null;
}

export interface RowAttrs extends Box {
  align: Align;
}

export interface ColumnAttrs extends Box {
  width: number | null;
  verticalAlign: VerticalAlign;
  backgroundColor: string | null;
  color: string | null;
}

export interface ImageAttrs extends Box {
  src: string;
  alt: string;
  width: number | null;
  height: number | null;
  href: string | null;
  align: Align;
  borderRadius: number | null;
  embed: EmbedAttrs | null;
}

export interface EmbedAttrs {
  kind: 'youtube' | 'twitter' | 'chart';
  url?: string | null;
  chartType?: string | null;
  title?: string | null;
  data?: string | null;
  colors?: string | null;
  darkMode?: boolean | null;
}

export interface VariableAttrs {
  id: string;
  fallback: string;
}

export interface HtmlAttrs extends Box {
  html: string;
}

export interface SocialLinksAttrs extends Box {
  links: Record<string, string>;
  align: Align;
  iconSize: number;
  gap: number;
}

export type TableBorders = 'all' | 'horizontal' | 'none';

export interface TableAttrs extends Box {
  headerRow: boolean;
  headerColumn: boolean;
  striped: boolean;
  borders: TableBorders;
  borderColor: string;
  headerBackground: string;
  stripeBackground: string;
  cellPaddingX: number;
  cellPaddingY: number;
}

export interface TableCellAttrs {
  align: Align | null;
}

export interface ButtonAttrs extends Box {
  href: string;
  align: Align;
  backgroundColor: string | null;
  color: string | null;
  borderRadius: number | null;
  buttonPaddingX: number | null;
  buttonPaddingY: number | null;
}

export interface DividerAttrs extends Box {
  color: string;
  thickness: number;
}

export type EmailModelJSON = JSONContent;
