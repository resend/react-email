import { mergeAttributes } from '@tiptap/core';
import { Column, Button as ReactEmailButton, Row } from 'react-email';
import { EmailNode } from '../core/serializer/email-node';
import {
  getButtonCanvasStyles,
  getButtonTextLineHeight,
} from '../utils/button-canvas-styles';
import { protectButtonColors } from '../utils/dark-mode';
import { inlineCssToJs } from '../utils/styles';

export interface EditorButtonOptions {
  HTMLAttributes: Record<string, unknown>;
  [key: string]: unknown;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    button: {
      setButton: () => ReturnType;
      updateButton: (attributes: Record<string, unknown>) => ReturnType;
    };
  }
}

function getButtonCanvasStyleAttribute(style: unknown) {
  if (typeof style !== 'string' || !style) {
    return style;
  }
  const parsed = inlineCssToJs(style);
  const canvasStyles = getButtonCanvasStyles(parsed);
  if (canvasStyles === parsed) {
    return style;
  }
  return Object.entries(canvasStyles)
    .map(
      ([prop, value]) =>
        `${prop.replace(/[A-Z]/g, (match) => `-${match.toLowerCase()}`)}:${value}`,
    )
    .join(';');
}

export const Button = EmailNode.create<EditorButtonOptions>({
  name: 'button',
  group: 'block',
  content: 'inline*',
  defining: true,
  draggable: true,
  marks: 'bold',

  addAttributes() {
    return {
      class: {
        default: 'button',
      },
      href: {
        default: '#',
      },
      alignment: {
        default: 'left',
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'a[data-id="react-email-button"]',
        getAttrs: (node) => {
          if (typeof node === 'string') {
            return false;
          }
          const element = node as HTMLElement;
          const attrs: Record<string, string> = {};

          // Preserve all attributes
          Array.from(element.attributes).forEach((attr) => {
            attrs[attr.name] = attr.value;
          });

          return attrs;
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes({
        class: `align-${HTMLAttributes?.alignment}`,
      }),
      [
        'a',
        mergeAttributes({
          class: `node-button ${HTMLAttributes?.class}`,
          style: getButtonCanvasStyleAttribute(HTMLAttributes?.style),
          'data-id': 'react-email-button',
          'data-href': HTMLAttributes?.href,
        }),
        0,
      ],
    ];
  },

  addCommands() {
    return {
      updateButton:
        (attributes) =>
        ({ commands }) => {
          return commands.updateAttributes('button', attributes);
        },

      setButton:
        () =>
        ({ commands }) => {
          return commands.insertContent({
            type: 'button',
            content: [
              {
                type: 'text',
                text: 'Button',
              },
            ],
          });
        },
    };
  },

  renderToReactEmail({ children, node, style }) {
    const inlineStyles = inlineCssToJs(node.attrs?.style);
    const buttonStyle = protectButtonColors({
      ...style,
      ...inlineStyles,
    });
    const textLineHeight = getButtonTextLineHeight(
      buttonStyle.lineHeight,
      buttonStyle.fontSize,
    );
    return (
      <Row>
        <Column align={node.attrs?.align || node.attrs?.alignment}>
          <ReactEmailButton
            className={node.attrs?.class || undefined}
            href={node.attrs?.href}
            style={buttonStyle}
          >
            {textLineHeight ? (
              <span style={{ lineHeight: textLineHeight }}>{children}</span>
            ) : (
              children
            )}
          </ReactEmailButton>
        </Column>
      </Row>
    );
  },
});
