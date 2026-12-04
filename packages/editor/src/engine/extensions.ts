import {
  type AnyExtension,
  type Attribute,
  type CommandProps,
  commands as coreCommands,
  createNodeFromContent,
  Extension,
  Mark,
  Node,
} from '@tiptap/core';
import { Dropcursor, Gapcursor, UndoRedo } from '@tiptap/extensions';
import { GapCursor } from '@tiptap/pm/gapcursor';
import type {
  Mark as ProseMirrorMark,
  Node as ProseMirrorNode,
  ResolvedPos,
} from '@tiptap/pm/model';
import {
  type EditorState,
  NodeSelection,
  Plugin,
  PluginKey,
  Selection,
  TextSelection,
} from '@tiptap/pm/state';
import type { Mappable } from '@tiptap/pm/transform';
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

const INERT_TAGS = new Set(['meta', 'base', 'title', 'animate', 'set']);
const SPLITTABLE_TAGS = new Set(['p', 'li', 'div', 'dt', 'dd']);
const BLOCK_TAGS =
  'div table thead tbody tfoot tr td th ul ol li blockquote section article header footer main nav center pre figure';
const HIDDEN = 'display:none!important';
const GAPLESS_TAGS = new Set([
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'ul',
  'ol',
]);
const CELL = /^t[dh]$/;

const tag = (fallback: string): Attribute => ({
  default: fallback,
  rendered: false,
  parseHTML: (element) => element.localName,
});

const bag = (element: HTMLElement) =>
  Object.fromEntries(
    Array.from(element.attributes, ({ name, value }) => [name, value]),
  );

const attributes = (keepOnSplit = true): Attribute => ({
  default: {},
  rendered: false,
  keepOnSplit,
  parseHTML: bag,
});

const source: Attribute = {
  default: null,
  rendered: false,
  keepOnSplit: false,
};

const canRender = (name: unknown): name is string =>
  isSafeTag(name) && !INERT_TAGS.has(name.toLowerCase());

const hidden = (hole: boolean) =>
  hole
    ? (['span', { style: HIDDEN }, 0] as const)
    : (['span', { style: HIDDEN }] as const);

const selectors = (tags: string) =>
  tags.split(' ').map((name) => ({ tag: name }));

const Document = Node.create({
  name: 'doc',
  topNode: true,
  content: 'head? block+ (head | block)*',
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
      comments: { default: [], ...plain },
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
  addAttributes: () => ({
    tag: {
      ...tag('p'),
      parseHTML: (element) =>
        element.dataset.email === 'run' ? '' : element.localName,
    },
    attributes: {
      ...attributes(),
      parseHTML: (element) =>
        element.dataset.email === 'run' ? {} : bag(element),
    },
    source,
  }),
  parseHTML: () => [
    { tag: 'p' },
    { tag: 'span[data-email="run"]', priority: 70 },
  ],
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
        element.querySelector('img, br, [data-email-comment]') ? null : false,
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
  addAttributes: () => ({
    data: {
      default: '',
      rendered: false,
      parseHTML: (element) => {
        try {
          return String(
            JSON.parse(
              decodeURIComponent(
                element.getAttribute('data-email-comment') ?? '',
              ),
            ),
          );
        } catch {
          return '';
        }
      },
    },
  }),
  parseHTML: () => [{ tag: 'span[data-email-comment]', priority: 70 }],
  renderHTML: ({ node }) => [
    'span',
    {
      style: HIDDEN,
      // JSON escapes a lone surrogate, which encodeURIComponent throws on.
      'data-email-comment': encodeURIComponent(
        JSON.stringify(String(node.attrs.data)),
      ),
    },
  ],
});

