import type { JSONContent } from '@tiptap/core';
import { inlineCssToJs } from '../utils/styles';
import {
  type CssRecord,
  type LegacyTheme,
  legacyTheme,
  lineHeightPercent,
  type Side,
  sideValue,
  toPx,
} from './legacy-theme';
import type { Align, EmailTheme, FontFace } from './types';

export interface ConvertLegacyOptions {
  emoji?: (name: string) => string | null | undefined;
}

let context: LegacyTheme = legacyTheme(undefined);
let options: ConvertLegacyOptions = {};
const SIDES: Side[] = ['Top', 'Right', 'Bottom', 'Left'];

type Attrs = Record<string, unknown>;

const LAYOUT_WRAPPERS = new Set([
  'container',
  'section',
  'div',
  'body',
  'table',
  'tableRow',
  'tableCell',
  'tableHeader',
]);
const COLUMN_PARENTS = new Set(['twoColumns', 'threeColumns', 'fourColumns']);
const KEPT_MARKS = new Set([
  'bold',
  'italic',
  'underline',
  'strike',
  'code',
  'link',
  'textStyle',
  'superscript',
  'sup',
  'highlight',
]);

const num = (value: unknown): number | null => {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number.parseFloat(String(value));
  return Number.isFinite(parsed) ? parsed : null;
};

function parseStyle(node: JSONContent) {
  return inlineCssToJs(String(node.attrs?.style ?? '')) as Record<
    string,
    string
  >;
}

function boxFrom(style: CssRecord, emPx = context.basePx) {
  const box = {
    paddingTop: 0,
    paddingRight: 0,
    paddingBottom: 0,
    paddingLeft: 0,
  };
  for (const side of SIDES) {
    box[`padding${side}`] = toPx(sideValue(style, 'padding', side), emPx) ?? 0;
  }
  return box;
}

type TextKey = 'paragraph' | 'listParagraph' | 'h1' | 'h2' | 'h3';

function themeTextDefaults(key: TextKey) {
  const theme = context.theme;
  switch (key) {
    case 'paragraph':
      return {
        size: theme.fontSize,
        lineHeight: theme.lineHeight,
        Top: theme.paragraphPaddingTop,
        Bottom: theme.paragraphPaddingBottom,
      };
    case 'listParagraph':
      return {
        size: theme.fontSize,
        lineHeight: theme.lineHeight,
        Top: 0,
        Bottom: 0,
      };
    default:
      return {
        size: theme[`${key}Size`],
        lineHeight: theme.headingLineHeight,
        Top: theme[`${key}PaddingTop`],
        Bottom: 0,
      };
  }
}

function alignOf(value: unknown): Align | null {
  return value === 'left' || value === 'center' || value === 'right'
    ? value
    : null;
}

function textAttrs(node: JSONContent, key: TextKey, parentPx: number): Attrs {
  const style = parseStyle(node);
  const themed = context.css[key] ?? {};
  const defaults = themeTextDefaults(key);
  const size =
    toPx(style.fontSize, parentPx) ??
    toPx(themed.fontSize, parentPx) ??
    parentPx;
  const result: Attrs = {
    fontSize: Math.abs(size - defaults.size) > 0.01 ? size : null,
    lineHeight: null,
    letterSpacing: toPx(style.letterSpacing, size),
    color: style.color ?? null,
    backgroundColor: style.backgroundColor ?? null,
    align: alignOf(
      node.attrs?.alignment ?? node.attrs?.align ?? style.textAlign,
    ),
  };
  const lineHeight =
    lineHeightPercent(style.lineHeight, size) ??
    lineHeightPercent(themed.lineHeight, size);
  if (lineHeight !== null && Math.abs(lineHeight - defaults.lineHeight) > 0.5) {
    result.lineHeight = lineHeight;
  }
  for (const side of SIDES) {
    const inlinePadding = toPx(sideValue(style, 'padding', side), size);
    const margin = toPx(sideValue(style, 'margin', side), size) ?? 0;
    const themedPadding = toPx(sideValue(themed, 'padding', side), size) ?? 0;
    const value = (inlinePadding ?? themedPadding) + margin;
    const fallback =
      side === 'Top' ? defaults.Top : side === 'Bottom' ? defaults.Bottom : 0;
    result[`padding${side}`] = Math.abs(value - fallback) > 0.01 ? value : null;
  }
  return result;
}

