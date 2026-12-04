import type { JSONContent } from '@tiptap/core';
import { inlineCssToJs } from '../utils/styles';
import { DEFAULT_THEME } from './theme';
import type { Align, EmailTheme, FontFace } from './types';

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

function boxFrom(style: Record<string, string>) {
  const shorthand = style.padding?.split(/\s+/).map((v) => num(v) ?? 0);
  const [t, r, b, l] = shorthand
    ? [
        shorthand[0],
        shorthand[1] ?? shorthand[0],
        shorthand[2] ?? shorthand[0],
        shorthand[3] ?? shorthand[1] ?? shorthand[0],
      ]
    : [0, 0, 0, 0];
  return {
    paddingTop: num(style.paddingTop) ?? t ?? 0,
    paddingRight: num(style.paddingRight) ?? r ?? 0,
    paddingBottom: num(style.paddingBottom) ?? b ?? 0,
    paddingLeft: num(style.paddingLeft) ?? l ?? 0,
  };
}

function lineHeightPercent(value: string | undefined, fontSize: number | null) {
  if (!value) return null;
  if (value.endsWith('%')) return num(value);
  if (value.endsWith('px') && fontSize) {
    return Math.round(((num(value) ?? 0) / fontSize) * 100);
  }
  const unitless = num(value);
  return unitless === null ? null : Math.round(unitless * 100);
}

function alignOf(value: unknown): Align | null {
  return value === 'left' || value === 'center' || value === 'right'
    ? value
    : null;
}

function textAttrs(node: JSONContent): Attrs {
  const style = parseStyle(node);
  const fontSize = num(style.fontSize);
  return {
    ...boxFrom(style),
    fontSize,
    lineHeight: lineHeightPercent(style.lineHeight, fontSize),
    letterSpacing: num(style.letterSpacing),
    color: style.color ?? null,
    align: alignOf(
      node.attrs?.alignment ?? node.attrs?.align ?? style.textAlign,
    ),
  };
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
    } else if (node.content) {
      result.push(...convertInline(node.content));
    }
  }
  return result;
}

function paragraph(node: JSONContent): JSONContent {
  const content = convertInline(node.content);
  return {
    type: 'paragraph',
    attrs: textAttrs(node),
    ...(content.length ? { content } : {}),
  };
}

/** Same rule the legacy serializer applies: a trailing empty paragraph after
 * a non-paragraph block never reached the sent email. */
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

function convertBlocks(content: JSONContent[] | undefined): JSONContent[] {
  const result: JSONContent[] = [];
  for (const node of content ?? []) {
    result.push(...convertBlock(node));
  }
  return result;
}

function convertBlock(node: JSONContent): JSONContent[] {
  switch (node.type) {
    case 'paragraph':
      return [paragraph(node)];
    case 'heading': {
      const converted = paragraph(node);
      return [
        {
          ...converted,
          type: 'heading',
          attrs: {
            ...converted.attrs,
            level: Math.min(Math.max(Number(node.attrs?.level ?? 1), 1), 3),
          },
        },
      ];
    }
    case 'bulletList':
    case 'orderedList':
      return [
        {
          type: node.type,
          content: (node.content ?? []).map((item) => {
            const blocks = convertBlocks(item.content);
            if (blocks[0]?.type !== 'paragraph') {
              blocks.unshift({ type: 'paragraph', attrs: {} });
            }
            return { type: 'listItem', content: blocks };
          }),
        },
      ];
    case 'blockquote': {
      const blocks = convertBlocks(node.content);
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
    case 'image': {
      const style = parseStyle(node);
      return [
        {
          type: 'emailImage',
          attrs: {
            src: node.attrs?.src ?? '',
            alt: node.attrs?.alt ?? '',
            width: num(node.attrs?.width),
            height: num(node.attrs?.height),
            href: node.attrs?.href || null,
            align:
              alignOf(node.attrs?.alignment ?? node.attrs?.align) ?? 'left',
            borderRadius: null,
            ...boxFrom(style),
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
    case 'horizontalRule':
      return [{ type: 'emailDivider' }];
    default:
      if (COLUMN_PARENTS.has(node.type ?? '')) return [convertRow(node)];
      if (LAYOUT_WRAPPERS.has(node.type ?? '') || node.content) {
        return convertBlocks(node.content);
      }
      return [];
  }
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

interface LegacyStyleInput {
  prop: string;
  value?: unknown;
}
interface LegacyStyle {
  id: string;
  inputs: LegacyStyleInput[];
}

function legacyValue(styles: LegacyStyle[], id: string, prop: string) {
  return styles.find((s) => s.id === id)?.inputs.find((i) => i.prop === prop)
    ?.value;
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
  const data = (global?.attrs?.data ?? {}) as {
    styles?: LegacyStyle[];
    css?: string;
  };
  const styles = data.styles ?? [];
  const theme: Partial<EmailTheme> = {};
  const set = <K extends keyof EmailTheme>(key: K, value: unknown) => {
    if (value === undefined || value === null || value === '') return;
    const current = DEFAULT_THEME[key];
    (theme as Attrs)[key] =
      typeof current === 'number' ? (num(value) ?? current) : value;
  };

  set('width', legacyValue(styles, 'container', 'width'));
  set('align', legacyValue(styles, 'container', 'align'));
  for (const side of ['Top', 'Right', 'Bottom', 'Left'] as const) {
    set(`padding${side}`, legacyValue(styles, 'container', `padding${side}`));
  }
  set('borderRadius', legacyValue(styles, 'container', 'borderRadius'));
  set(
    'contentBackgroundColor',
    legacyValue(styles, 'container', 'backgroundColor'),
  );
  set('backgroundColor', legacyValue(styles, 'body', 'backgroundColor'));
  set(
    'textColor',
    legacyValue(styles, 'typography', 'color') ??
      legacyValue(styles, 'container', 'color'),
  );
  set('fontSize', legacyValue(styles, 'typography', 'fontSize'));
  set('lineHeight', legacyValue(styles, 'typography', 'lineHeight'));
  set('headingWeight', legacyValue(styles, 'h1', 'fontWeight'));
  set('h1Size', legacyValue(styles, 'h1', 'fontSize'));
  set('h2Size', legacyValue(styles, 'h2', 'fontSize'));
  set('h3Size', legacyValue(styles, 'h3', 'fontSize'));
  set('linkColor', legacyValue(styles, 'link', 'color'));
  const decoration = legacyValue(styles, 'link', 'textDecoration');
  if (decoration) theme.linkUnderline = decoration !== 'none';
  set('imageRadius', legacyValue(styles, 'image', 'borderRadius'));
  set(
    'buttonBackgroundColor',
    legacyValue(styles, 'button', 'backgroundColor'),
  );
  set('buttonColor', legacyValue(styles, 'button', 'color'));
  set('buttonRadius', legacyValue(styles, 'button', 'borderRadius'));
  set('buttonPaddingX', legacyValue(styles, 'button', 'paddingLeft'));
  set('buttonPaddingY', legacyValue(styles, 'button', 'paddingTop'));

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

/**
 * Converts a document of the current HTML-shaped schema to the
 * email-native model. Layout wrappers deeper than Section > Row > Column are
 * flattened, so arbitrarily deep imports become a bounded tree.
 */
export function convertLegacyDocument(doc: JSONContent): JSONContent {
  const global = doc.content?.find((node) => node.type === 'globalContent');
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
        borderRadius: num(style.borderRadius) ?? 0,
        align: alignOf(node.attrs?.align ?? node.attrs?.alignment),
      },
      content: convertBlocks(node.content),
    });
  }
  flush();
  return sections;
}
