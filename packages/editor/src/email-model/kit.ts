import { type CommandProps, Extension } from '@tiptap/core';
import Superscript from '@tiptap/extension-superscript';
import { Color, TextStyle } from '@tiptap/extension-text-style';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import StarterKit from '@tiptap/starter-kit';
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
import { EmailHeading, EmailParagraph } from './text-nodes';

export interface EmailModelKitOptions {
  /** Turn off when a collaboration extension provides undo. */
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

/** Inserts a block after the block (or row) that holds the selection. */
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
      }),
      EmailDocument,
      EmailBody,
      EmailSection,
      EmailRow,
      EmailColumn,
      EmailImage,
      EmailButton,
      EmailDivider,
      EmailParagraph,
      EmailHeading,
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
    };
  },
});
