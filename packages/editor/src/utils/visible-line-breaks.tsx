import type { JSONContent } from '@tiptap/core';
import type { ReactNode } from 'react';

export function endsWithHardBreak(node: JSONContent): boolean {
  return node.content?.at(-1)?.type === 'hardBreak';
}

function isCollapsibleWhitespace(node: JSONContent): boolean {
  return Boolean(
    node.content?.every(
      (child) => child.type === 'text' && /^[ \t\n\r]*$/.test(child.text ?? ''),
    ),
  );
}

export function withVisibleLineBreaks(
  node: JSONContent,
  children: ReactNode,
): ReactNode {
  if (!node.content || node.content.length === 0) {
    return <br />;
  }
  if (endsWithHardBreak(node) || isCollapsibleWhitespace(node)) {
    return (
      <>
        {children}
        <br />
      </>
    );
  }
  return children;
}
