import {
  type AnyExtension,
  type Attribute,
  type CommandProps,
  Extension,
  Mark,
  Node,
} from '@tiptap/core';
import { Dropcursor, Gapcursor, UndoRedo } from '@tiptap/extensions';
import type { Mark as ProseMirrorMark } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import {
  type Attributes,
  INLINE_TAGS,
  isSafeTag,
  safeAttributes,
} from './html';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    emailEngine: {
      toggleInline: (
        tag: string,
        attributes?: Record<string, string>,
      ) => ReturnType;
      unsetInline: (tag: string) => ReturnType;
    };
  }
}

const INERT_TAGS = new Set(['meta', 'base', 'title']);
const SPLITTABLE_TAGS = new Set(['p', 'li', 'div', 'dt', 'dd']);
const BLOCK_TAGS =
  'div table thead tbody tfoot tr td th ul ol li blockquote section article header footer main nav center pre figure';
const HIDDEN = 'display:none!important';

const tag = (fallback: string | null): Attribute => ({
  default: fallback,
  rendered: false,
  parseHTML: (element) => element.localName,
});

const attributes = (keepOnSplit = true): Attribute => ({
  default: {},
  rendered: false,
  keepOnSplit,
  parseHTML: (element) =>
    Object.fromEntries(
      Array.from(element.attributes, ({ name, value }) => [name, value]),
    ),
});

const source: Attribute = {
  default: null,
  rendered: false,
  keepOnSplit: false,
};

const canRender = (name: unknown): name is string =>
  isSafeTag(name) && !INERT_TAGS.has(name);

const hidden = (hole: boolean) =>
  hole
    ? (['span', { style: HIDDEN }, 0] as const)
    : (['span', { style: HIDDEN }] as const);

const selectors = (tags: string) =>
  tags.split(' ').map((name) => ({ tag: name }));

const Document = Node.create({
  name: 'doc',
  topNode: true,
  content: 'head? block+',
});

const Text = Node.create({ name: 'text', group: 'inline' });

const Head = Node.create({
  name: 'head',
  content: 'block*',
  isolating: true,
  selectable: false,
  addAttributes() {
    const plain = { rendered: false };
    return {
      doctype: { default: '', ...plain },
      html: { default: {}, ...plain },
      attributes: { default: {}, ...plain },
      body: { default: {}, ...plain },
    };
  },
  renderHTML: () => ['div', { style: HIDDEN, 'data-email': 'head' }, 0],
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          attributes: ({ doc }) => {
            const head = doc.firstChild;
            if (head?.type.name !== 'head') return {};
            const { dir, lang } = safeAttributes(head.attrs.html);
            const root = { dir, lang, ...safeAttributes(head.attrs.body) };
            return Object.fromEntries(
              Object.entries(root).filter(([, value]) => value != null),
            );
          },
        },
      }),
    ];
  },
});

const Paragraph = Node.create({
  name: 'paragraph',
  priority: 1000,
  group: 'block',
  content: 'inline*',
  addAttributes: () => ({ tag: tag('p'), attributes: attributes(), source }),
  parseHTML: () => [{ tag: 'p' }],
  renderHTML({ node }) {
    const name = node.attrs.tag;
    if (name == null) {
      return ['span', { style: 'display:contents', 'data-email': 'run' }, 0];
    }
    return canRender(name)
      ? [name, safeAttributes(node.attrs.attributes), 0]
      : hidden(true);
  },
  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const { parent } = editor.state.selection.$from;
        return (
          parent.type === this.type &&
          !SPLITTABLE_TAGS.has(parent.attrs.tag) &&
          editor.commands.insertContent({ type: 'hardBreak' })
        );
      },
    };
  },
});

const Heading = Node.create({
  name: 'heading',
  group: 'block',
  content: 'inline*',
  defining: true,
  addAttributes: () => ({
    level: {
      default: 1,
      rendered: false,
      parseHTML: (element) => Number(element.localName[1]),
    },
    attributes: attributes(false),
    source,
  }),
  parseHTML: () => selectors('h1 h2 h3 h4 h5 h6'),
  renderHTML: ({ node }) => [
    `h${Math.min(6, Math.max(1, Number(node.attrs.level) || 1))}`,
    safeAttributes(node.attrs.attributes),
    0,
  ],
});

