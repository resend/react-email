import type { JSONContent } from '@tiptap/core';
import * as React from 'react';
import { Body, Head, Html, Preview, render, toPlainText } from 'react-email';
import {
  ButtonBlock,
  ColumnShell,
  ContentContainer,
  DividerBlock,
  ImageBlock,
  RowShell,
  SectionShell,
} from './components';
import {
  HtmlBlock,
  SocialLinksBlock,
  TableBlock,
  tableCellStyle,
  variableText,
} from './extra-components';
import { extraDefaults, variableDefaults } from './extras';
import { withMobileRules } from './mobile';
import { layoutDefaults } from './nodes';
import {
  bodyStyle,
  fontFaceCss,
  listItemStyle,
  listStyle,
  mergeStyles,
  type Style,
  type ThemedElement,
  textBlockStyle,
  themeStyle,
} from './styles';
import { textBlockDefaults } from './text-nodes';
import { resolveTheme } from './theme';
import type {
  ButtonAttrs,
  ColumnAttrs,
  DividerAttrs,
  EmailTheme,
  HtmlAttrs,
  ImageAttrs,
  RowAttrs,
  SectionAttrs,
  SocialLinksAttrs,
  TableAttrs,
  TableCellAttrs,
  TextBlockAttrs,
} from './types';

type Mark = NonNullable<JSONContent['marks']>[number];

const MARK_ORDER = [
  'link',
  'textStyle',
  'highlight',
  'bold',
  'italic',
  'underline',
  'strike',
  'superscript',
  'code',
];

function withDefaults<T>(defaults: T, attrs: Record<string, unknown> = {}) {
  const result = { ...defaults } as Record<string, unknown>;
  for (const key of Object.keys(attrs)) {
    if (attrs[key] !== undefined) result[key] = attrs[key];
  }
  return result as T;
}

function toReactStyle(
  style: Style,
  outlookSpacing = false,
): React.CSSProperties {
  const { whiteSpace, ...rest } = style;
  const result: Style = whiteSpace === 'pre-wrap' ? rest : { ...style };
  if (result.lineHeight) result.msoLineHeightRule = 'exactly';
  if (outlookSpacing) {
    for (const side of ['Top', 'Bottom'] as const) {
      const value = result[`padding${side}`];
      if (value && Number.parseFloat(value) > 0) {
        result[`msoMargin${side}Alt`] = value;
      }
    }
  }
  return result as React.CSSProperties;
}

export function preserveSpaces(text: string) {
  return text
    .replace(/ {2,}/g, (run) =>
      Array.from(run, (_, index) => (index % 2 === 0 ? ' ' : '\u00a0')).join(
        '',
      ),
    )
    .replace(/^ /, '\u00a0');
}

class EmailRenderer {
  constructor(private theme: EmailTheme) {}

  private themed(element: ThemedElement) {
    return themeStyle(element, this.theme);
  }

  private mark(mark: Mark, child: React.ReactNode, key: number) {
    const attrs = mark.attrs ?? {};
    switch (mark.type) {
      case 'bold':
        return <strong key={key}>{child}</strong>;
      case 'italic':
        return <em key={key}>{child}</em>;
      case 'underline':
        return <u key={key}>{child}</u>;
      case 'strike':
        return <s key={key}>{child}</s>;
      case 'superscript':
        return <sup key={key}>{child}</sup>;
      case 'code':
        return (
          <code key={key} style={toReactStyle(this.themed('code'))}>
            {child}
          </code>
        );
      case 'link':
        return (
          <a
            key={key}
            href={attrs.href as string}
            target={(attrs.target as string) ?? '_blank'}
            rel={(attrs.rel as string) ?? undefined}
            style={toReactStyle(this.themed('a'))}
          >
            {child}
          </a>
        );
      case 'highlight':
        return (
          <mark
            key={key}
            style={{
              backgroundColor: (attrs.color as string) || undefined,
              color: 'inherit',
            }}
          >
            {child}
          </mark>
        );
      case 'textStyle': {
        const style: Style = {};
        if (attrs.color) style.color = attrs.color as string;
        return (
          <span key={key} style={toReactStyle(style)}>
            {child}
          </span>
        );
      }
      default:
        return child;
    }
  }

