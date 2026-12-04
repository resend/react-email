import { type Attribute, Node } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { NodeView, ViewMutationRecord } from '@tiptap/pm/view';
import type * as React from 'react';
import {
  ButtonBlock,
  CanvasMarkers,
  ColumnShell,
  ContentContainer,
  DividerBlock,
  ImageBlock,
  RowShell,
  SectionShell,
} from './components';
import { extraCanvasCss } from './extra-components';
import { patchShell, renderShell, type Shell, SLOT_ATTRIBUTE } from './shell';
import {
  bodyStyle,
  canvasThemeCss,
  fontFaceCss,
  splitCustomCss,
  styleToCss,
} from './styles';
import { DEFAULT_THEME, resolveTheme, ZERO_BOX } from './theme';
import type {
  ButtonAttrs,
  ColumnAttrs,
  DividerAttrs,
  EmailTheme,
  ImageAttrs,
  RowAttrs,
  SectionAttrs,
} from './types';

export const Slot = () => <template {...{ [SLOT_ATTRIBUTE]: '' }} />;

export function attrs(
  defaults: Record<string, unknown>,
): Record<string, Attribute> {
  const result: Record<string, Attribute> = {};
  for (const [key, value] of Object.entries(defaults)) {
    result[key] = { default: value, rendered: false };
  }
  return result;
}

export function serializedNode(name: string, leaf = false) {
  return {
    parseHTML() {
      return [
        {
          tag: `div[data-email-node="${name}"]`,
          getAttrs: (element: HTMLElement) => {
            try {
              return JSON.parse(element.getAttribute('data-attrs') ?? '{}');
            } catch {
              return {};
            }
          },
        },
      ];
    },
    renderHTML({ node }: { node: ProseMirrorNode }) {
      const attrs = {
        'data-email-node': name,
        'data-attrs': JSON.stringify(node.attrs),
      };
      return leaf ? (['div', attrs] as const) : (['div', attrs, 0] as const);
    },
  };
}

type ShellFor = (node: ProseMirrorNode) => {
  key: string;
  render: () => React.ReactElement;
};

export class ShellView implements NodeView {
  dom: HTMLElement;
  contentDOM: HTMLElement | null;
  private shell: Shell;
  private key: string;

  constructor(
    private node: ProseMirrorNode,
    private shellFor: ShellFor,
    private onUpdate?: (node: ProseMirrorNode, dom: HTMLElement) => void,
  ) {
    const { key, render } = shellFor(node);
    this.key = key;
    this.shell = renderShell(key, withMarkers(render));
    this.dom = this.shell.dom;
    this.contentDOM = this.shell.contentDOM;
    onUpdate?.(node, this.dom);
  }

  update(node: ProseMirrorNode) {
    if (node.type !== this.node.type) return false;
    const previous = this.node;
    this.node = node;
    if (node.attrs === previous.attrs && sameChildAttrs(node, previous)) {
      return true;
    }
    const { key, render } = this.shellFor(node);
    if (key !== this.key) {
      if (!this.contentDOM) return false;
      const next = renderShell(key, withMarkers(render));
      if (!patchShell(this.shell, next)) return false;
      this.key = key;
    }
    this.onUpdate?.(node, this.dom);
    return true;
  }

  ignoreMutation(mutation: ViewMutationRecord) {
    if (mutation.type === 'selection') return false;
    if (!this.contentDOM) return true;
    return !this.contentDOM.contains(mutation.target);
  }
}

function sameChildAttrs(a: ProseMirrorNode, b: ProseMirrorNode) {
  if (a.type.name !== 'emailRow') return true;
  if (a.childCount !== b.childCount) return false;
  for (let index = 0; index < a.childCount; index++) {
    if (a.child(index).attrs !== b.child(index).attrs) return false;
  }
  return true;
}

function withMarkers(render: () => React.ReactElement) {
  return () => (
    <CanvasMarkers.Provider value={true}>{render()}</CanvasMarkers.Provider>
  );
}