function listAttrs(node: JSONContent, parentPx: number, nested: boolean) {
  const style = parseStyle(node);
  const attrs: Attrs = {};
  if (style.color) attrs.color = style.color;
  const bottom = toPx(sideValue(style, 'padding', 'Bottom'), parentPx);
  const themed = nested ? 0 : context.theme.listPaddingBottom;
  if (bottom !== null && Math.abs(bottom - themed) > 0.01) {
    attrs.paddingBottom = bottom;
  }
  return Object.keys(attrs).length ? { attrs } : {};
}

function listItemAttrs(node: JSONContent, parentPx: number) {
  const style = parseStyle(node);
  const attrs: Attrs = {};
  const defaults = {
    Top: context.theme.listItemPaddingTop,
    Bottom: context.theme.listItemPaddingBottom,
  };
  for (const side of ['Top', 'Bottom'] as const) {
    const padding = toPx(sideValue(style, 'padding', side), parentPx);
    if (padding === null) continue;
    const value =
      padding + (toPx(sideValue(style, 'margin', side), parentPx) ?? 0);
    if (Math.abs(value - defaults[side]) > 0.01)
      attrs[`padding${side}`] = value;
  }
  return Object.keys(attrs).length ? { attrs } : {};
}

function convertMarks(marks: JSONContent['marks']) {
  if (!marks) return undefined;
  const result = marks
    .filter((mark) => KEPT_MARKS.has(mark.type))
    .map((mark) => {
      if (mark.type === 'sup') return { type: 'superscript' };
      if (mark.type === 'link') {
        return {
          type: 'link',
          attrs: {
            href: mark.attrs?.href ?? null,
            target: mark.attrs?.target ?? '_blank',
            rel: mark.attrs?.rel ?? null,
          },
        };
      }
      if (mark.type === 'highlight') {
        return {
          type: 'highlight',
          attrs: { color: mark.attrs?.color ?? null },
        };
      }
      if (mark.type === 'textStyle') {
        return {
          type: 'textStyle',
          attrs: { color: mark.attrs?.color ?? null },
        };
      }
      return { type: mark.type };
    });
  return result.length ? result : undefined;
}

function convertInline(content: JSONContent[] | undefined): JSONContent[] {
  const result: JSONContent[] = [];
  for (const node of content ?? []) {
    if (node.type === 'text' && node.text) {
      result.push({
        type: 'text',
        text: node.text,
        marks: convertMarks(node.marks),
      });
    } else if (node.type === 'hardBreak') {
      result.push({ type: 'hardBreak' });
    } else if (node.type === 'emoji') {
      const name = String(node.attrs?.name ?? '');
      const text = options.emoji?.(name) ?? `:${name}:`;
      if (text)
        result.push({ type: 'text', text, marks: convertMarks(node.marks) });
    } else if (node.type === 'variable' || node.type === 'mention') {
      const id = String(node.attrs?.id ?? node.attrs?.label ?? '');
      if (id)
        result.push({
          type: 'variable',
          attrs: { id, fallback: String(node.attrs?.fallback ?? '') },
          marks: convertMarks(node.marks),
        });
    } else if (node.content) {
      result.push(...convertInline(node.content));
    }
  }
  return result;
}

function paragraph(
  node: JSONContent,
  key: TextKey = 'paragraph',
  parentPx = context.basePx,
): JSONContent {
  const content = convertInline(node.content);
  if (content.at(-1)?.type === 'hardBreak') content.pop();
  return {
    type: 'paragraph',
    attrs: textAttrs(node, key, parentPx),
    ...(content.length ? { content } : {}),
  };
}

function dropInvisibleTrailingParagraph(blocks: JSONContent[]) {
  const last = blocks.at(-1);
  const previous = blocks.at(-2);
  if (
    last?.type === 'paragraph' &&
    !last.content?.length &&
    previous &&
    previous.type !== 'paragraph'
  ) {
    blocks.pop();
  }
  return blocks;
}

function convertBlocks(
  content: JSONContent[] | undefined,
  parentPx = context.basePx,
  inList = false,
): JSONContent[] {
  const result: JSONContent[] = [];
  for (const node of content ?? []) {
    result.push(...convertBlock(node, parentPx, inList));
  }
  return result;
}

function imageWidth(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  if (String(value).trim().endsWith('%')) return null;
  return num(value);
}