const Element = Node.create({
  name: 'element',
  group: 'block',
  content: 'block*',
  isolating: true,
  defining: true,
  addAttributes: () => ({ tag: tag('div'), attributes: attributes() }),
  parseHTML: () => selectors(BLOCK_TAGS),
  renderHTML: ({ node }) =>
    canRender(node.attrs.tag)
      ? [node.attrs.tag, safeAttributes(node.attrs.attributes), 0]
      : hidden(true),
});

const leaf = (name: string, inline: boolean, fallback: string) =>
  Node.create({
    name,
    group: inline ? 'inline' : 'block',
    inline,
    atom: true,
    addAttributes: () => ({ tag: tag(fallback), attributes: attributes() }),
    parseHTML: () => [{ tag: fallback }],
    renderHTML: ({ node }) =>
      canRender(node.attrs.tag)
        ? [node.attrs.tag, safeAttributes(node.attrs.attributes)]
        : hidden(false),
  });

const VoidElement = leaf('voidElement', false, 'hr');
const InlineElement = leaf('inlineElement', true, 'img');

const InlineContainer = Node.create({
  name: 'inlineContainer',
  group: 'inline',
  inline: true,
  content: 'inline*',
  addAttributes: () => ({ tag: tag('span'), attributes: attributes() }),
  parseHTML: () =>
    Array.from(INLINE_TAGS, (name) => ({
      tag: name,
      priority: 60,
      getAttrs: (element: HTMLElement) =>
        element.querySelector('img, br') ? null : false,
    })),
  renderHTML: ({ node }) =>
    canRender(node.attrs.tag)
      ? [node.attrs.tag, safeAttributes(node.attrs.attributes), 0]
      : hidden(true),
});

const HardBreak = Node.create({
  name: 'hardBreak',
  group: 'inline',
  inline: true,
  selectable: false,
  linebreakReplacement: true,
  addAttributes: () => ({ attributes: attributes() }),
  parseHTML: () => [{ tag: 'br' }],
  renderHTML: ({ node }) => ['br', safeAttributes(node.attrs.attributes)],
  addKeyboardShortcuts() {
    return {
      'Shift-Enter': ({ editor }) =>
        editor.commands.insertContent({ type: this.name }),
    };
  },
});

const Comment = Node.create({
  name: 'comment',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: false,
  addAttributes: () => ({ data: { default: '', rendered: false } }),
  renderHTML: () => hidden(false),
});

const CommentBlock = Node.create({
  name: 'commentBlock',
  group: 'block',
  atom: true,
  selectable: false,
  addAttributes: () => ({
    data: { default: null, rendered: false },
    space: { default: '', rendered: false },
  }),
  renderHTML: () => hidden(false),
});

function inlineMarks(
  { state }: CommandProps,
  name: string,
): { marks: ProseMirrorMark[]; all: boolean } {
  const { from, to, empty, $from } = state.selection;
  const find = (marks: readonly ProseMirrorMark[]) =>
    marks.find(
      (mark) => mark.type.name === 'inline' && mark.attrs.tag === name,
    );
  if (empty) {
    const mark = find(state.storedMarks ?? $from.marks());
    return { marks: mark ? [mark] : [], all: Boolean(mark) };
  }
  const marks: ProseMirrorMark[] = [];
  let all = true;
  state.doc.nodesBetween(from, to, (node) => {
    if (!node.isText) return;
    const mark = find(node.marks);
    if (mark) marks.push(mark);
    else all = false;
  });
  return { marks, all: all && marks.length > 0 };
}

