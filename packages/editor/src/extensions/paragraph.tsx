import type { ParagraphOptions } from '@tiptap/extension-paragraph';
import ParagraphBase from '@tiptap/extension-paragraph';
import { EmailNode } from '../core/serializer/email-node';
import { getTextAlignment } from '../utils/get-text-alignment';
import { withOutlookBlockSpacing } from '../utils/outlook-block-spacing';
import { inlineCssToJs } from '../utils/styles';
import { withVisibleLineBreaks } from '../utils/visible-line-breaks';

export const Paragraph: EmailNode<ParagraphOptions, any> = EmailNode.from(
  ParagraphBase,
  ({ children, node, style }) => (
    <p
      className={node.attrs?.class || undefined}
      style={withOutlookBlockSpacing({
        ...style,
        ...inlineCssToJs(node.attrs?.style),
        ...getTextAlignment(node.attrs?.align || node.attrs?.alignment),
      })}
    >
      {withVisibleLineBreaks(node, children)}
    </p>
  ),
);