function convertBlock(
  node: JSONContent,
  parentPx = context.basePx,
  inList = false,
): JSONContent[] {
  switch (node.type) {
    case 'paragraph':
      return [
        paragraph(node, inList ? 'listParagraph' : 'paragraph', parentPx),
      ];
    case 'heading': {
      const level = Math.min(Math.max(Number(node.attrs?.level ?? 1), 1), 3);
      const converted = paragraph(node, `h${level}` as TextKey, parentPx);
      return [
        {
          ...converted,
          type: 'heading',
          attrs: {
            ...converted.attrs,
            level,
          },
        },
      ];
    }
    case 'bulletList':
    case 'orderedList':
      return [
        {
          type: node.type,
          ...listAttrs(node, parentPx, inList),
          content: (node.content ?? []).map((item) => {
            const blocks = convertBlocks(item.content, parentPx, true);
            if (blocks[0]?.type !== 'paragraph') {
              blocks.unshift({ type: 'paragraph', attrs: {} });
            }
            return {
              type: 'listItem',
              ...listItemAttrs(item, parentPx),
              content: blocks,
            };
          }),
        },
      ];
    case 'blockquote': {
      const blocks = convertBlocks(node.content, parentPx);
      return [
        {
          type: 'blockquote',
          content: blocks.length ? blocks : [{ type: 'paragraph' }],
        },
      ];
    }
    case 'codeBlock':
      return [
        {
          type: 'codeBlock',
          content: (node.content ?? []).filter((t) => t.type === 'text'),
        },
      ];
    case 'youtube':
    case 'twitter':
    case 'plot':
    case 'image': {
      const style = parseStyle(node);
      return [
        {
          type: 'emailImage',
          attrs: {
            embed: embedOf(node),
            src: node.attrs?.src ?? node.attrs?.internal_imageSource ?? '',
            alt: node.attrs?.alt ?? '',
            width: imageWidth(node.attrs?.width),
            height: imageWidth(node.attrs?.width)
              ? num(node.attrs?.height)
              : null,
            href: node.attrs?.href || node.attrs?.internal_linkHref || null,
            align:
              alignOf(node.attrs?.alignment ?? node.attrs?.align) ?? 'left',
            borderRadius: toPx(style.borderRadius, parentPx),
            ...boxFrom(style, parentPx),
          },
        },
      ];
    }
    case 'button': {
      const style = parseStyle(node);
      const box = boxFrom(style);
      const text = convertInline(node.content);
      return [
        {
          type: 'emailButton',
          attrs: {
            href: node.attrs?.href ?? '#',
            align:
              alignOf(node.attrs?.alignment ?? node.attrs?.align) ?? 'left',
            backgroundColor: style.backgroundColor ?? null,
            color: style.color ?? null,
            borderRadius: num(style.borderRadius),
            buttonPaddingX: style.paddingLeft ? box.paddingLeft : null,
            buttonPaddingY: style.paddingTop ? box.paddingTop : null,
          },
          ...(text.length ? { content: text } : {}),
        },
      ];
    }
    case 'divider':
    case 'horizontalRule': {
      const style = parseStyle(node);
      const theme = context.theme;
      const themed = context.css.hr ?? {};
      const below =
        toPx(sideValue(style, 'padding', 'Bottom'), parentPx) ??
        toPx(sideValue(themed, 'padding', 'Bottom'), parentPx) ??
        theme.dividerSpacing;
      return [
        {
          type: 'emailDivider',
          attrs: {
            paddingTop:
              toPx(sideValue(style, 'margin', 'Top'), parentPx) ?? parentPx / 2,
            paddingRight: 0,
            paddingLeft: 0,
            paddingBottom:
              below +
              (toPx(sideValue(style, 'margin', 'Bottom'), parentPx) ??
                parentPx / 2),
            color:
              /#[0-9a-f]{3,8}|rgba?\([^)]*\)/i.exec(
                String(style.borderTopColor ?? style.borderTop ?? ''),
              )?.[0] ?? theme.dividerColor,
            thickness:
              toPx(style.borderTopWidth ?? style.borderWidth, parentPx) ??
              theme.dividerThickness,
          },
        },
      ];
    }
    case 'htmlContent': {
      const html = String(node.attrs?.content ?? '');
      return html.trim() ? [{ type: 'emailHtml', attrs: { html } }] : [];
    }
    case 'socialLinks': {
      const links: Record<string, string> = {};
      for (const [network, href] of Object.entries(
        (node.attrs?.links ?? {}) as Record<string, unknown>,
      )) {
        if (typeof href === 'string' && href) links[network] = href;
      }
      return [{ type: 'emailSocialLinks', attrs: { links } }];
    }
    case 'dataTable':
      return [convertDataTable(node, parentPx)];
    case 'ogLinkPreview': {
      const href = String(node.attrs?.internal_linkHref ?? '');
      return href
        ? [
            {
              type: 'paragraph',
              attrs: textAttrs({}, 'paragraph', parentPx),
              content: [
                {
                  type: 'text',
                  text: href,
                  marks: [
                    {
                      type: 'link',
                      attrs: { href, target: '_blank', rel: null },
                    },
                  ],
                },
              ],
            },
          ]
        : [];
    }
    case 'footer':
      return convertBlocks(
        node.content,
        toPx(context.css.footer?.fontSize, parentPx) ?? parentPx,
      );
    default:
      if (COLUMN_PARENTS.has(node.type ?? '')) return [convertRow(node)];
      if (node.type === 'tableRow' && !inList) {
        const cells = (node.content ?? []).filter(
          (cell) => cell.type === 'tableCell' || cell.type === 'tableHeader',
        );
        if (cells.length > 1 && cells.length <= 4) {
          return [convertRow({ ...node, attrs: {}, content: cells })];
        }
      }
      if (LAYOUT_WRAPPERS.has(node.type ?? '') || node.content) {
        return convertBlocks(node.content, parentPx, inList);
      }
      return [];
  }
}