const besideComment = (state: EditorState, direction: -1 | 1) => {
  const { $from, empty } = state.selection;
  if (!empty || !$from.parent.isTextblock) return false;
  const $edge = state.doc.resolve(
    direction < 0 ? $from.before() : $from.after(),
  );
  const sibling = direction < 0 ? $edge.nodeBefore : $edge.nodeAfter;
  return (
    $from.pos === (direction < 0 ? $from.start() : $from.end()) &&
    sibling?.type.name === 'commentBlock' &&
    sibling.attrs.data != null
  );
};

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
  // The comment is invisible, joining into it would delete half of an
  // Outlook conditional wrapper without any change on the canvas.
  addCommands() {
    return {
      joinBackward: () => (props) =>
        besideComment(props.state, -1) || coreCommands.joinBackward()(props),
      joinForward: () => (props) =>
        besideComment(props.state, 1) || coreCommands.joinForward()(props),
    };
  },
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
  const container = state.schema.nodes.inlineContainer;
  const linkDepth = ($position: ResolvedPos) => {
    let depth = $position.depth;
    while (
      depth > 0 &&
      !(
        $position.node(depth).type === container &&
        $position.node(depth).attrs.tag === 'a'
      )
    ) {
      depth--;
    }
    return depth;
  };
  const $from = linkDepth(selection.$from) ? selection.$from : selection.$to;
  const depth = linkDepth($from);
  const image =
    selection instanceof NodeSelection && selection.node.isInline
      ? selection.node
      : null;
  if (!depth && !(image && bag)) return false;
  if (!dispatch) return true;
  const parent = $from.node(depth);
  if (depth && bag) {
    tr.setNodeMarkup($from.before(depth), null, {
      ...parent.attrs,
      attributes: { ...parent.attrs.attributes, ...bag },
    });
  } else if (depth) {
    tr.replaceWith($from.before(depth), $from.after(depth), parent.content);
  } else if (image) {
    tr.replaceWith(
      selection.from,
      selection.to,
      container.create({ tag: 'a', attributes: bag }, image),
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
    marks.filter(
      (mark) =>
        mark.type.name === 'inline' && mark.attrs.tag === name && match(mark),
    );
  if (empty) {
    const marks = find(state.storedMarks ?? $from.marks());
    return { marks, all: marks.length > 0 };
  }
  const marks: ProseMirrorMark[] = [];
  let all = true;
  state.doc.nodesBetween(from, to, (node) => {
    if (!node.isText) return;
    const found = find(node.marks);
    if (found.length) marks.push(...found);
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
    depth: { default: 0, rendered: false },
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
          if (all) for (const existing of marks) tr.removeStoredMark(existing);
          else tr.addStoredMark(mark);
        } else if (all) {
          for (const existing of marks) tr.removeMark(from, to, existing);
        } else {
          state.doc.nodesBetween(from, to, (node, position) => {
            if (!node.isText || node.marks.some((own) => marks.includes(own)))
              return;
            tr.addMark(
              Math.max(position, from),
              Math.min(position + node.nodeSize, to),
              mark,
            );
          });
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
            if (
              node.type.name === 'inlineContainer' &&
              node.attrs.tag === 'a'
            ) {
              tr.setNodeMarkup(position, null, {
                ...node.attrs,
                attributes: { ...node.attrs.attributes, ...bag },
              });
              return false;
            }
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
          const positions: number[] = [];
          if (selection instanceof NodeSelection) {
            positions.push(selection.from);
          } else {
            state.doc.nodesBetween(
              selection.from,
              selection.to,
              (node, position) => {
                if (node.isTextblock) positions.push(position);
              },
            );
          }
          let merged = false;
          for (const position of positions) {
            const node = tr.doc.nodeAt(position);
            if (!node || !('attributes' in node.attrs)) continue;
            merged = true;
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
                attributes: css
                  ? { ...node.attrs.attributes, style: css }
                  : rest,
              });
            }
          }
          return merged;
        },
    };
  },
  // Collaboration syncs the marks of a text node as an unordered set, so the
  // nesting order travels in depth and is restored from it on arrival.
  addProseMirrorPlugins() {
    return [
      new Plugin({
        appendTransaction: (transactions, _, state) => {
          if (!transactions.some((transaction) => transaction.docChanged)) {
            return null;
          }
          const remote = transactions.some(
            (transaction) =>
              transaction.getMeta('y-sync$') || transaction.getMeta('history$'),
          );
          const { tr } = state;
          state.doc.descendants((node, position) => {
            if (!node.isText || !node.marks.length) return;
            const ordered = remote
              ? [...node.marks].sort((a, b) => a.attrs.depth - b.attrs.depth)
              : node.marks;
            let linked = false;
            const kept = ordered.filter((mark) => {
              if (mark.attrs.tag !== 'a') return true;
              const first = !linked;
              linked = true;
              return first;
            });
            const marks = remote
              ? kept
              : kept.map((mark, depth) =>
                  mark.attrs.depth === depth
                    ? mark
                    : mark.type.create({ ...mark.attrs, depth }),
                );
            if (
              marks.length === node.marks.length &&
              marks.every((mark, index) => mark === node.marks[index])
            ) {
              return;
            }
            const end = position + node.nodeSize;
            // Innermost first, so that undoing these steps adds them back in order.
            for (const mark of [...node.marks].reverse()) {
              tr.removeMark(position, end, mark);
            }
            for (const mark of marks) tr.addMark(position, end, mark);
          });
          return tr.steps.length ? tr : null;
        },
      }),
    ];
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
  return (
    $a.start(a - 1) !== $b.start(b - 1) ||
    CELL.test($a.node(a).attrs.tag) ||
    CELL.test($b.node(b).attrs.tag)
  );
}