const Inline = Mark.create({
  name: 'inline',
  excludes: '',
  addAttributes: () => ({
    tag: tag('span'),
    attributes: attributes(),
    key: { default: 0, rendered: false },
  }),
  parseHTML: () => selectors(Array.from(INLINE_TAGS).join(' ')),
  renderHTML: ({ mark }) =>
    canRender(mark.attrs.tag)
      ? [mark.attrs.tag, safeAttributes(mark.attrs.attributes), 0]
      : ['span', 0],
  addCommands() {
    const toggleInline =
      (name: string, bag: Attributes = {}) =>
      (props: CommandProps) => {
        const { tr, dispatch, state } = props;
        const { from, to, empty } = state.selection;
        const { marks, all } = inlineMarks(props, name);
        if (!dispatch) return true;
        const mark = this.type.create({ tag: name, attributes: bag });
        if (empty) {
          if (all) tr.removeStoredMark(marks[0]);
          else tr.addStoredMark(mark);
        } else if (all) {
          for (const existing of marks) tr.removeMark(from, to, existing);
        } else {
          tr.addMark(from, to, mark);
        }
        return true;
      };
    const unsetInline = (name: string) => (props: CommandProps) => {
      const { tr, dispatch, state } = props;
      const { from, to, empty } = state.selection;
      if (!dispatch) return true;
      for (const mark of inlineMarks(props, name).marks) {
        if (empty) tr.removeStoredMark(mark);
        else tr.removeMark(from, to, mark);
      }
      return true;
    };
    const toggle = (name: string) => () => toggleInline(name);
    return {
      toggleInline,
      unsetInline,
      toggleBold: toggle('strong'),
      toggleItalic: toggle('em'),
      toggleUnderline: toggle('u'),
      toggleStrike: toggle('s'),
      toggleCode: toggle('code'),
      unsetLink: () => unsetInline('a'),
      setLink:
        ({ href, target, rel }) =>
        ({ chain }) =>
          chain()
            .unsetInline('a')
            .toggleInline(
              'a',
              Object.fromEntries(
                Object.entries({ href, target, rel }).filter(
                  (entry): entry is [string, string] => Boolean(entry[1]),
                ),
              ),
            )
            .run(),
    };
  },
  addKeyboardShortcuts() {
    return {
      'Mod-b': ({ editor }) => editor.commands.toggleInline('strong'),
      'Mod-i': ({ editor }) => editor.commands.toggleInline('em'),
      'Mod-u': ({ editor }) => editor.commands.toggleInline('u'),
    };
  },
});

// ProseMirror needs white-space: pre-wrap where typing happens, but pre-wrap
// lays out the spaces an email client drops at line wraps. Only the block
// holding the cursor of a focused editor gets it, everything else renders
// exactly like the email.
const EditableWhitespace = Extension.create({
  name: 'editableWhitespace',
  addProseMirrorPlugins() {
    const focused = new PluginKey<boolean>('editableWhitespace');
    return [
      new Plugin({
        key: focused,
        state: {
          init: () => false,
          apply: (tr, value) =>
            tr.getMeta('focus') ? true : tr.getMeta('blur') ? false : value,
        },
        props: {
          decorations: (state) => {
            const { $from } = state.selection;
            if (!focused.getState(state) || !$from.parent.isTextblock) {
              return null;
            }
            return DecorationSet.create(state.doc, [
              Decoration.node($from.before(), $from.after(), {
                style: 'white-space:pre-wrap',
              }),
            ]);
          },
        },
      }),
    ];
  },
});

export interface EmailEngineOptions {
  /** Turn off when a collaboration extension (Liveblocks, Yjs) owns history. */
  undoRedo: boolean;
}

export const EmailEngine = Extension.create<EmailEngineOptions>({
  name: 'emailEngine',
  addOptions: () => ({ undoRedo: true }),
  addExtensions() {
    const extensions: AnyExtension[] = [
      Document,
      Text,
      Head,
      Paragraph,
      Heading,
      Element,
      VoidElement,
      InlineElement,
      InlineContainer,
      HardBreak,
      Comment,
      CommentBlock,
      Inline,
      EditableWhitespace,
      Gapcursor,
      Dropcursor,
    ];
    if (this.options.undoRedo) extensions.push(UndoRedo);
    return extensions;
  },
});