  private inline(content: JSONContent[] | undefined): React.ReactNode {
    if (!content || content.length === 0) return <br />;
    const trailingBreak = content[content.length - 1]?.type === 'hardBreak';
    const nodes = content.map((node, index) => {
      if (node.type === 'hardBreak') return <br key={index} />;
      if (node.type === 'variable') {
        let rendered: React.ReactNode = variableText(
          withDefaults(variableDefaults, node.attrs),
        );
        const marks = [...(node.marks ?? [])].sort(
          (a, b) => MARK_ORDER.indexOf(b.type) - MARK_ORDER.indexOf(a.type),
        );
        for (const mark of marks) rendered = this.mark(mark, rendered, index);
        return <React.Fragment key={index}>{rendered}</React.Fragment>;
      }
      if (node.type !== 'text') return null;
      const marks = [...(node.marks ?? [])].sort(
        (a, b) => MARK_ORDER.indexOf(b.type) - MARK_ORDER.indexOf(a.type),
      );
      let rendered: React.ReactNode = preserveSpaces(node.text ?? '');
      for (const mark of marks) rendered = this.mark(mark, rendered, index);
      return <React.Fragment key={index}>{rendered}</React.Fragment>;
    });
    return trailingBreak ? [...nodes, <br key="trailing" />] : nodes;
  }

  private textBlock(
    tag: 'p' | 'h1' | 'h2' | 'h3',
    node: JSONContent,
    key: React.Key,
    inList = false,
  ) {
    const attrs = withDefaults<TextBlockAttrs>(textBlockDefaults, node.attrs);
    const style = mergeStyles(
      this.themed(inList ? 'listParagraph' : tag),
      textBlockStyle(attrs),
    );
    return React.createElement(
      tag,
      { key, style: toReactStyle(style, true) },
      this.inline(node.content),
    );
  }

  blocks(content: JSONContent[] | undefined): React.ReactNode[] {
    return (content ?? []).map((node, index) => this.block(node, index));
  }

