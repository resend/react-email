import type { ParagraphOptions } from '@tiptap/extension-paragraph';
import ParagraphBase from '@tiptap/extension-paragraph';
import { EmailNode } from '../core/serializer/email-node';
import { getTextAlignment } from '../utils/get-text-alignment';
import { withOutlookMaxWidth } from '../utils/outlook-max-width';
import { inlineCssToJs } from '../utils/styles';
import { withVisibleLineBreaks } from '../utils/visible-line-breaks';

export const Paragraph: EmailNode<ParagraphOptions, any> = EmailNode.from(
  ParagraphBase,
  ({ children, node, style }) => {
    const mergedStyle = {
      ...style,
      ...inlineCssToJs(node.attrs?.style),
      ...getTextAlignment(node.attrs?.align || node.attrs?.alignment),
    };
    return withOutlookMaxWidth(
      mergedStyle,
      <p className={node.attrs?.class || undefined} style={mergedStyle}>
        {withVisibleLineBreaks(node, children)}
      </p>,
    );
  },
);
