import { type Attribute, mergeAttributes } from '@tiptap/core';
import Heading from '@tiptap/extension-heading';
import Paragraph from '@tiptap/extension-paragraph';
import { styleToCss, textBlockStyle } from './styles';
import type { TextBlockAttrs } from './types';

export const textBlockDefaults: Required<TextBlockAttrs> = {
  paddingTop: 0,
  paddingRight: 0,
  paddingBottom: 0,
  paddingLeft: 0,
  align: null,
  fontSize: null,
  lineHeight: null,
  letterSpacing: null,
  color: null,
};

function typedAttrsOf(element: HTMLElement): Record<string, unknown> {
  try {
    return JSON.parse(element.getAttribute('data-attrs') ?? '{}');
  } catch {
    return {};
  }
}

function textAttributes(): Record<string, Attribute> {
  const result: Record<string, Attribute> = {};
  for (const [key, value] of Object.entries(textBlockDefaults)) {
    result[key] = {
      default: value,
      rendered: false,
      parseHTML: (element) => typedAttrsOf(element)[key] ?? value,
    };
  }
  return result;
}

/** Inline style for the canvas, plus the typed values so copy and paste
 * inside the editor keeps them. */
function styleAttribute(attrs: Record<string, unknown>) {
  const css = styleToCss(textBlockStyle(attrs as TextBlockAttrs));
  const typed: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(textBlockDefaults)) {
    if (attrs[key] !== value) typed[key] = attrs[key];
  }
  return {
    ...(css ? { style: css } : {}),
    ...(Object.keys(typed).length
      ? { 'data-attrs': JSON.stringify(typed) }
      : {}),
  };
}

export const EmailParagraph = Paragraph.extend({
  addAttributes() {
    return textAttributes();
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      'p',
      mergeAttributes(HTMLAttributes, styleAttribute(node.attrs)),
      0,
    ];
  },
});

export const EmailHeading = Heading.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ...textAttributes(),
    };
  },
  renderHTML({ node, HTMLAttributes }) {
    const level = this.options.levels.includes(node.attrs.level)
      ? node.attrs.level
      : this.options.levels[0];
    return [
      `h${level}`,
      mergeAttributes(HTMLAttributes, styleAttribute(node.attrs)),
      0,
    ];
  },
}).configure({ levels: [1, 2, 3] });