function embedOf(node: JSONContent) {
  const attrs = node.attrs ?? {};
  if (node.type === 'youtube' || node.type === 'twitter') {
    return { kind: node.type, url: attrs.internal_linkHref ?? null };
  }
  if (node.type === 'plot') {
    return {
      kind: 'chart',
      chartType: attrs.internal_chartType ?? null,
      title: attrs.internal_title ?? null,
      data: attrs.internal_rawData ?? null,
      colors: attrs.internal_colors ?? null,
      darkMode: attrs.internal_darkMode ?? null,
    };
  }
  return null;
}

function convertDataTable(node: JSONContent, parentPx: number): JSONContent {
  const attrs = node.attrs ?? {};
  const borders = ['all', 'horizontal', 'none'].includes(String(attrs.borders))
    ? attrs.borders
    : 'all';
  return {
    type: 'emailTable',
    attrs: {
      headerRow: attrs.headerRow !== false,
      headerColumn: attrs.headerColumn === true,
      striped: attrs.striped === true,
      borders,
    },
    content: (node.content ?? []).map((row) => ({
      type: 'emailTableRow',
      content: (row.content ?? []).map((cell) => {
        const blocks = convertBlocks(cell.content, parentPx).filter(
          (block) => block.type === 'paragraph' || block.type === 'emailImage',
        );
        return {
          type: 'emailTableCell',
          attrs: { align: alignOf(cell.attrs?.align) },
          content: blocks.length ? blocks : [{ type: 'paragraph' }],
        };
      }),
    })),
  };
}

function flattenRows(block: JSONContent): JSONContent[] {
  if (block.type !== 'emailRow') return [block];
  return (block.content ?? []).flatMap((column) =>
    (column.content ?? []).flatMap(flattenRows),
  );
}

function convertRow(node: JSONContent): JSONContent {
  const style = parseStyle(node);
  const columns = (node.content ?? []).slice(0, 4).map((column) => {
    const columnStyle = parseStyle(column);
    const blocks = dropInvisibleTrailingParagraph(
      convertBlocks(column.content).flatMap(flattenRows),
    );
    return {
      type: 'emailColumn',
      attrs: {
        ...boxFrom(columnStyle),
        width: num(columnStyle.width ?? column.attrs?.width),
        verticalAlign:
          columnStyle.verticalAlign === 'middle' ||
          columnStyle.verticalAlign === 'bottom'
            ? columnStyle.verticalAlign
            : 'top',
        backgroundColor: columnStyle.backgroundColor ?? null,
        color: columnStyle.color ?? null,
      },
      content: blocks.length ? blocks : [{ type: 'paragraph' }],
    };
  });
  return {
    type: 'emailRow',
    attrs: { ...boxFrom(style), align: 'left' },
    content: columns,
  };
}

const FONT_FACE = /@font-face\s*\{([^}]*)\}/g;

function parseRules(css: string) {
  const rules: { selectors: string[]; style: Record<string, string> }[] = [];
  const withoutAtRules = css.replace(/@[^{]+\{[^}]*\}/g, '');
  for (const match of withoutAtRules.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    rules.push({
      selectors: match[1]!.split(',').map((s) => s.trim()),
      style: inlineCssToJs(match[2]!.trim()) as Record<string, string>,
    });
  }
  return rules;
}

