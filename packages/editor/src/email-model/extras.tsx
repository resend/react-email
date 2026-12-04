import { InputRule, Mark, mergeAttributes, Node } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { NodeView, ViewMutationRecord } from '@tiptap/pm/view';
import {
  SocialLinksBlock,
  TableBlock,
  tableCellStyle,
  variableLabel,
  variableText,
} from './extra-components';
import { attrs, keyOf, ShellView, Slot, serializedNode } from './nodes';
import { blockWrapperStyle, styleToCss } from './styles';
import { ZERO_BOX } from './theme';
import type {
  HtmlAttrs,
  SocialLinksAttrs,
  TableAttrs,
  TableCellAttrs,
} from './types';

export const variableDefaults = { id: '', fallback: '' };

class VariableView implements NodeView {
  dom: HTMLElement;
  constructor(private node: ProseMirrorNode) {
    this.dom = document.createElement('span');
    this.dom.setAttribute('data-email', 'variable');
    this.dom.contentEditable = 'false';
    this.render();
  }
  private render() {
    const { id, fallback } = this.node.attrs as typeof variableDefaults;
    this.dom.textContent = variableLabel(id);
    this.dom.title = variableText({ id, fallback });
    if (fallback) {
      const small = document.createElement('small');
      small.textContent = fallback;
      this.dom.appendChild(small);
    }
  }
  update(node: ProseMirrorNode) {
    if (node.type !== this.node.type) return false;
    if (node.attrs !== this.node.attrs) {
      this.node = node;
      this.render();
    }
    return true;
  }
  ignoreMutation() {
    return true;
  }
}

export const EmailVariable = Node.create({
  name: 'variable',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  marks: '_',
  addAttributes() {
    return attrs(variableDefaults);
  },
  parseHTML() {
    return [
      {
        tag: 'span[data-type="variable"]',
        getAttrs: (element: HTMLElement) => {
          const inner = (element.textContent ?? '').replace(/[{}]/g, '');
          const pipe = inner.indexOf('|');
          return pipe === -1
            ? { id: `{{{${inner.trim()}}}}`, fallback: '' }
            : {
                id: `{{{${inner.slice(0, pipe).trim()}}}}`,
                fallback: inner.slice(pipe + 1),
              };
        },
      },
    ];
  },
  renderHTML({ node }) {
    return [
      'span',
      { 'data-type': 'variable' },
      variableText(node.attrs as typeof variableDefaults),
    ];
  },
  renderText({ node }) {
    return variableText(node.attrs as typeof variableDefaults);
  },
  addNodeView() {
    return ({ node }) => new VariableView(node);
  },
  addInputRules() {
    return [
      new InputRule({
        find: /\{\{\{([\w.]+)(?:\|([^}]*))?\}\}\}$/,
        handler: ({ range, match, chain }) => {
          chain()
            .insertContentAt(range, {
              type: this.name,
              attrs: { id: `{{{${match[1]}}}}`, fallback: match[2] ?? '' },
            })
            .run();
        },
      }),
    ];
  },
});

export const EmailHighlight = Mark.create({
  name: 'highlight',
  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (element) =>
          element.getAttribute('data-color') || element.style.backgroundColor,
        renderHTML: (attributes) =>
          attributes.color
            ? {
                'data-color': attributes.color,
                style: `background-color:${attributes.color};color:inherit`,
              }
            : {},
      },
    };
  },
  parseHTML() {
    return [{ tag: 'mark' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['mark', mergeAttributes(HTMLAttributes), 0];
  },
});

const htmlDefaults: HtmlAttrs = { ...ZERO_BOX, html: '' };

function frameDocument(html: string, host: HTMLElement) {
  const computed = getComputedStyle(host);
  const inherited = [
    `font-family:${computed.fontFamily}`,
    `font-size:${computed.fontSize}`,
    `line-height:${computed.lineHeight}`,
    `color:${computed.color}`,
  ].join(';');
  return `<!doctype html><html><head><base target="_blank"><style>html,body{margin:0;padding:0;overflow:hidden}body{display:flow-root;${inherited}}</style></head><body>${html}</body></html>`;
}

class HtmlView implements NodeView {
  dom: HTMLElement;
  private frame: HTMLIFrameElement | null = null;
  private observer: ResizeObserver | null = null;
  constructor(private node: ProseMirrorNode) {
    this.dom = document.createElement('div');
    this.dom.setAttribute('data-email', 'html');
    this.dom.contentEditable = 'false';
    this.render();
  }
  private render() {
    const { html, ...box } = this.node.attrs as HtmlAttrs;
    this.dom.style.cssText = styleToCss(blockWrapperStyle(box));
    if (!html.trim()) {
      this.frame = null;
      this.observer?.disconnect();
      this.dom.innerHTML =
        '<div data-email="html-empty">Custom HTML (edit it in the inspector)</div>';
      return;
    }
    if (!this.frame) {
      this.dom.textContent = '';
      this.frame = document.createElement('iframe');
      this.frame.setAttribute('data-email', 'html-frame');
      this.frame.setAttribute('sandbox', 'allow-same-origin');
      this.frame.title = 'Custom HTML';
      const frame = this.frame;
      frame.addEventListener('load', () => {
        const body = frame.contentDocument?.body;
        if (!body) return;
        const fit = () => {
          frame.style.height = `${Math.ceil(body.getBoundingClientRect().height)}px`;
        };
        fit();
        this.observer?.disconnect();
        this.observer = new ResizeObserver(fit);
        this.observer.observe(body);
      });
      this.dom.appendChild(frame);
    }
    const frame = this.frame;
    requestAnimationFrame(() => {
      frame.srcdoc = frameDocument(html, this.dom);
    });
  }
  update(node: ProseMirrorNode) {
    if (node.type !== this.node.type) return false;
    if (node.attrs !== this.node.attrs) {
      this.node = node;
      this.render();
    }
    return true;
  }
  stopEvent() {
    return false;
  }
  destroy() {
    this.observer?.disconnect();
  }
  ignoreMutation() {
    return true;
  }
}

