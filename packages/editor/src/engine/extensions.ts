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
import {
  Fragment,
  type Mark as ProseMirrorMark,
  type Node as ProseMirrorNode,
  type ResolvedPos,
  Slice,
} from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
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
  attributeBag,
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
const TEXT_ONLY_TAGS = new Set(
  'noembed noframes noscript option plaintext style textarea title xmp'.split(
    ' ',
  ),
);

const tag = (fallback: string): Attribute => ({
  default: fallback,
  rendered: false,
  parseHTML: (element) => element.localName,
});

const bag = (element: HTMLElement) =>
  Object.fromEntries(
    Array.from(element.attributes, ({ name, value }) => [name, value]).filter(
      ([name]) => name !== 'data-pm-slice',
    ),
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

const NAMED_IN_FORMS = new Set(
  'button fieldset img input object output select textarea'.split(' '),
);

const canvasAttributes = (attributes: unknown, tag?: unknown) =>
  Object.fromEntries(
    Object.entries(safeAttributes(attributes)).filter(([name]) => {
      const key = name.toLowerCase();
      return (
        /^[a-z_:][\w:.-]*$/i.test(name) &&
        key !== 'name' &&
        !(key === 'id' && NAMED_IN_FORMS.has(String(tag).toLowerCase()))
      );
    }),
  );

const canRender = (name: unknown): name is string =>
  isSafeTag(name) && !INERT_TAGS.has(name.toLowerCase());

const hidden = (hole: boolean) =>
  hole
    ? (['span', { style: HIDDEN }, 0] as const)
    : (['span', { style: HIDDEN }] as const);

const selectors = (tags: string) =>
  tags.split(' ').map((name) => ({ tag: name }));

const isRun = (element: Element): boolean =>
  Array.from(element.children).every(
    (child) =>
      /^(img|br)$/.test(child.localName) ||
      (INLINE_TAGS.has(child.localName) && isRun(child)),
  );

const isCopiedRun = (element: HTMLElement) => {
  let root: Element = element;
  while (root.parentElement) root = root.parentElement;
  return (
    element.hasChildNodes() &&
    isRun(element) &&
    root.querySelector('[data-pm-slice]') !== null
  );
};

// A parser reads these as text (or, under svg and math, as foreign markup), so
// an inline element or a line break written there would not come back.
const isTextOnly = (node: ProseMirrorNode) =>
  node.type.name === 'element'
    ? /^(svg|math)$/i.test(node.attrs.tag)
    : node.isTextblock &&
      TEXT_ONLY_TAGS.has(String(node.attrs.tag).toLowerCase());

const inTextOnly = ($position: ResolvedPos) => {
  for (let depth = $position.depth; depth > 0; depth--) {
    if (isTextOnly($position.node(depth))) return true;
  }
  return false;
};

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
      omit: { default: [], ...plain },
      fragment: { default: false, ...plain },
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
            const { dir, lang } = canvasAttributes(head.attrs.html);
            const root = { dir, lang, ...canvasAttributes(head.attrs.body) };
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
    ...selectors(BLOCK_TAGS).map((rule) => ({
      ...rule,
      getAttrs: (element: HTMLElement) => isCopiedRun(element) && null,
    })),
  ],
  renderHTML({ node }) {
    const name = node.attrs.tag;
    if (!name) {
      return ['span', { style: 'display:contents', 'data-email': 'run' }, 0];
    }
    return canRender(name)
      ? [name, canvasAttributes(node.attrs.attributes, name), 0]
      : hidden(true);
  },
  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const { $from } = editor.state.selection;
        const { parent } = $from;
        return (
          inTextOnly($from) ||
          (parent.type === this.type &&
            !SPLITTABLE_TAGS.has(parent.attrs.tag) &&
            editor.commands.insertContent({ type: 'hardBreak' }))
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
    canvasAttributes(node.attrs.attributes),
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
      ? [
          node.attrs.tag,
          canvasAttributes(node.attrs.attributes, node.attrs.tag),
          0,
        ]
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
        ? [
            node.attrs.tag,
            canvasAttributes(node.attrs.attributes, node.attrs.tag),
          ]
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
      ? [
          node.attrs.tag,
          canvasAttributes(node.attrs.attributes, node.attrs.tag),
          0,
        ]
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
  renderHTML: ({ node }) => ['br', canvasAttributes(node.attrs.attributes)],
  addKeyboardShortcuts() {
    return {
      'Shift-Enter': ({ editor }) =>
        inTextOnly(editor.state.selection.$from) ||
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
    bogus: {
      default: false,
      rendered: false,
      parseHTML: (element) => element.hasAttribute('data-email-bogus'),
    },
  }),
  parseHTML: () => [{ tag: 'span[data-email-comment]', priority: 70 }],
  renderHTML: ({ node }) => [
    'span',
    {
      style: HIDDEN,
      ...(node.attrs.bogus === true ? { 'data-email-bogus': '' } : {}),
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

const cellEdge = (state: EditorState, direction: -1 | 1) => {
  const { $from, empty } = state.selection;
  return (
    empty &&
    $from.parent.isTextblock &&
    CELL.test($from.parent.attrs.tag) &&
    $from.pos === (direction < 0 ? $from.start() : $from.end())
  );
};

const insideInline = (state: EditorState, direction: -1 | 1) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parent.isTextblock) return false;
  const depth = blockDepth($from);
  const nested = $from.depth - depth;
  return (
    $from.pos !==
    (direction < 0 ? $from.start(depth) + nested : $from.end(depth) - nested)
  );
};

const hiddenInline = (node: ProseMirrorNode | null | undefined): boolean =>
  node?.type.name === 'comment' ||
  (node?.type.name === 'inlineContainer' &&
    node.childCount > 0 &&
    node.content.content.every(hiddenInline));

const besideHidden = (state: EditorState, direction: -1 | 1) => {
  const { $head, empty } = state.selection;
  return (
    empty &&
    !$head.parent.isTextblock &&
    hiddenInline(direction < 0 ? $head.nodeBefore : $head.nodeAfter)
  );
};

const CommentBlock = Node.create({
  name: 'commentBlock',
  group: 'block',
  atom: true,
  selectable: false,
  addAttributes: () => ({
    data: { default: null, rendered: false },
    bogus: { default: false, rendered: false },
    space: { default: '', rendered: false },
  }),
  renderHTML: () => hidden(false),
  // The comment is invisible, joining into it would delete half of an
  // Outlook conditional wrapper without any change on the canvas.
  addCommands() {
    return {
      joinBackward: () => (props) =>
        besideComment(props.state, -1) ||
        cellEdge(props.state, -1) ||
        (!insideInline(props.state, -1) && coreCommands.joinBackward()(props)),
      joinForward: () => (props) =>
        besideComment(props.state, 1) ||
        cellEdge(props.state, 1) ||
        (!insideInline(props.state, 1) && coreCommands.joinForward()(props)),
      selectNodeBackward: () => (props) =>
        besideHidden(props.state, -1) ||
        coreCommands.selectNodeBackward()(props),
      selectNodeForward: () => (props) =>
        besideHidden(props.state, 1) || coreCommands.selectNodeForward()(props),
      deleteCurrentNode: () => (props) =>
        cellEdge(props.state, 1) || coreCommands.deleteCurrentNode()(props),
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
  const { $to } = selection;
  const apart =
    $from !== $to &&
    linkDepth($to) > 0 &&
    $to.before(linkDepth($to)) !== $from.before(depth);
  if (apart && bag) return false;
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
    for (const $end of apart ? [$to, $from] : [$from]) {
      const at = linkDepth($end);
      tr.replaceWith($end.before(at), $end.after(at), $end.node(at).content);
    }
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
  name: string | string[],
  match: (mark: ProseMirrorMark) => boolean = () => true,
): { marks: ProseMirrorMark[]; all: boolean } {
  const names = [name].flat();
  const { from, to, empty, $from } = state.selection;
  const find = (marks: readonly ProseMirrorMark[]) =>
    marks.filter(
      (mark) =>
        mark.type.name === 'inline' &&
        names.includes(mark.attrs.tag) &&
        match(mark),
    );
  if (empty) {
    const marks = find(state.storedMarks ?? $from.marks());
    return { marks, all: marks.length > 0 };
  }
  const marks: ProseMirrorMark[] = [];
  let all = true;
  state.doc.nodesBetween(from, to, (node) => {
    if (isTextOnly(node)) return false;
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
    attributes: {
      default: '{}',
      rendered: false,
      parseHTML: (element) => JSON.stringify(bag(element)),
    },
    key: { default: 0, rendered: false },
    depth: { default: null, rendered: false },
  }),
  parseHTML: () => selectors(Array.from(INLINE_TAGS).join(' ')),
  renderHTML: ({ mark }) =>
    canRender(mark.attrs.tag)
      ? [
          mark.attrs.tag,
          canvasAttributes(mark.attrs.attributes, mark.attrs.tag),
          0,
        ]
      : ['span', 0],
  addCommands() {
    const toggleInline =
      (name: string, bag: Attributes = {}, names = [name]) =>
      (props: CommandProps) => {
        const { tr, dispatch, state } = props;
        const { from, to, empty, $from } = state.selection;
        for (let depth = $from.depth; depth > 0; depth--) {
          const { type, attrs } = $from.node(depth);
          if (type.name === 'inlineContainer' && names.includes(attrs.tag)) {
            return false;
          }
        }
        if (empty && inTextOnly($from)) return false;
        const { marks, all } = inlineMarks(props, names);
        if (!dispatch) return true;
        const mark = this.type.create({
          tag: name,
          attributes: JSON.stringify(bag),
        });
        if (empty) {
          if (all) for (const existing of marks) tr.removeStoredMark(existing);
          else tr.addStoredMark(mark);
        } else if (all) {
          for (const existing of marks) tr.removeMark(from, to, existing);
        } else {
          state.doc.nodesBetween(from, to, (node, position) => {
            if (isTextOnly(node)) return false;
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
    const toggle = (name: string, legacy: string) => () =>
      toggleInline(name, {}, LEGACY[legacy]);
    return {
      toggleInline,
      unsetInline,
      toggleBold: toggle('strong', 'bold'),
      toggleItalic: toggle('em', 'italic'),
      toggleUnderline: toggle('u', 'underline'),
      toggleStrike: toggle('s', 'strike'),
      toggleCode: toggle('code', 'code'),
      unsetLink: () => (props) => {
        const { empty, from } = props.state.selection;
        if (empty && props.dispatch && props.commands.extendMarkRange('link')) {
          return props.chain().unsetInline('a').setTextSelection(from).run();
        }
        unsetInline('a')(props);
        linkNode(props, null);
        return true;
      },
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
          state.doc.nodesBetween(from, to, (node, position) => {
            if (isTextOnly(node)) return false;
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
            const own = node.marks.find(
              (mark) => mark.type === this.type && mark.attrs.tag === 'a',
            );
            const link = this.type.create({
              tag: 'a',
              attributes: JSON.stringify({
                ...attributeBag(own?.attrs.attributes),
                ...bag,
              }),
            });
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
          const single = (marks: readonly ProseMirrorMark[]) => {
            let linked = false;
            return marks.filter((mark) => {
              if (mark.attrs.tag !== 'a') return true;
              const first = !linked;
              linked = true;
              return first;
            });
          };
          const added: { mark: ProseMirrorMark; low: number; high: number }[] =
            [];
          const placed = new Set<ProseMirrorMark>();
          if (!remote) {
            state.doc.descendants((node) => {
              if (!node.isText) return;
              const kept = single(node.marks);
              kept.forEach((mark, index) => {
                if (mark.attrs.depth != null) {
                  placed.add(mark);
                  return;
                }
                let entry = added.find((other) => other.mark.eq(mark));
                if (!entry) {
                  entry = {
                    mark,
                    low: Number.NEGATIVE_INFINITY,
                    high: Number.POSITIVE_INFINITY,
                  };
                  added.push(entry);
                }
                const before = kept[index - 1]?.attrs.depth;
                const after = kept[index + 1]?.attrs.depth;
                if (before != null) entry.low = Math.max(entry.low, before);
                if (after != null) entry.high = Math.min(entry.high, after);
              });
            });
          }
          const depths = new Map(
            added.map(({ mark, low, high }) => {
              const twin = Array.from(placed).find(
                (other) =>
                  other.attrs.depth > low &&
                  other.attrs.depth < high &&
                  other.type.create({ ...other.attrs, depth: null }).eq(mark),
              );
              const between =
                low === Number.NEGATIVE_INFINITY
                  ? high === Number.POSITIVE_INFINITY
                    ? 0
                    : high - 1
                  : high === Number.POSITIVE_INFINITY
                    ? low + 1
                    : (low + high) / 2;
              return [mark, twin ? twin.attrs.depth : between];
            }),
          );
          const depthOf = (mark: ProseMirrorMark): number =>
            mark.attrs.depth ??
            Array.from(depths).find(([other]) => other.eq(mark))?.[1] ??
            0;
          state.doc.descendants((node, position) => {
            if (!node.isText || !node.marks.length) return;
            const kept = single(
              remote
                ? [...node.marks].sort((a, b) => a.attrs.depth - b.attrs.depth)
                : node.marks,
            );
            const depths = kept.map(depthOf);
            const rising = depths.every(
              (depth, index) => index === 0 || depth > depths[index - 1],
            );
            const marks = remote
              ? kept
              : kept.map((mark, index) => {
                  const depth = rising ? depths[index] : index;
                  return mark.attrs.depth === depth
                    ? mark
                    : mark.type.create({ ...mark.attrs, depth });
                });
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
      'Mod-b': ({ editor }) => editor.commands.toggleBold(),
      'Mod-i': ({ editor }) => editor.commands.toggleItalic(),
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

const headEnd = (doc: ProseMirrorNode, from: number, to: number) => {
  let end = -1;
  doc.nodesBetween(from, to, (node, position) => {
    if (node.type.name === 'head') end = position + node.nodeSize;
    return false;
  });
  return end;
};

// The head is not on the canvas, a selection there would edit it unseen.
function leaveHead(state: EditorState) {
  const { doc, selection } = state;
  const end = headEnd(doc, selection.from, selection.to);
  if (end < 0) return null;
  const $end = doc.resolve(end);
  const next = [
    selection.to > end ? TextSelection.between($end, selection.$to) : null,
    Selection.findFrom($end, 1),
    Selection.findFrom(doc.resolve(selection.from), -1),
    $end.nodeAfter && NodeSelection.isSelectable($end.nodeAfter)
      ? NodeSelection.create(doc, end)
      : null,
  ].find((found) => found && headEnd(doc, found.from, found.to) < 0);
  return next ? state.tr.setSelection(next) : null;
}

// A cell or list item holding only text is one textblock, a block inserted
// there would land next to it, straight inside the row or list.
const runDepth = ($from: ResolvedPos) => {
  const depth = blockDepth($from);
  const block = depth ? $from.node(depth) : null;
  return block?.type.name === 'paragraph' &&
    /^(td|th|li|dt|dd)$/.test(block.attrs.tag)
    ? depth
    : 0;
};

const LIST = /^[uo]l$/;

const openList = (content: Fragment, open: number, end: boolean) => {
  let fragment = content;
  for (let depth = 0; depth < open; depth++) {
    const node = end ? fragment.lastChild : fragment.firstChild;
    if (!node) break;
    if (LIST.test(node.attrs.tag)) return depth;
    fragment = node.content;
  }
  return -1;
};

const cssText = (value: string) => {
  const probe = document.createElement('span');
  probe.style.cssText = value;
  return probe.style.cssText;
};

const isLink = ({ attrs }: ProseMirrorNode | ProseMirrorMark) =>
  attrs.tag === 'a';

const rendersAs = (
  pasted: ProseMirrorNode | ProseMirrorMark,
  held: ProseMirrorNode,
) => {
  const normal = (bag: Attributes) =>
    JSON.stringify(
      Object.entries(bag)
        .map(([name, value]) => [
          name,
          name === 'style' ? cssText(value) : value,
        ])
        .sort(([a], [b]) => (a < b ? -1 : 1)),
    );
  return (
    pasted.attrs.tag === held.attrs.tag &&
    normal(attributeBag(pasted.attrs.attributes)) ===
      normal(canvasAttributes(held.attrs.attributes, held.attrs.tag))
  );
};

// The clipboard carries the inline elements around the copied text. Pasted
// into the same element they would nest in it, and a link in a link is invalid.
function unnest(slice: Slice, $from: ResolvedPos) {
  const held: ProseMirrorNode[] = [];
  for (
    let depth = $from.depth;
    depth > 0 && $from.node(depth).type.name === 'inlineContainer';
    depth--
  ) {
    held.push($from.node(depth));
  }
  if (!held.length) return slice;
  const linked = held.some(isLink);
  const twin = (pasted: ProseMirrorNode | ProseMirrorMark) =>
    (pasted.type.name === 'inlineContainer' || pasted.type.name === 'inline') &&
    ((linked && isLink(pasted)) ||
      held.some((other) => rendersAs(pasted, other)));
  const strip = (
    fragment: Fragment,
    start: number,
    end: number,
  ): [Fragment, number, number] => {
    const nodes: ProseMirrorNode[] = [];
    let openStart = start;
    let openEnd = end;
    fragment.forEach((node, _, index) => {
      const first = index === 0 && start > 0;
      const last = index === fragment.childCount - 1 && end > 0;
      const [content, innerStart, innerEnd] = strip(
        node.content,
        first ? start - 1 : 0,
        last ? end - 1 : 0,
      );
      const unwrap = twin(node);
      if (unwrap) nodes.push(...content.content);
      else if (node.isText)
        nodes.push(node.mark(node.marks.filter((mark) => !twin(mark))));
      else nodes.push(node.copy(content));
      if (first) openStart = innerStart + (unwrap ? 0 : 1);
      if (last) openEnd = innerEnd + (unwrap ? 0 : 1);
    });
    return [Fragment.from(nodes), openStart, openEnd];
  };
  return new Slice(...strip(slice.content, slice.openStart, slice.openEnd));
}

function wrapRun($from: ResolvedPos, tr: Transaction) {
  const depth = runDepth($from);
  if (!depth) return false;
  const block = $from.node(depth);
  const position = $from.before(depth);
  const { tag, attributes } = block.attrs;
  tr.setNodeMarkup(position, null, { tag: '', attributes: {} });
  const range = tr.doc
    .resolve(position)
    .blockRange(tr.doc.resolve(position + block.nodeSize));
  if (range) {
    tr.wrap(range, [
      { type: tr.doc.type.schema.nodes.element, attrs: { tag, attributes } },
    ]);
  }
  return true;
}

const StructuredSelection = Extension.create({
  name: 'structuredSelection',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        // Remote changes already passed this check where they were made, and
        // undo only goes back to a document that did.
        filterTransaction: (tr) =>
          !tr.docChanged ||
          Boolean(tr.getMeta('y-sync$') || tr.getMeta('history$')) ||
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
          transformCopied: (slice) => {
            let { content } = slice;
            let depth = 0;
            while (
              content.childCount === 1 &&
              content.firstChild &&
              !content.firstChild.isTextblock
            ) {
              content = content.firstChild.content;
              depth++;
            }
            const block = content.firstChild;
            if (
              content.childCount !== 1 ||
              block?.type.name !== 'paragraph' ||
              block.attrs.tag === 'p' ||
              slice.openStart <= depth ||
              slice.openEnd <= depth
            ) {
              return slice;
            }
            return new Slice(
              Fragment.from(block.type.create({ tag: '' }, block.content)),
              1,
              1,
            );
          },
          transformPasted: (pasted, view) => {
            const slice = unnest(pasted, view.state.selection.$from);
            const start = openList(slice.content, slice.openStart, false);
            const end = openList(slice.content, slice.openEnd, true);
            if (start < 0 && end < 0) return slice;
            const { $from } = view.state.selection;
            const depth = runDepth($from);
            const list = slice.content.firstChild;
            if (
              start === 0 &&
              end === 0 &&
              slice.content.childCount === 1 &&
              list?.content.content.every((item) => item.isTextblock) &&
              depth &&
              $from.parent.attrs.tag === 'li' &&
              LIST.test($from.node(depth - 1).attrs.tag)
            ) {
              return slice;
            }
            return new Slice(
              slice.content,
              start < 0 ? slice.openStart : start,
              end < 0 ? slice.openEnd : end,
            );
          },
          handlePaste: (view, _, slice) => {
            const { state } = view;
            const { $from } = state.selection;
            const depth = runDepth($from);
            if (!depth || openList(slice.content, slice.openStart, false) >= 0)
              return false;
            const block = $from.node(depth);
            const $trial = state.tr
              .replaceSelection(slice)
              .doc.resolve($from.before(depth));
            const grown =
              $trial.parent.childCount !== $from.node(depth - 1).childCount ||
              $trial.nodeAfter?.type !== block.type ||
              $trial.nodeAfter.attrs.tag !== block.attrs.tag;
            const { tr } = state;
            if (!grown || !wrapRun($from, tr)) return false;
            view.dispatch(
              tr
                .replaceSelection(slice)
                .scrollIntoView()
                .setMeta('paste', true)
                .setMeta('uiEvent', 'paste'),
            );
            return true;
          },
        },
        view: (view) => {
          const outside = leaveHead(view.state);
          if (outside) view.dispatch(outside);
          return {};
        },
        appendTransaction: (_, oldState, state) => {
          const outside = leaveHead(state);
          if (outside) return outside;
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
          const { $from, to: end } = state.selection;
          const block = blockDepth($from);
          if (block && $from.depth > block && end <= $from.end()) {
            let start = $from.start();
            let stop = $from.end();
            $from.parent.forEach((child, offset) => {
              if (!/^(inlineContainer|comment)$/.test(child.type.name)) return;
              const before = $from.start() + offset;
              const after = before + child.nodeSize;
              if (after <= $from.pos) start = after;
              else if (before >= end && before < stop) stop = before;
            });
            if (start < stop && ($from.pos > start || end < stop)) {
              if (dispatch) {
                tr.setSelection(TextSelection.create(tr.doc, start, stop));
              }
              return true;
            }
          }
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
  /text-transform\s*:\s*uppercase/.test(
    attributeBag(mark.attrs.attributes).style ?? '',
  );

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
  const own = (mark?: ProseMirrorMark) =>
    mark ? attributeBag(mark.attrs.attributes) : null;
  if (empty) return own(find(state.storedMarks ?? $from.marks()));
  let found: Attributes | null = null;
  let all = true;
  state.doc.nodesBetween(from, to, (node) => {
    if (!node.isText) return;
    const mark = find(node.marks);
    if (mark) found ??= own(mark);
    else all = false;
  });
  return all ? found : null;
}

const isPlain = (node: ProseMirrorNode) =>
  node.type.name === 'heading' ||
  (node.type.name === 'paragraph' && node.attrs.tag === 'p');

function plainBlocks(tr: Transaction) {
  const blocks: [number, ProseMirrorNode][] = [];
  for (const range of tr.selection.ranges) {
    tr.doc.nodesBetween(range.$from.pos, range.$to.pos, (node, position) => {
      if (isPlain(node)) blocks.push([position, node]);
    });
  }
  return blocks;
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
            const position = $from.before(depth);
            tr.replaceWith(
              position,
              $from.after(depth),
              paragraph.create({ ...block.attrs, tag: 'p' }, block.content),
            );
            tr.setSelection(
              TextSelection.create(tr.doc, position + 1 + $from.parentOffset),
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
      insertContentAt: (position, value, options) => (props) => {
        const { state, tr, dispatch } = props;
        const range =
          typeof position === 'number'
            ? { from: position, to: position }
            : position;
        const insert = (at: typeof position) =>
          coreCommands.insertContentAt(at, value, options)(props);
        const $from = tr.doc.resolve(range.from);
        if (!dispatch || !runDepth($from)) return insert(position);
        const content = createNodeFromContent(value, state.schema, {
          parseOptions: options?.parseOptions,
        });
        const nodes = 'isBlock' in content ? [content] : content.content;
        if (!nodes.some((node) => node.isBlock)) return insert(position);
        const steps = tr.steps.length;
        wrapRun($from, tr);
        const mapping = tr.mapping.slice(steps);
        return insert({
          from: mapping.map(range.from),
          to: mapping.map(range.to),
        });
      },
      setNode:
        (typeOrName, attributes = {}) =>
        ({ tr, dispatch }) => {
          const { nodes } = tr.doc.type.schema;
          const type =
            typeof typeOrName === 'string' ? nodes[typeOrName] : typeOrName;
          if (type !== nodes.heading && type !== nodes.paragraph) return false;
          const blocks = plainBlocks(tr);
          if (!blocks.length) return false;
          if (dispatch) {
            for (const [position, node] of blocks) {
              tr.setNodeMarkup(
                position,
                type,
                type === nodes.paragraph
                  ? { ...node.attrs, tag: 'p' }
                  : { ...node.attrs, ...attributes },
              );
            }
          }
          return true;
        },
      // Only <p> and headings change, each keeping its own attributes: a
      // cell or list item turned into a heading would leave its row or list.
      toggleHeading:
        ({ level }) =>
        ({ tr, dispatch }) => {
          const { heading, paragraph } = tr.doc.type.schema.nodes;
          if (!isPlain(tr.selection.$from.parent)) return false;
          const blocks = plainBlocks(tr);
          const active = blocks.every(
            ([, node]) => node.type === heading && node.attrs.level === level,
          );
          if (dispatch) {
            for (const [position, node] of blocks) {
              tr.setNodeMarkup(
                position,
                active ? paragraph : heading,
                active ? { ...node.attrs, tag: 'p' } : { ...node.attrs, level },
              );
            }
          }
          return true;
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
        if (!dispatch) return true;
        const span = (bag: Record<string, string>) =>
          state.schema.marks.inline.create({
            tag: 'span',
            attributes: JSON.stringify(bag),
          });
        const without = (mark: ProseMirrorMark) => {
          const entries = Object.entries(attributeBag(mark.attrs.attributes))
            .map(([name, value]) => [
              name,
              name === 'style'
                ? value
                    .replace(/\s*text-transform\s*:\s*uppercase\s*;?/i, '')
                    .trim()
                : value,
            ])
            .filter(([name, value]) => name !== 'style' || value);
          return entries.length ? span(Object.fromEntries(entries)) : null;
        };
        if (empty) {
          for (const mark of marks) {
            tr.removeStoredMark(mark);
            const rest = without(mark);
            if (rest) tr.addStoredMark(rest);
          }
          if (!all) tr.addStoredMark(span({ style: UPPERCASE }));
          return true;
        }
        if (!all) {
          tr.addMark(from, to, span({ style: UPPERCASE }));
          return true;
        }
        state.doc.nodesBetween(from, to, (node, position) => {
          if (!node.isText) return;
          const start = Math.max(from, position);
          const end = Math.min(to, position + node.nodeSize);
          for (const mark of node.marks.filter((mark) =>
            marks.includes(mark),
          )) {
            tr.removeMark(start, end, mark);
            const rest = without(mark);
            if (rest) tr.addMark(start, end, rest);
          }
        });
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
