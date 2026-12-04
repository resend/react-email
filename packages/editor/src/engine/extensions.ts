import {
  type AnyExtension,
  type Attribute,
  type CommandProps,
  commands as coreCommands,
  Extension,
  Mark,
  Node,
} from '@tiptap/core';
import { Dropcursor, Gapcursor, UndoRedo } from '@tiptap/extensions';
import type { Mark as ProseMirrorMark, ResolvedPos } from '@tiptap/pm/model';
import {
  type EditorState,
  NodeSelection,
  Plugin,
  PluginKey,
  TextSelection,
} from '@tiptap/pm/state';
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
      /** Merges CSS declarations into the selected element, null removes one. */
      mergeStyle: (declarations: Record<string, string | null>) => ReturnType;
    };
  }
}

const INERT_TAGS = new Set(['meta', 'base', 'title']);
const SPLITTABLE_TAGS = new Set(['p', 'li', 'div', 'dt', 'dd']);
const BLOCK_TAGS =
  'div table thead tbody tfoot tr td th ul ol li blockquote section article header footer main nav center pre figure';
const HIDDEN = 'display:none!important';

const tag = (fallback: string): Attribute => ({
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
    if (!name) {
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

const blockDepth = ($position: ResolvedPos) => {
  for (let depth = $position.depth; depth > 0; depth--) {
    if ($position.node(depth).isTextblock) return depth;
  }
  return 0;
};

// Marks do not sync on non-text nodes, so a selected image is linked by
// wrapping it in an <a> node instead.
function linkNode(
  { state, tr, dispatch }: CommandProps,
  bag: Attributes | null,
) {
  const { selection } = state;
  if (!(selection instanceof NodeSelection) || !selection.node.isInline) {
    return false;
  }
  const { $from, node } = selection;
  const container = state.schema.nodes.inlineContainer;
  const parent = $from.parent;
  const linked = parent.type === container && parent.attrs.tag === 'a';
  if (!linked && !bag) return false;
  if (!dispatch) return true;
  if (linked && bag) {
    tr.setNodeMarkup($from.before(), null, {
      ...parent.attrs,
      attributes: { ...parent.attrs.attributes, ...bag },
    });
  } else if (linked) {
    tr.replaceWith($from.before(), $from.after(), parent.content);
  } else {
    tr.replaceWith(
      selection.from,
      selection.to,
      container.create({ tag: 'a', attributes: bag }, node),
    );
  }
  return true;
}

function inlineMarks(
  { state }: CommandProps,
  name: string,
  match: (mark: ProseMirrorMark) => boolean = () => true,
): { marks: ProseMirrorMark[]; all: boolean } {
  const { from, to, empty, $from } = state.selection;
  const find = (marks: readonly ProseMirrorMark[]) =>
    marks.find(
      (mark) =>
        mark.type.name === 'inline' && mark.attrs.tag === name && match(mark),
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
      unsetLink: () => (props) =>
        linkNode(props, null) || unsetInline('a')(props),
      setLink:
        ({ href, target, rel }) =>
        (props) => {
          const bag = Object.fromEntries(
            Object.entries({ href, target, rel }).filter(
              (entry): entry is [string, string] => Boolean(entry[1]),
            ),
          );
          if (linkNode(props, bag)) return true;
          const { state, tr, dispatch } = props;
          const { from, to, empty } = state.selection;
          if (empty) {
            return props.chain().unsetInline('a').toggleInline('a', bag).run();
          }
          if (!dispatch) return true;
          // The link goes outermost, re-adding it last would nest it inside
          // the other inline elements and split it at each of them.
          const link = this.type.create({ tag: 'a', attributes: bag });
          state.doc.nodesBetween(from, to, (node, position) => {
            if (!node.isText) return;
            const start = Math.max(from, position);
            const end = Math.min(to, position + node.nodeSize);
            const rest = node.marks.filter(
              (mark) => mark.type === this.type && mark.attrs.tag !== 'a',
            );
            tr.removeMark(start, end, this.type);
            for (const mark of [link, ...rest]) tr.addMark(start, end, mark);
          });
          return true;
        },
      mergeStyle:
        (declarations) =>
        ({ state, tr, dispatch }) => {
          const { selection } = state;
          const depth = blockDepth(selection.$from);
          if (!(selection instanceof NodeSelection) && !depth) return false;
          const position =
            selection instanceof NodeSelection
              ? selection.from
              : selection.$from.before(depth);
          const node = tr.doc.nodeAt(position);
          if (!node || !('attributes' in node.attrs)) return false;
          // shortcut: splits on ";" so a value holding one (a data: url) breaks, upgrade to a CSS parser if that shows up.
          const style = new Map(
            String(node.attrs.attributes.style ?? '')
              .split(';')
              .filter((declaration) => declaration.includes(':'))
              .map((declaration): [string, string] => {
                const colon = declaration.indexOf(':');
                return [
                  declaration.slice(0, colon).trim(),
                  declaration.slice(colon + 1).trim(),
                ];
              }),
          );
          for (const [property, value] of Object.entries(declarations)) {
            if (value == null) style.delete(property);
            else style.set(property, value);
          }
          const css = Array.from(style, (entry) => entry.join(':')).join(';');
          const { style: _, ...rest } = node.attrs.attributes;
          if (dispatch) {
            tr.setNodeMarkup(position, null, {
              ...node.attrs,
              attributes: css ? { ...node.attrs.attributes, style: css } : rest,
            });
          }
          return true;
        },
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

function crossesLayout($a: ResolvedPos, $b: ResolvedPos) {
  const a = blockDepth($a);
  const b = blockDepth($b);
  if (!a || !b || $a.start(a) === $b.start(b)) return false;
  const cell = /^t[dh]$/;
  return (
    $a.start(a - 1) !== $b.start(b - 1) ||
    cell.test($a.node(a).attrs.tag) ||
    cell.test($b.node(b).attrs.tag)
  );
}

// A text selection may only span blocks that share a parent. Anything wider
// would let one keystroke delete half a table row or merge two layout cells.
const StructuredSelection = Extension.create({
  name: 'structuredSelection',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        // Remote changes already passed this check where they were made.
        filterTransaction: (tr) =>
          !tr.docChanged ||
          Boolean(tr.getMeta('y-sync$')) ||
          tr.steps.every((step, index) => {
            const { from, to } = step as { from?: number; to?: number };
            if (from == null || to == null || from === to) return true;
            const doc = tr.docs[index];
            return !crossesLayout(doc.resolve(from), doc.resolve(to));
          }),
        appendTransaction: (_, __, state) => {
          const { selection } = state;
          if (!(selection instanceof TextSelection) || selection.empty) {
            return null;
          }
          const { $anchor, $head } = selection;
          if (!crossesLayout($anchor, $head)) return null;
          const anchor = blockDepth($anchor);
          const edge =
            $head.pos < $anchor.pos
              ? $anchor.start(anchor)
              : $anchor.end(anchor);
          return state.tr.setSelection(
            TextSelection.create(state.doc, $anchor.pos, edge),
          );
        },
      }),
    ];
  },
  addKeyboardShortcuts() {
    return {
      'Mod-a': ({ editor }) => {
        const { $from } = editor.state.selection;
        const depth = blockDepth($from);
        if (!depth) return false;
        const parent = $from.node(depth - 1);
        let from = -1;
        let to = -1;
        parent.forEach((child, offset) => {
          if (!child.isTextblock) return;
          const start = $from.start(depth - 1) + offset + 1;
          if (from < 0) from = start;
          to = start + child.content.size;
        });
        return editor.commands.setTextSelection({ from, to });
      },
    };
  },
});

// The menus written for the previous engine ask for marks by these names.
const LEGACY: Record<string, string[]> = {
  bold: ['strong', 'b'],
  italic: ['em', 'i'],
  underline: ['u'],
  strike: ['s', 'del', 'strike'],
  code: ['code'],
  link: ['a'],
};

const WRAPPERS = {
  bulletList: 'ul',
  orderedList: 'ol',
  blockquote: 'blockquote',
};
const UPPERCASE = 'text-transform:uppercase';
const uppercase = (mark: ProseMirrorMark) =>
  /text-transform\s*:\s*uppercase/.test(mark.attrs.attributes.style ?? '');

function listDepth($position: ResolvedPos, tag: string) {
  for (let depth = $position.depth - 1; depth > 0; depth--) {
    const { type, attrs } = $position.node(depth);
    if (type.name === 'element' && attrs.tag === tag) return depth;
  }
  return 0;
}

function legacyAttributes(state: EditorState, name: string): Attributes | null {
  const tags = LEGACY[name];
  const { $from, from, to, empty } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const { type, attrs } = $from.node(depth);
    if (type.name === 'inlineContainer' && tags.includes(attrs.tag)) {
      return attrs.attributes;
    }
  }
  const find = (marks: readonly ProseMirrorMark[]) =>
    marks.find(
      (mark) => mark.type.name === 'inline' && tags.includes(mark.attrs.tag),
    );
  if (empty) {
    return find(state.storedMarks ?? $from.marks())?.attrs.attributes ?? null;
  }
  let found: Attributes | null = null;
  let all = true;
  state.doc.nodesBetween(from, to, (node) => {
    if (!node.isText) return;
    const mark = find(node.marks);
    if (mark) found ??= mark.attrs.attributes;
    else all = false;
  });
  return all ? found : null;
}