export const EmailHtml = Node.create({
  name: 'emailHtml',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return attrs(htmlDefaults as unknown as Record<string, unknown>);
  },
  ...serializedNode('emailHtml', true),
  addNodeView() {
    return ({ node }) => new HtmlView(node);
  },
});

const socialLinksDefaults: SocialLinksAttrs = {
  ...ZERO_BOX,
  paddingTop: 8,
  paddingBottom: 8,
  links: {},
  align: 'center',
  iconSize: 32,
  gap: 8,
};

export const EmailSocialLinks = Node.create({
  name: 'emailSocialLinks',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return attrs(socialLinksDefaults as unknown as Record<string, unknown>);
  },
  ...serializedNode('emailSocialLinks', true),
  addNodeView() {
    return ({ node }) =>
      new ShellView(node, (current) => {
        const socialAttrs = current.attrs as SocialLinksAttrs;
        return {
          key: keyOf('social', socialAttrs),
          render: () => <SocialLinksBlock attrs={socialAttrs} />,
        };
      });
  },
});

const tableDefaults: TableAttrs = {
  ...ZERO_BOX,
  paddingTop: 8,
  paddingBottom: 8,
  headerRow: true,
  headerColumn: false,
  striped: false,
  borders: 'all',
  borderColor: '#e4e4e7',
  headerBackground: '#f4f4f5',
  stripeBackground: '#fafafa',
  cellPaddingX: 12,
  cellPaddingY: 2,
};

const tableCellDefaults: TableCellAttrs = { align: null };

function tableShell(current: ProseMirrorNode) {
  const tableAttrs = current.attrs as TableAttrs;
  return {
    key: keyOf('table', tableAttrs),
    render: () => (
      <TableBlock attrs={tableAttrs}>
        <Slot />
      </TableBlock>
    ),
  };
}

class TableView extends ShellView {
  private scheduled = false;
  private tableNode: ProseMirrorNode;
  constructor(node: ProseMirrorNode) {
    super(node, tableShell);
    this.tableNode = node;
    this.dom.querySelector('table table')?.setAttribute('data-email', 'table');
    this.restyle();
  }
  override update(node: ProseMirrorNode) {
    const updated = super.update(node);
    if (updated) {
      this.tableNode = node;
      this.restyle();
    }
    return updated;
  }
  private restyle() {
    if (this.scheduled) return;
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      const body = this.contentDOM;
      if (!body) return;
      const table = this.tableNode.attrs as TableAttrs;
      const rows = Array.from(body.children);
      this.tableNode.forEach((row, _offset, rowIndex) => {
        const cells = rows[rowIndex]?.children;
        row.forEach((cell, _cellOffset, cellIndex) => {
          const element = cells?.[cellIndex] as HTMLElement | undefined;
          if (!element) return;
          const css = styleToCss(
            tableCellStyle(
              table,
              cell.attrs as TableCellAttrs,
              rowIndex,
              cellIndex,
              this.tableNode.childCount,
            ),
          );
          if (element.getAttribute('style') !== css) {
            element.setAttribute('style', css);
          }
        });
      });
    });
  }
}

export const EmailTable = Node.create({
  name: 'emailTable',
  group: 'block',
  content: 'emailTableRow+',
  isolating: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return attrs(tableDefaults as unknown as Record<string, unknown>);
  },
  ...serializedNode('emailTable'),
  addNodeView() {
    return ({ node }) => new TableView(node);
  },
});

export const EmailTableRow = Node.create({
  name: 'emailTableRow',
  content: 'emailTableCell+',
  parseHTML() {
    return [{ tag: 'tr[data-email-node="emailTableRow"]' }];
  },
  renderHTML() {
    return ['tr', { 'data-email-node': 'emailTableRow' }, 0];
  },
});

class TableCellView implements NodeView {
  dom: HTMLElement;
  contentDOM: HTMLElement;
  constructor(private node: ProseMirrorNode) {
    this.dom = document.createElement('td');
    this.contentDOM = this.dom;
  }
  update(node: ProseMirrorNode) {
    if (node.type !== this.node.type) return false;
    this.node = node;
    return true;
  }
  ignoreMutation(mutation: ViewMutationRecord) {
    return mutation.type === 'attributes';
  }
}

export const EmailTableCell = Node.create({
  name: 'emailTableCell',
  content: '(paragraph | emailImage)+',
  isolating: true,
  addAttributes() {
    return attrs(tableCellDefaults as unknown as Record<string, unknown>);
  },
  parseHTML() {
    return [
      {
        tag: 'td[data-email-node="emailTableCell"]',
        getAttrs: (element: HTMLElement) => ({
          align: element.getAttribute('data-align'),
        }),
      },
    ];
  },
  renderHTML({ node }) {
    return [
      'td',
      {
        'data-email-node': 'emailTableCell',
        ...(node.attrs.align ? { 'data-align': node.attrs.align } : {}),
      },
      0,
    ];
  },
  addNodeView() {
    return ({ node }) => new TableCellView(node);
  },
});

export const extraDefaults = {
  html: htmlDefaults,
  socialLinks: socialLinksDefaults,
  table: tableDefaults,
  tableCell: tableCellDefaults,
};
