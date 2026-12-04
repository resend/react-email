import { type CommandProps, Extension, type JSONContent } from '@tiptap/core';
import Superscript from '@tiptap/extension-superscript';
import { Color, TextStyle } from '@tiptap/extension-text-style';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import {
  type EditorState,
  NodeSelection,
  TextSelection,
  type Transaction,
} from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import {
  EmailHighlight,
  EmailHtml,
  EmailSocialLinks,
  EmailTable,
  EmailTableCell,
  EmailTableRow,
  EmailVariable,
} from './extras';
import {
  EmailBody,
  EmailButton,
  EmailColumn,
  EmailDivider,
  EmailDocument,
  EmailImage,
  EmailRow,
  EmailSection,
} from './nodes';
import {
  EmailHeading,
  EmailListAttributes,
  EmailParagraph,
} from './text-nodes';

import type { Align } from './types';

const BLOCK_PARENTS = new Set([
  'emailBody',
  'emailSection',
  'emailColumn',
  'bulletList',
  'orderedList',
  'blockquote',
]);
const ALIGNABLE = new Set([
  'paragraph',
  'heading',
  'emailImage',
  'emailButton',
  'emailSocialLinks',
]);

export function findMovableBlock(state: EditorState, pos?: number) {
  if (pos !== undefined) {
    const node = state.doc.nodeAt(pos);
    return node ? { pos, node } : null;
  }
  const { selection } = state;
  if (
    selection instanceof NodeSelection &&
    BLOCK_PARENTS.has(selection.$from.parent.type.name)
  ) {
    return { pos: selection.from, node: selection.node };
  }
  const { $from } = selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if (BLOCK_PARENTS.has($from.node(depth - 1).type.name)) {
      return { pos: $from.before(depth), node: $from.node(depth) };
    }
  }
  return null;
}

export interface EmailModelKitOptions {
  undoRedo: boolean;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    emailModel: {
      setEmailNodeAttrs: (
        pos: number,
        attrs: Record<string, unknown>,
      ) => ReturnType;
      insertEmailSection: () => ReturnType;
      insertEmailRow: (columns: number) => ReturnType;
      insertEmailImage: (attrs: Record<string, unknown>) => ReturnType;
      insertEmailButton: (text?: string) => ReturnType;
      insertEmailDivider: () => ReturnType;
      insertEmailBlock: (content: JSONContent) => ReturnType;
      duplicateEmailBlock: (pos?: number) => ReturnType;
      moveEmailBlock: (direction: 'up' | 'down', pos?: number) => ReturnType;
      setEmailAlign: (align: Align) => ReturnType;
    };
  }
}

function findAncestor({ state }: CommandProps, name: string) {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name === name) {
      return { depth, pos: $from.before(depth), node: $from.node(depth) };
    }
  }
  return null;
}

function emptyParagraph(props: CommandProps) {
  return props.state.schema.nodes.paragraph!.create();
}

function row(props: CommandProps, count: number, width?: number) {
  const { schema } = props.state;
  const columnWidth = width ? Math.floor(width / count) : null;
  const columns: ProseMirrorNode[] = [];
  for (let index = 0; index < count; index++) {
    columns.push(
      schema.nodes.emailColumn!.create(
        { width: columnWidth },
        emptyParagraph(props),
      ),
    );
  }
  return schema.nodes.emailRow!.create(null, columns);
}

function insertBlockAfterSelection(
  props: CommandProps,
  node: ProseMirrorNode,
  { sectionLevel = false } = {},
) {
  const { state, tr, dispatch } = props;
  const { $from } = state.selection;
  let insertAt: number | null = null;
  for (let depth = $from.depth; depth > 0; depth--) {
    const parent = $from.node(depth - 1);
    const allowedHere = sectionLevel
      ? parent.type.name === 'emailSection'
      : parent.type.contentMatch.matchType(node.type) !== null &&
        parent.type.name !== 'emailBody';
    if (allowedHere) {
      insertAt = $from.after(depth);
      break;
    }
  }
  if (insertAt === null) return false;
  if (dispatch) {
    tr.insert(insertAt, node);
    dispatch(tr.scrollIntoView());
  }
  return true;
}

function restoreSelection(
  tr: Transaction,
  target: number,
  offset: number,
  state: EditorState,
) {
  if (state.selection instanceof NodeSelection) {
    tr.setSelection(NodeSelection.create(tr.doc, target));
    return;
  }
  const pos = Math.min(target + offset, tr.doc.content.size);
  tr.setSelection(TextSelection.near(tr.doc.resolve(pos)));
}

