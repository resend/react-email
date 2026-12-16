import { InputRule } from '@tiptap/core';
import type { HorizontalRuleOptions } from '@tiptap/extension-horizontal-rule';
import HorizontalRule from '@tiptap/extension-horizontal-rule';
import { NodeSelection, Plugin } from '@tiptap/pm/state';
import { ReplaceStep } from '@tiptap/pm/transform';
import { NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import { Hr } from 'react-email';
import { EmailNode } from '../core';
import { inlineCssToJs } from '../utils/styles';

export type DividerOptions = HorizontalRuleOptions;

export const Divider: EmailNode<HorizontalRuleOptions, any> = EmailNode.from(
  HorizontalRule.extend({
    addAttributes() {
      return {
        class: {
          default: 'divider',
        },
      };
    },
    // patch to fix horizontal rule bug: https://github.com/ueberdosis/tiptap/pull/3859#issuecomment-1536799740
    addInputRules() {
      return [
        new InputRule({
          find: /^(?:---|—-|___\s|\*\*\*\s)$/,
          handler: ({ state, range }) => {
            const attributes = {};

            const { tr } = state;
            const start = range.from;
            const end = range.to;

            tr.insert(start - 1, this.type.create(attributes)).delete(
              tr.mapping.map(start),
              tr.mapping.map(end),
            );
          },
        }),
      ];
    },
    addProseMirrorPlugins() {
      return [
        new Plugin({
          filterTransaction: (tr, state) => {
            const { selection } = state;
            const isDividerNodeSelection =
              selection instanceof NodeSelection &&
              selection.node.type === this.type;

            if (!isDividerNodeSelection || !tr.docChanged) return true;

            const isTypingOverDivider = tr.steps.some((step) => {
              if (!(step instanceof ReplaceStep)) return false;
              const { content } = step.slice;
              // setNodeMarkup on a leaf node is a ReplaceStep with the restyled node as its only content
              const isMarkupChange =
                content.childCount === 1 &&
                content.firstChild?.type === this.type;
              return content.size > 0 && !isMarkupChange;
            });

            return !isTypingOverDivider;
          },
        }),
      ];
    },
    addNodeView() {
      return ReactNodeViewRenderer((props) => {
        const node = props.node;
        const { class: className, ...rest } = node.attrs;

        const attrs = {
          ...rest,
          className: 'node-hr',
          style: inlineCssToJs(node.attrs.style),
        };

        const hasTheming = props.editor.extensionManager.extensions.some(
          (extension) => extension.name === 'theming',
        );

        return (
          <NodeViewWrapper>
            {hasTheming ? <hr {...attrs} /> : <Hr {...attrs} />}
          </NodeViewWrapper>
        );
      });
    },
  }),
  ({ node, style }) => {
    return (
      <Hr
        className={node.attrs?.class || undefined}
        style={{ ...style, ...inlineCssToJs(node.attrs?.style) }}
      />
    );
  },
);
