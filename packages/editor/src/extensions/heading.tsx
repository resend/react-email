import type { DecorationWithType } from '@tiptap/core';
import type { HeadingOptions as TipTapHeadingOptions } from '@tiptap/extension-heading';
import { Heading as TipTapHeading } from '@tiptap/extension-heading';
import { Heading as EmailHeading } from 'react-email';

export type HeadingOptions = TipTapHeadingOptions;

import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
} from '@tiptap/react';
import { EmailNode } from '../core';
import { getTextAlignment } from '../utils/get-text-alignment';
import { withOutlookBlockSpacing } from '../utils/outlook-block-spacing';
import { inlineCssToJs } from '../utils/styles';
import { withVisibleLineBreaks } from '../utils/visible-line-breaks';

const getPlaceholder = (decorations: readonly DecorationWithType[]) =>
  decorations
    .map(
      (decoration) =>
        (decoration.type as { attrs?: Record<string, string> }).attrs?.[
          'data-placeholder'
        ],
    )
    .find(Boolean);

export const Heading: EmailNode<TipTapHeadingOptions, any> = EmailNode.from(
  TipTapHeading.extend({
    addNodeView() {
      return ReactNodeViewRenderer(({ node, decorations }) => {
        const level = (node.attrs.level as number) ?? 1;
        const { class: className, ...rest } = node.attrs;

        const attrs = {
          ...rest,
          className: `node-h${level} ${className}`,
          style: inlineCssToJs(node.attrs.style),
          'data-placeholder': getPlaceholder(decorations),
        };

        return (
          <NodeViewWrapper>
            <EmailHeading as={`h${level}` as 'h1' | 'h2' | 'h3'} {...attrs}>
              <NodeViewContent />
            </EmailHeading>
          </NodeViewWrapper>
        );
      });
    },
  }),
  ({ children, node, style }) => {
    const level = node.attrs?.level ?? 1;
    return (
      <EmailHeading
        as={`h${level}` as 'h1' | 'h2' | 'h3'}
        className={node.attrs?.class || undefined}
        style={withOutlookBlockSpacing({
          ...style,
          ...inlineCssToJs(node.attrs?.style),
          ...getTextAlignment(node.attrs?.align ?? node.attrs?.alignment),
        })}
      >
        {withVisibleLineBreaks(node, children)}
      </EmailHeading>
    );
  },
);