function themeFrom(global: JSONContent | undefined): Partial<EmailTheme> {
  const data = (global?.attrs?.data ?? {}) as { css?: string };
  const theme: Partial<EmailTheme> = { ...context.theme };

  let css = data.css ?? '';
  const fonts: FontFace[] = [];
  for (const match of css.matchAll(FONT_FACE)) {
    const declarations = match[1]!;
    const family = /font-family:\s*['"]?([^;'"]+)['"]?/.exec(declarations)?.[1];
    const url = /url\(\s*['"]?([^'")]+)['"]?\s*\)/.exec(declarations)?.[1];
    const weight = /font-weight:\s*([^;]+)/.exec(declarations)?.[1]?.trim();
    if (family && url) fonts.push({ family: family.trim(), url, weight });
  }
  if (fonts.length) {
    theme.fonts = fonts;
    css = css.replace(FONT_FACE, '');
  }

  const leftover: string[] = [];
  for (const rule of parseRules(css)) {
    const promoted = new Set<string>();
    const isBody = rule.selectors.includes('body');
    const isHeading = rule.selectors.every((s) => /^h[1-6]$/.test(s));
    if (isBody && rule.style.fontFamily) {
      theme.fontFamily = rule.style.fontFamily;
      promoted.add('fontFamily');
    }
    if (isHeading && rule.style.fontFamily) {
      theme.headingFontFamily = rule.style.fontFamily;
      promoted.add('fontFamily');
    }
    if (isHeading && rule.style.fontWeight) {
      theme.headingWeight = num(rule.style.fontWeight) ?? 600;
      promoted.add('fontWeight');
    }
    const isColumnAlign =
      rule.selectors.length === 1 &&
      rule.selectors[0]!.includes('__react-email-column') &&
      rule.style.verticalAlign === 'top';
    if (isColumnAlign) promoted.add('verticalAlign');
    const rest = Object.entries(rule.style).filter(([k]) => !promoted.has(k));
    if (rest.length) {
      leftover.push(
        `${rule.selectors.join(', ')} { ${rest
          .map(
            ([k, v]) =>
              `${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}: ${v};`,
          )
          .join(' ')} }`,
      );
    }
  }
  theme.customCss = leftover.join('\n');
  return theme;
}

export function convertLegacyDocument(
  doc: JSONContent,
  convertOptions: ConvertLegacyOptions = {},
): JSONContent {
  const global = doc.content?.find((node) => node.type === 'globalContent');
  context = legacyTheme(global);
  options = convertOptions;
  const sections: JSONContent[] = [];
  let loose: JSONContent[] = [];

  const flush = () => {
    if (loose.length) {
      sections.push({ type: 'emailSection', content: loose });
      loose = [];
    }
  };

  for (const node of doc.content ?? []) {
    if (node.type === 'globalContent') continue;
    if (node.type === 'container') {
      flush();
      sections.push(...containerSections(node.content));
      continue;
    }
    if (node.type === 'section') {
      flush();
      sections.push(...containerSections([node]));
      continue;
    }
    loose.push(...convertBlocks([node]));
  }
  flush();
  const finalSections = sections.length
    ? sections.map((section) => ({
        ...section,
        content: dropInvisibleTrailingParagraph([...(section.content ?? [])]),
      }))
    : [{ type: 'emailSection', content: [{ type: 'paragraph' }] }];

  return {
    type: 'doc',
    content: [
      {
        type: 'emailBody',
        attrs: themeFrom(global),
        content: finalSections.map((section) =>
          section.content?.length
            ? section
            : { ...section, content: [{ type: 'paragraph' }] },
        ),
      },
    ],
  };
}

function containerSections(nodes: JSONContent[] | undefined): JSONContent[] {
  const sections: JSONContent[] = [];
  let loose: JSONContent[] = [];
  const flush = () => {
    if (loose.length) sections.push({ type: 'emailSection', content: loose });
    loose = [];
  };
  for (const node of nodes ?? []) {
    if (node.type !== 'section') {
      loose.push(...convertBlock(node));
      continue;
    }
    flush();
    const style = parseStyle(node);
    sections.push({
      type: 'emailSection',
      attrs: {
        ...boxFrom(style),
        backgroundColor: style.backgroundColor ?? null,
        color: style.color ?? null,
        borderRadius: toPx(style.borderRadius, context.basePx) ?? 0,
        align: alignOf(node.attrs?.align ?? node.attrs?.alignment),
      },
      content: convertBlocks(node.content),
    });
  }
  flush();
  return sections;
}