  block(node: JSONContent, key: React.Key, nested = false): React.ReactNode {
    switch (node.type) {
      case 'paragraph':
        return this.textBlock('p', node, key);
      case 'heading': {
        const level = Math.min(Math.max(Number(node.attrs?.level ?? 1), 1), 3);
        return this.textBlock(`h${level}` as 'h1', node, key);
      }
      case 'bulletList':
      case 'orderedList': {
        const tag = node.type === 'bulletList' ? 'ul' : 'ol';
        return React.createElement(
          tag,
          {
            key,
            style: toReactStyle(
              mergeStyles(
                this.themed(tag),
                nested ? this.themed('nestedList') : undefined,
                listStyle(node.attrs ?? {}),
              ),
              true,
            ),
          },
          (node.content ?? []).map((item, itemIndex) => (
            <li
              key={itemIndex}
              style={toReactStyle(
                mergeStyles(this.themed('li'), listItemStyle(item.attrs ?? {})),
                true,
              )}
            >
              {(item.content ?? []).map((child, childIndex) =>
                child.type === 'paragraph'
                  ? this.textBlock('p', child, childIndex, true)
                  : this.block(child, childIndex, true),
              )}
            </li>
          )),
        );
      }
      case 'blockquote':
        return (
          <blockquote key={key} style={toReactStyle(this.themed('blockquote'))}>
            {this.blocks(node.content)}
          </blockquote>
        );
      case 'codeBlock':
        return (
          <pre key={key} style={this.themed('pre') as React.CSSProperties}>
            <code>{(node.content ?? []).map((t) => t.text).join('')}</code>
          </pre>
        );
      case 'emailImage':
        return (
          <ImageBlock
            key={key}
            attrs={withDefaults<ImageAttrs>(layoutDefaults.image, node.attrs)}
            themed={this.themed('img')}
          />
        );
      case 'emailButton':
        return (
          <ButtonBlock
            key={key}
            attrs={withDefaults<ButtonAttrs>(layoutDefaults.button, node.attrs)}
            themed={this.themed('button')}
          >
            {this.inline(node.content)}
          </ButtonBlock>
        );
      case 'emailDivider':
        return (
          <DividerBlock
            key={key}
            attrs={withDefaults<DividerAttrs>(
              layoutDefaults.divider,
              node.attrs,
            )}
          />
        );
      case 'emailHtml':
        return (
          <HtmlBlock
            key={key}
            attrs={withDefaults<HtmlAttrs>(extraDefaults.html, node.attrs)}
          />
        );
      case 'emailSocialLinks':
        return (
          <SocialLinksBlock
            key={key}
            attrs={withDefaults<SocialLinksAttrs>(
              extraDefaults.socialLinks,
              node.attrs,
            )}
          />
        );
      case 'emailTable': {
        const table = withDefaults<TableAttrs>(extraDefaults.table, node.attrs);
        const rows = node.content ?? [];
        return (
          <TableBlock key={key} attrs={table}>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {(row.content ?? []).map((cell, cellIndex) => {
                  const cellAttrs = withDefaults<TableCellAttrs>(
                    extraDefaults.tableCell,
                    cell.attrs,
                  );
                  return (
                    <td
                      key={cellIndex}
                      style={toReactStyle(
                        tableCellStyle(
                          table,
                          cellAttrs,
                          rowIndex,
                          cellIndex,
                          rows.length,
                        ),
                      )}
                    >
                      {this.blocks(cell.content)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </TableBlock>
        );
      }
      case 'emailRow': {
        const columns = (node.content ?? []).map((column) =>
          withDefaults<ColumnAttrs>(layoutDefaults.column, column.attrs),
        );
        return (
          <RowShell
            key={key}
            attrs={withDefaults<RowAttrs>(layoutDefaults.row, node.attrs)}
            columns={columns}
          >
            {(node.content ?? []).map((column, columnIndex) => (
              <ColumnShell key={columnIndex} attrs={columns[columnIndex]!}>
                {this.blocks(column.content)}
              </ColumnShell>
            ))}
          </RowShell>
        );
      }
      case 'emailSection':
        return (
          <SectionShell
            key={key}
            attrs={withDefaults<SectionAttrs>(
              layoutDefaults.section,
              node.attrs,
            )}
          >
            {this.blocks(node.content)}
          </SectionShell>
        );
      default:
        return null;
    }
  }
}

export interface RenderEmailOptions {
  previewText?: string;
  pretty?: boolean;
}

export function EmailDocumentComponent({
  doc,
  previewText,
}: {
  doc: JSONContent;
  previewText?: string;
}) {
  const body = doc.type === 'emailBody' ? doc : doc.content?.[0];
  const theme = resolveTheme(body?.attrs as Partial<EmailTheme>);
  const renderer = new EmailRenderer(theme);
  const css = [fontFaceCss(theme), theme.customCss].filter(Boolean).join('\n');
  return (
    <Html>
      <Head>{css ? <style>{css}</style> : null}</Head>
      <Body style={toReactStyle(bodyStyle(theme))}>
        {previewText ? <Preview>{previewText}</Preview> : null}
        <ContentContainer theme={theme}>
          {renderer.blocks(body?.content)}
        </ContentContainer>
      </Body>
    </Html>
  );
}

export async function renderEmail(
  doc: JSONContent,
  options: RenderEmailOptions = {},
) {
  const markup = await render(
    <EmailDocumentComponent doc={doc} previewText={options.previewText} />,
    { pretty: options.pretty ?? false },
  );
  const body = doc.type === 'emailBody' ? doc : doc.content?.[0];
  const html = withMobileRules(
    markup,
    resolveTheme(body?.attrs as Partial<EmailTheme>),
  );
  return { html, text: toPlainText(html) };
}
