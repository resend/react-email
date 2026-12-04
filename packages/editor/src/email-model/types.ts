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
  imageRadius: number;
  customCss: string;
}

export interface TextBlockAttrs extends Partial<Box> {
  align?: Align | null;
  fontSize?: number | null;
  lineHeight?: number | null;
  letterSpacing?: number | null;
  color?: string | null;
}

export interface SectionAttrs extends Box {
  backgroundColor: string | null;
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