export const keyOf = (name: string, value: unknown) =>
  `${name}:${JSON.stringify(value)}`;

let bodyCounter = 0;

function applyCanvasTheme(id: string, theme: EmailTheme) {
  const elementId = `email-theme-${id}`;
  let style = document.getElementById(elementId) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = elementId;
    document.head.appendChild(style);
  }
  const scope = `[data-email-body="${id}"]`;
  const custom = splitCustomCss(theme.customCss);
  const css = [
    fontFaceCss(theme),
    custom.global,
    canvasThemeCss(theme, scope),
    extraCanvasCss(scope),
    custom.scoped ? `@scope (${scope}) {\n${custom.scoped}\n}` : '',
  ].join('\n');
  if (style.textContent !== css) style.textContent = css;
}

export const themeAttributeDefaults: Record<string, unknown> = {
  ...DEFAULT_THEME,
};

export const EmailDocument = Node.create({
  name: 'doc',
  topNode: true,
  content: 'emailBody',
});

export const EmailBody = Node.create({
  name: 'emailBody',
  content: 'emailSection+',
  isolating: true,
  addAttributes() {
    return attrs(themeAttributeDefaults);
  },
  ...serializedNode('emailBody'),
  addNodeView() {
    return ({ node }) => {
      const id = String(++bodyCounter);
      const view = new ShellView(
        node,
        (current) => {
          const theme = resolveTheme(current.attrs as Partial<EmailTheme>);
          return {
            key: keyOf('body', [
              theme.width,
              theme.align,
              theme.contentBackgroundColor,
              theme.borderRadius,
              theme.fontFamily,
              theme.fontSize,
              theme.lineHeight,
              theme.textColor,
              theme.paddingTop,
              theme.paddingRight,
              theme.paddingBottom,
              theme.paddingLeft,
            ]),
            render: () => (
              <div data-email="body">
                <ContentContainer theme={theme}>
                  <Slot />
                </ContentContainer>
              </div>
            ),
          };
        },
        (current, dom) => {
          const theme = resolveTheme(current.attrs as Partial<EmailTheme>);
          dom.setAttribute('data-email-body', id);
          dom.setAttribute(
            'style',
            styleToCss({
              ...bodyStyle(theme),
              backgroundColor: theme.backgroundColor,
            }),
          );
          applyCanvasTheme(id, theme);
        },
      );
      const destroy = () =>
        document.getElementById(`email-theme-${id}`)?.remove();
      return Object.assign(view, { destroy });
    };
  },
});

const sectionDefaults: SectionAttrs = {
  ...ZERO_BOX,
  backgroundColor: null,
  color: null,
  borderRadius: 0,
  align: null,
};

export const EmailSection = Node.create({
  name: 'emailSection',
  content: '(block | emailRow)+',
  isolating: true,
  defining: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return attrs(sectionDefaults as unknown as Record<string, unknown>);
  },
  ...serializedNode('emailSection'),
  addNodeView() {
    return ({ node }) =>
      new ShellView(node, (current) => {
        const sectionAttrs = current.attrs as SectionAttrs;
        return {
          key: keyOf('section', sectionAttrs),
          render: () => (
            <SectionShell attrs={sectionAttrs}>
              <Slot />
            </SectionShell>
          ),
        };
      });
  },
});

const rowDefaults: RowAttrs = { ...ZERO_BOX, align: 'left' };

function columnWidths(node: ProseMirrorNode) {
  const widths: { width: number | null }[] = [];
  node.forEach((child) => {
    widths.push({ width: (child.attrs as ColumnAttrs).width });
  });
  return widths;
}

export const EmailRow = Node.create({
  name: 'emailRow',
  content: 'emailColumn{1,4}',
  isolating: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return attrs(rowDefaults as unknown as Record<string, unknown>);
  },
  ...serializedNode('emailRow'),
  addNodeView() {
    return ({ node }) =>
      new ShellView(node, (current) => {
        const rowAttrs = current.attrs as RowAttrs;
        const columns = columnWidths(current);
        return {
          key: keyOf('row', [rowAttrs, columns]),
          render: () => (
            <RowShell attrs={rowAttrs} columns={columns}>
              <Slot />
            </RowShell>
          ),
        };
      });
  },
});

