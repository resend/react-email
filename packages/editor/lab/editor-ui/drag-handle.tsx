import type { Editor } from '@tiptap/core';
import DragHandle from '@tiptap/extension-drag-handle-react';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const EXCLUDED = new Set([
  'emailBody',
  'emailColumn',
  'emailTableRow',
  'emailTableCell',
  'bulletList',
  'orderedList',
]);

const NESTED = {
  defaultRules: false,
  edgeDetection: {
    edges: ['left', 'top'] as ('left' | 'top')[],
    threshold: -16,
    strength: 200,
  },
  rules: [
    {
      id: 'excludeStructural',
      evaluate: ({ node }: { node: ProseMirrorNode | null }) =>
        !node || EXCLUDED.has(node.type.name) ? 1000 : 0,
    },
    {
      id: 'excludeListItemChildren',
      evaluate: ({ parent }: { parent: ProseMirrorNode | null }) =>
        parent?.type.name === 'listItem' ? 1000 : 0,
    },
    {
      id: 'excludeQuoteAndCellChildren',
      evaluate: ({
        $pos,
        depth,
      }: {
        $pos: { node: (depth: number) => ProseMirrorNode };
        depth: number;
      }) => {
        for (let d = depth - 1; d > 0; d--) {
          const name = $pos.node(d).type.name;
          if (name === 'blockquote' || name === 'emailTableCell') return 1000;
        }
        return 0;
      },
    },
  ],
};

const TURN_INTO = [
  ['Text', (editor: Editor) => editor.chain().focus().setParagraph()],
  [
    'Title',
    (editor: Editor) => editor.chain().focus().setHeading({ level: 1 }),
  ],
  [
    'Subtitle',
    (editor: Editor) => editor.chain().focus().setHeading({ level: 2 }),
  ],
  [
    'Heading',
    (editor: Editor) => editor.chain().focus().setHeading({ level: 3 }),
  ],
  [
    'Bullet list',
    (editor: Editor) => editor.chain().focus().toggleBulletList(),
  ],
  [
    'Numbered list',
    (editor: Editor) => editor.chain().focus().toggleOrderedList(),
  ],
  ['Quote', (editor: Editor) => editor.chain().focus().toggleBlockquote()],
] as const;
const TURNABLE = new Set([
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'blockquote',
  'listItem',
]);

interface MenuState {
  pos: number;
  rect: DOMRect;
}

function BlockMenu({
  editor,
  state,
  onClose,
}: {
  editor: Editor;
  state: MenuState;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) onClose();
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [onClose]);
  const node = editor.state.doc.nodeAt(state.pos);
  if (!node) return null;
  const $pos = editor.state.doc.resolve(state.pos);
  const run = (action: () => void) => () => {
    action();
    onClose();
  };
  const textPos = () => {
    let inside = state.pos + 1;
    node.descendants((child, offset) => {
      if (inside === state.pos + 1 && child.isTextblock) {
        inside = state.pos + 1 + offset + 1;
      }
    });
    return inside;
  };
  return createPortal(
    <div
      ref={ref}
      className="lab-block-menu"
      role="menu"
      style={{ top: state.rect.top, left: state.rect.left - 212 }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
    >
      {TURNABLE.has(node.type.name) ? (
        <>
          <div className="lab-block-menu-label">Turn into</div>
          {TURN_INTO.map(([label, chain]) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              onClick={run(() => {
                editor.commands.setTextSelection(textPos());
                chain(editor).run();
              })}
            >
              {label}
            </button>
          ))}
          <hr />
        </>
      ) : null}
      <button
        type="button"
        role="menuitem"
        disabled={$pos.index() === 0}
        onClick={run(() =>
          editor.chain().focus().moveEmailBlock('up', state.pos).run(),
        )}
      >
        Move up <kbd>⌥↑</kbd>
      </button>
      <button
        type="button"
        role="menuitem"
        disabled={$pos.index() >= $pos.parent.childCount - 1}
        onClick={run(() =>
          editor.chain().focus().moveEmailBlock('down', state.pos).run(),
        )}
      >
        Move down <kbd>⌥↓</kbd>
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={run(() =>
          editor.chain().focus().duplicateEmailBlock(state.pos).run(),
        )}
      >
        Duplicate <kbd>⌘D</kbd>
      </button>
      <button
        type="button"
        role="menuitem"
        className="danger"
        disabled={$pos.parent.childCount <= 1}
        onClick={run(() =>
          editor
            .chain()
            .focus()
            .deleteRange({ from: state.pos, to: state.pos + node.nodeSize })
            .run(),
        )}
      >
        Delete
      </button>
    </div>,
    document.body,
  );
}

export function LabDragHandle({ editor }: { editor: Editor }) {
  const posRef = useRef(-1);
  const [menu, setMenu] = useState<MenuState | null>(null);
  return (
    <>
      <DragHandle
        editor={editor}
        nested={NESTED}
        computePositionConfig={{
          placement: 'left-start',
          strategy: 'absolute',
        }}
        onNodeChange={({ node, pos }) => {
          posRef.current = node && !EXCLUDED.has(node.type.name) ? pos : -1;
        }}
        className="lab-drag-handle"
      >
        <button
          type="button"
          aria-label="Block options"
          aria-haspopup="menu"
          onClick={(event) => {
            const pos = posRef.current;
            if (pos < 0) return;
            editor.chain().setNodeSelection(pos).run();
            setMenu({ pos, rect: event.currentTarget.getBoundingClientRect() });
          }}
        >
          ⋮⋮
        </button>
      </DragHandle>
      {menu ? (
        <BlockMenu editor={editor} state={menu} onClose={() => setMenu(null)} />
      ) : null}
    </>
  );
}
