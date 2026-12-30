import { type Editor, mergeAttributes, Node } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

const GLOBAL_CONTENT_NODE_TYPE = 'globalContent' as const;

export interface GlobalContentOptions {
  key: string;
  data: Record<string, unknown>;
}

declare module '@tiptap/core' {
  interface GlobalContent<ReturnType> {
    setGlobalContent: (key: string, value: unknown) => ReturnType;
  }

  interface Commands<ReturnType> {
    globalContent: GlobalContent<ReturnType>;
  }
}

function findGlobalContentPositions(doc: ProseMirrorNode) {
  const positions: number[] = [];

  doc.descendants((node, position) => {
    if (node.type.name === GLOBAL_CONTENT_NODE_TYPE) {
      positions.push(position);
    }
  });

  return positions;
}

const globalContentNodes = new WeakMap<
  ProseMirrorNode,
  ProseMirrorNode | null
>();

function findGlobalContentNode(doc: ProseMirrorNode): ProseMirrorNode | null {
  const cached = globalContentNodes.get(doc);
  if (cached !== undefined) {
    return cached;
  }

  let found: ProseMirrorNode | null = null;
  doc.descendants((node) => {
    if (found) {
      return false;
    }
    if (node.type.name === GLOBAL_CONTENT_NODE_TYPE) {
      found = node;
    }
    return !node.inlineContent;
  });

  globalContentNodes.set(doc, found);
  return found;
}

export function getGlobalContent(key: string, editor: Editor): unknown | null {
  return findGlobalContentNode(editor.state.doc)?.attrs.data[key] ?? null;
}

export const GlobalContent = Node.create<GlobalContentOptions>({
  name: GLOBAL_CONTENT_NODE_TYPE,

  addOptions() {
    return {
      key: GLOBAL_CONTENT_NODE_TYPE,
      data: {},
    };
  },

  group: 'block',

  selectable: false,
  draggable: false,
  atom: true,

  addAttributes() {
    return {
      data: {
        default: this.options.data,
      },
    };
  },

  parseHTML() {
    // Only under the doc, so a pasted theme is dropped.
    return [{ tag: `div[data-type="${this.name}"]`, context: 'doc/' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': this.name,
        // The node needs to have a width and height, so then
        // internal TipTap extension can find the first node position
        // and calculate the correct position of the document container
        style:
          'width: 100%; height: 1px; visibility: hidden; background-color: transparent;',
      }),
    ];
  },

  addCommands() {
    return {
      setGlobalContent:
        (key: string, value: unknown) =>
        ({ tr, dispatch }) => {
          if (dispatch) {
            const [position, ...duplicates] = findGlobalContentPositions(
              tr.doc,
            );

            for (const duplicate of duplicates.reverse()) {
              tr.delete(duplicate, duplicate + 1);
            }

            if (position === undefined) {
              tr.insert(0, this.type.create());
            }

            const globalPosition = position ?? 0;
            tr.setNodeAttribute(globalPosition, 'data', {
              ...tr.doc.nodeAt(globalPosition)?.attrs.data,
              [key]: value,
            });
          }

          return true;
        },
    };
  },
});