// A text selection may only span blocks that share a parent. Anything wider
// would let one keystroke delete half a table row or merge two layout cells.
// A TextSelection collapses on the first mapping when an end is not in a textblock.
class BlockSelection extends Selection {
  map(doc: ProseMirrorNode, mapping: Mappable): Selection {
    const $from = doc.resolve(mapping.map(this.from, -1));
    const $to = doc.resolve(mapping.map(this.to));
    return $from.pos < $to.pos
      ? new BlockSelection($from, $to)
      : TextSelection.between($from, $to);
  }
  eq(other: Selection) {
    return (
      other instanceof BlockSelection &&
      other.from === this.from &&
      other.to === this.to
    );
  }
  toJSON() {
    return TextSelection.between(this.$anchor, this.$head).toJSON();
  }
}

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
        props: {
          handleDOMEvents: {
            submit: (_, event) => {
              event.preventDefault();
              return true;
            },
          },
        },
        appendTransaction: (_, oldState, state) => {
          const { selection } = state;
          if (
            selection instanceof GapCursor &&
            GAPLESS_TAGS.has(selection.$head.parent.attrs.tag)
          ) {
            const direction = selection.head < oldState.selection.head ? -1 : 1;
            const next =
              Selection.findFrom(selection.$head, direction) ??
              Selection.findFrom(selection.$head, -direction);
            return next && state.tr.setSelection(next);
          }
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
  addCommands() {
    return {
      // The default selects the whole document, head included, so one
      // keystroke would replace the doctype, styles and layout.
      selectAll:
        () =>
        ({ state, tr, dispatch }) => {
          const { $from } = state.selection;
          const block = blockDepth($from);
          const depth = block || $from.depth + 1;
          let from = -1;
          let to = -1;
          let text = false;
          if (block && CELL.test($from.node(block).attrs.tag)) {
            from = $from.start(depth);
            to = $from.end(depth);
            text = true;
          } else {
            $from.node(depth - 1).forEach((child, offset) => {
              if (!child.isTextblock && child.type.name !== 'voidElement') {
                return;
              }
              text ||= child.isTextblock;
              const start =
                $from.start(depth - 1) + offset + (child.isTextblock ? 1 : 0);
              if (from < 0) from = start;
              to =
                start +
                (child.isTextblock ? child.content.size : child.nodeSize);
            });
          }
          if (text && dispatch) {
            const $start = tr.doc.resolve(from);
            const $end = tr.doc.resolve(to);
            tr.setSelection(
              $start.parent.isTextblock && $end.parent.isTextblock
                ? TextSelection.create(tr.doc, from, to)
                : new BlockSelection($start, $end),
            );
          }
          return true;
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
          if (block.type !== paragraph) return false;
          for (let level = depth; level < $from.depth; level++) {
            if ($from.node(level).childCount !== 1) return false;
          }
          if (dispatch) {
            tr.replaceWith(
              $from.before(depth),
              $from.after(depth),
              paragraph.create({ ...block.attrs, tag: 'p' }, block.content),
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
              paragraph.create({ ...block.attrs, tag: item }, block.content),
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
      // A cell or list item holding only text is one textblock, a block
      // inserted there would land next to it, straight inside the row or list.
      insertContent: (value, options) => (props) => {
        const { state, tr, dispatch } = props;
        const { $from } = state.selection;
        const depth = blockDepth($from);
        const block = depth ? $from.node(depth) : null;
        if (
          dispatch &&
          block?.type.name === 'paragraph' &&
          /^(td|th|li|dt|dd)$/.test(block.attrs.tag)
        ) {
          const content = createNodeFromContent(value, state.schema, {
            parseOptions: options?.parseOptions,
          });
          const nodes = 'isBlock' in content ? [content] : content.content;
          if (nodes.some((node) => node.isBlock)) {
            const position = $from.before(depth);
            const { tag, attributes } = block.attrs;
            tr.setNodeMarkup(position, null, { tag: '', attributes: {} });
            const range = tr.doc
              .resolve(position)
              .blockRange(tr.doc.resolve(position + block.nodeSize));
            if (range) {
              tr.wrap(range, [
                {
                  type: state.schema.nodes.element,
                  attrs: { tag, attributes },
                },
              ]);
            }
          }
        }
        return coreCommands.insertContent(value, options)(props);
      },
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