const columnDefaults: ColumnAttrs = {
  ...ZERO_BOX,
  width: null,
  verticalAlign: 'top',
  backgroundColor: null,
  color: null,
};

export const EmailColumn = Node.create({
  name: 'emailColumn',
  content: 'block+',
  isolating: true,
  selectable: true,
  addAttributes() {
    return attrs(columnDefaults as unknown as Record<string, unknown>);
  },
  ...serializedNode('emailColumn'),
  addNodeView() {
    return ({ node }) =>
      new ShellView(node, (current) => {
        const columnAttrs = current.attrs as ColumnAttrs;
        return {
          key: keyOf('column', columnAttrs),
          render: () => (
            <ColumnShell attrs={columnAttrs}>
              <Slot />
            </ColumnShell>
          ),
        };
      });
  },
});

const imageDefaults: ImageAttrs = {
  ...ZERO_BOX,
  src: '',
  alt: '',
  width: null,
  height: null,
  href: null,
  align: 'left',
  borderRadius: null,
  embed: null,
};

export const EmailImage = Node.create({
  name: 'emailImage',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return attrs(imageDefaults as unknown as Record<string, unknown>);
  },
  ...serializedNode('emailImage', true),
  parseHTML() {
    return [
      ...serializedNode('emailImage', true).parseHTML(),
      {
        tag: 'img[src]',
        getAttrs: (element: HTMLElement) => {
          const width = Number.parseInt(
            element.getAttribute('width') ?? '',
            10,
          );
          return {
            src: element.getAttribute('src') ?? '',
            alt: element.getAttribute('alt') ?? '',
            width: Number.isFinite(width) ? width : null,
          };
        },
      },
    ];
  },
  addNodeView() {
    return ({ node }) =>
      new ShellView(node, (current) => {
        const imageAttrs = current.attrs as ImageAttrs;
        return {
          key: keyOf('image', imageAttrs),
          render: () => <ImageBlock attrs={imageAttrs} />,
        };
      });
  },
});

const buttonDefaults: ButtonAttrs = {
  ...ZERO_BOX,
  href: 'https://',
  align: 'left',
  backgroundColor: null,
  color: null,
  borderRadius: null,
  buttonPaddingX: null,
  buttonPaddingY: null,
};

export const EmailButton = Node.create({
  name: 'emailButton',
  group: 'block',
  content: 'text*',
  marks: 'bold italic textStyle',
  defining: true,
  draggable: true,
  addAttributes() {
    return attrs(buttonDefaults as unknown as Record<string, unknown>);
  },
  ...serializedNode('emailButton'),
  addNodeView() {
    return ({ node }) =>
      new ShellView(node, (current) => {
        const buttonAttrs = current.attrs as ButtonAttrs;
        return {
          key: keyOf('button', buttonAttrs),
          render: () => (
            <ButtonBlock attrs={buttonAttrs}>
              <Slot />
            </ButtonBlock>
          ),
        };
      });
  },
});

const dividerDefaults: DividerAttrs = {
  ...ZERO_BOX,
  paddingTop: 16,
  paddingBottom: 16,
  color: '#e5e7eb',
  thickness: 1,
};

export const EmailDivider = Node.create({
  name: 'emailDivider',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return attrs(dividerDefaults as unknown as Record<string, unknown>);
  },
  ...serializedNode('emailDivider', true),
  addNodeView() {
    return ({ node }) =>
      new ShellView(node, (current) => {
        const dividerAttrs = current.attrs as DividerAttrs;
        return {
          key: keyOf('divider', dividerAttrs),
          render: () => <DividerBlock attrs={dividerAttrs} />,
        };
      });
  },
});

export const layoutDefaults = {
  section: sectionDefaults,
  row: rowDefaults,
  column: columnDefaults,
  image: imageDefaults,
  button: buttonDefaults,
  divider: dividerDefaults,
};
