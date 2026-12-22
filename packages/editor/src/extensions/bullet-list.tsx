import {
  BulletList as BulletListBase,
  type BulletListOptions,
} from '@tiptap/extension-list';
import { EmailNode } from '../core/serializer/email-node';
import { inlineCssToJs } from '../utils/styles';

export const BulletList: EmailNode<BulletListOptions, any> = EmailNode.from(
  BulletListBase,
  ({ children, node, style }) => (
    <ul
      className={node.attrs?.class || undefined}
      style={{
        ...style,
        ...inlineCssToJs(node.attrs?.style),
      }}
    >
      {children}
    </ul>
  ),
);