const Compatibility = Extension.create({
  name: 'compatibility',
  onBeforeCreate() {
    const { editor } = this;
    const isActive = editor.isActive.bind(editor);
    const getAttributes = editor.getAttributes.bind(editor);
    const legacy = (name: unknown): name is string =>
      typeof name === 'string' && Object.hasOwn(LEGACY, name);
    editor.isActive = (name: unknown, attributes?: object) => {
      if (legacy(name)) return legacyAttributes(editor.state, name) !== null;
      const { $from } = editor.state.selection;
      if (typeof name === 'string' && Object.hasOwn(WRAPPERS, name)) {
        return listDepth($from, WRAPPERS[name as keyof typeof WRAPPERS]) > 0;
      }
      if (name === 'codeBlock') return $from.parent.attrs.tag === 'pre';
      if (name === 'uppercase') {
        return inlineMarks(
          { state: editor.state } as CommandProps,
          'span',
          uppercase,
        ).all;
      }
      const alignment = (name as { alignment?: string } | null)?.alignment;
      if (alignment) {
        const style = $from.parent.attrs.attributes?.style ?? '';
        return new RegExp(`(^|;)\\s*text-align\\s*:\\s*${alignment}\\b`).test(
          style,
        );
      }
      return (isActive as (name: unknown, attributes?: object) => boolean)(
        name,
        attributes,
      );
    };
    editor.getAttributes = (name) =>
      legacy(name)
        ? (legacyAttributes(editor.state, name) ?? {})
        : getAttributes(name);
  },
  addCommands() {
    const toggleList =
      (tag: string, item = 'li') =>
      ({ state, tr, dispatch }: CommandProps) => {
        const { $from } = state.selection;
        const { element, paragraph } = state.schema.nodes;
        const block = $from.parent;
        const depth = listDepth($from, tag);
        if (depth) {
          // shortcut: only a one-item list is turned back into text, upgrade to lifting the item out when lists get their own editing.
          const list = $from.node(depth);
          if (list.childCount !== 1 || block.type !== paragraph) return false;
          if (dispatch) {
            tr.replaceWith(
              $from.before(depth),
              $from.after(depth),
              paragraph.create({ tag: 'p' }, block.content),
            );
          }
          return true;
        }
        if (block.type !== paragraph || block.attrs.tag !== 'p') return false;
        if (dispatch) {
          const position = $from.before();
          tr.replaceWith(
            position,
            $from.after(),
            element.create(
              { tag },
              paragraph.create({ tag: item }, block.content),
            ),
          );
          tr.setSelection(
            TextSelection.create(tr.doc, position + 2 + $from.parentOffset),
          );
        }
        return true;
      };
    return {
      // Lifting a block out of its ancestors would pull text out of the
      // layout tables an email is made of.
      clearNodes: () => () => true,
      toggleHeading:
        ({ level }) =>
        (props) => {
          const { parent } = props.state.selection.$from;
          const plain =
            parent.type.name === 'heading' || parent.attrs.tag === 'p';
          return (
            plain &&
            coreCommands.toggleNode('heading', 'paragraph', { level })(props)
          );
        },
      toggleBlockquote: () => toggleList('blockquote', 'p'),
      toggleCodeBlock:
        () =>
        ({ state, tr, dispatch }) => {
          const { $from } = state.selection;
          const { type, attrs } = $from.parent;
          if (type.name !== 'paragraph' || !/^(p|pre)$/.test(attrs.tag)) {
            return false;
          }
          if (dispatch) {
            tr.setNodeMarkup($from.before(), null, {
              ...attrs,
              tag: attrs.tag === 'p' ? 'pre' : 'p',
            });
          }
          return true;
        },
      toggleUppercase: () => (props) => {
        const { state, tr, dispatch } = props;
        const { from, to, empty } = state.selection;
        const { marks, all } = inlineMarks(props, 'span', uppercase);
        if (empty) return false;
        if (!dispatch) return true;
        if (all) for (const mark of marks) tr.removeMark(from, to, mark);
        else {
          tr.addMark(
            from,
            to,
            state.schema.marks.inline.create({
              tag: 'span',
              attributes: { style: UPPERCASE },
            }),
          );
        }
        return true;
      },
      toggleBulletList: () => toggleList('ul'),
      toggleOrderedList: () => toggleList('ol'),
      extendMarkRange: (type, attributes) => (props) => {
        if (typeof type !== 'string' || !Object.hasOwn(LEGACY, type)) {
          return coreCommands.extendMarkRange(type, attributes)(props);
        }
        const { $from } = props.state.selection;
        const tags = LEGACY[type];
        const marked = (index: number) =>
          $from.parent
            .maybeChild(index)
            ?.marks.some(
              (mark) =>
                mark.type.name === 'inline' && tags.includes(mark.attrs.tag),
            ) ?? false;
        let first = $from.index();
        if (!marked(first) && $from.textOffset === 0) first--;
        if (!marked(first)) return false;
        let last = first;
        while (marked(first - 1)) first--;
        while (marked(last + 1)) last++;
        let from = $from.start();
        for (let index = 0; index < first; index++) {
          from += $from.parent.child(index).nodeSize;
        }
        let to = from;
        for (let index = first; index <= last; index++) {
          to += $from.parent.child(index).nodeSize;
        }
        if (props.dispatch) {
          props.tr.setSelection(TextSelection.create(props.tr.doc, from, to));
        }
        return true;
      },
    };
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
      StructuredSelection,
      Compatibility,
      Gapcursor,
      Dropcursor,
    ];
    if (this.options.undoRedo) extensions.push(UndoRedo);
    return extensions;
  },
});