export const EmailModelKit = Extension.create<EmailModelKitOptions>({
  name: 'emailModelKit',

  addOptions() {
    return { undoRedo: true };
  },

  addExtensions() {
    return [
      StarterKit.configure({
        document: false,
        paragraph: false,
        heading: false,
        horizontalRule: false,
        trailingNode: false,
        undoRedo: this.options.undoRedo ? {} : false,
        link: { openOnClick: false, HTMLAttributes: { class: null } },
        dropcursor: { color: '#7c3aed', width: 3 },
      }),
      EmailDocument,
      EmailBody,
      EmailSection,
      EmailRow,
      EmailColumn,
      EmailImage,
      EmailButton,
      EmailDivider,
      EmailHtml,
      EmailSocialLinks,
      EmailTable,
      EmailTableRow,
      EmailTableCell,
      EmailVariable,
      EmailHighlight,
      EmailParagraph,
      EmailHeading,
      EmailListAttributes,
      TextStyle,
      Color,
      Superscript,
    ];
  },

  addCommands() {
    return {
      setEmailNodeAttrs:
        (pos, attrs) =>
        ({ tr, dispatch }) => {
          const node = tr.doc.nodeAt(pos);
          if (!node) return false;
          if (dispatch) {
            tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs });
          }
          return true;
        },
      insertEmailSection: () => (props) => {
        const { state, tr, dispatch } = props;
        const section = findAncestor(props, 'emailSection');
        const node = state.schema.nodes.emailSection!.create(
          null,
          emptyParagraph(props),
        );
        const at = section
          ? section.pos + section.node.nodeSize
          : tr.doc.content.size - 1;
        if (dispatch) dispatch(tr.insert(at, node).scrollIntoView());
        return true;
      },
      insertEmailRow: (columns) => (props) => {
        const body = props.state.doc.firstChild;
        const width = body
          ? Number(body.attrs.width) -
            Number(body.attrs.paddingLeft) -
            Number(body.attrs.paddingRight)
          : undefined;
        return insertBlockAfterSelection(props, row(props, columns, width), {
          sectionLevel: true,
        });
      },
      insertEmailImage: (attrs) => (props) =>
        insertBlockAfterSelection(
          props,
          props.state.schema.nodes.emailImage!.create(attrs),
        ),
      insertEmailButton:
        (text = 'Button') =>
        (props) =>
          insertBlockAfterSelection(
            props,
            props.state.schema.nodes.emailButton!.create(
              null,
              props.state.schema.text(text),
            ),
          ),
      insertEmailDivider: () => (props) =>
        insertBlockAfterSelection(
          props,
          props.state.schema.nodes.emailDivider!.create(),
        ),
      insertEmailBlock: (content) => (props) => {
        const node = props.state.schema.nodeFromJSON(content);
        if (node.type.name === 'emailSection') {
          return props.commands.command(({ tr, state, dispatch }) => {
            const section = findAncestor(
              { ...props, state, tr },
              'emailSection',
            );
            const at = section
              ? section.pos + section.node.nodeSize
              : tr.doc.content.size - 1;
            if (dispatch) dispatch(tr.insert(at, node).scrollIntoView());
            return true;
          });
        }
        const { $from } = props.state.selection;
        const parent = $from.parent;
        if (
          parent.isTextblock &&
          parent.content.size === 0 &&
          $from.depth > 1 &&
          $from.node($from.depth - 1).type.contentMatch.matchType(node.type) &&
          $from.node($from.depth - 1).type.name !== 'listItem'
        ) {
          const from = $from.before();
          if (props.dispatch) {
            props.tr.replaceWith(from, from + parent.nodeSize, node);
            props.dispatch(props.tr.scrollIntoView());
          }
          return true;
        }
        return insertBlockAfterSelection(props, node, {
          sectionLevel: node.type.name === 'emailRow',
        });
      },
      duplicateEmailBlock:
        (pos) =>
        ({ state, tr, dispatch }) => {
          const block = findMovableBlock(state, pos);
          if (!block || block.node.type.name === 'emailBody') return false;
          if (dispatch) {
            tr.insert(
              block.pos + block.node.nodeSize,
              block.node.copy(block.node.content),
            );
            dispatch(tr.scrollIntoView());
          }
          return true;
        },
      moveEmailBlock:
        (direction, pos) =>
        ({ state, tr, dispatch }) => {
          const block = findMovableBlock(state, pos);
          if (!block) return false;
          const $pos = state.doc.resolve(block.pos);
          const index = $pos.index();
          const parent = $pos.parent;
          const sibling = direction === 'up' ? index - 1 : index + 1;
          if (sibling < 0 || sibling >= parent.childCount) return false;
          if (dispatch) {
            const end = block.pos + block.node.nodeSize;
            const offsetInBlock = state.selection.from - block.pos;
            if (direction === 'up') {
              const before = parent.child(sibling);
              const target = block.pos - before.nodeSize;
              tr.delete(block.pos, end).insert(target, block.node);
              restoreSelection(tr, target, offsetInBlock, state);
            } else {
              const after = parent.child(sibling);
              tr.delete(block.pos, end);
              const target = block.pos + after.nodeSize;
              tr.insert(target, block.node);
              restoreSelection(tr, target, offsetInBlock, state);
            }
            dispatch(tr.scrollIntoView());
          }
          return true;
        },
      setEmailAlign:
        (align) =>
        ({ state, tr, dispatch }) => {
          const { from, to } = state.selection;
          let changed = false;
          state.doc.nodesBetween(from, to, (node, pos) => {
            if (ALIGNABLE.has(node.type.name)) {
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, align });
              changed = true;
              return false;
            }
            return true;
          });
          if (changed && dispatch) dispatch(tr);
          return changed;
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      'Mod-d': () => this.editor.commands.duplicateEmailBlock(),
      'Alt-ArrowUp': () => this.editor.commands.moveEmailBlock('up'),
      'Alt-ArrowDown': () => this.editor.commands.moveEmailBlock('down'),
      'Mod-Shift-l': () => this.editor.commands.setEmailAlign('left'),
      'Mod-Shift-e': () => this.editor.commands.setEmailAlign('center'),
      'Mod-Shift-r': () => this.editor.commands.setEmailAlign('right'),
    };
  },
});
