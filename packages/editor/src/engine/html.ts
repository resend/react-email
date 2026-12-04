import type { JSONContent } from '@tiptap/core';

export type Attributes = Record<string, string>;

const set = (tags: string) => new Set(tags.split(' '));

export const VOID_TAGS = set(
  'area base br col embed hr img input link meta source track wbr',
);
export const INLINE_TAGS = set(
  'a abbr b bdi bdo big cite code del dfn em font i ins kbd label mark nobr q s samp small span strike strong sub sup time tt u var',
);
const INLINE_LEVEL_TAGS = set(
  'acronym audio button canvas input meter progress select svg textarea video wbr',
);
const DROPPED_TAGS = set('script iframe frame frameset object embed');
const RAW_TEXT_TAGS = set('style');
const RAW_CONTENT_TAGS = set(
  'noembed noframes noscript plaintext style textarea title xmp',
);
// Under svg, math or select a style may be read as markup; only these lead back out.
const SVG_HTML_TAGS = set('foreignobject desc title');
const URL_ATTRIBUTES = set('href src action formaction xlink:href background');

const ELEMENT = 1;
const TEXT = 3;
const COMMENT = 8;

export const isSafeTag = (tag: unknown): tag is string =>
  typeof tag === 'string' &&
  /^[a-z][a-z0-9:_.-]*$/i.test(tag) &&
  !DROPPED_TAGS.has(tag.toLowerCase().replace(/^.*:/, ''));

const isHijack = (tag: unknown, attributes: unknown) => {
  const name = String(tag).toLowerCase().replace(/^.*:/, '');
  const values = (attribute: string) =>
    Object.entries((attributes as Attributes | null) ?? {})
      .filter(([key]) => key.toLowerCase() === attribute)
      .map(([, value]) => String(value).trim().toLowerCase());
  if (name === 'meta') return values('http-equiv').includes('refresh');
  if (name === 'base') return values('href').length > 0;
  if (name !== 'animate' && name !== 'set') return false;
  const targets = values('attributename');
  return !targets.length || targets.some((target) => /(^|:)href$/.test(target));
};

// Browsers ignore whitespace and control characters in a URL scheme.
export const safeAttributes = (attributes: unknown): Attributes =>
  Object.fromEntries(
    Object.entries((attributes as Attributes | null) ?? {}).filter(
      ([name, value]) =>
        /^[^\s"'<>/=]+$/.test(name) &&
        !/^on/i.test(name) &&
        !(
          URL_ATTRIBUTES.has(name.toLowerCase()) &&
          /^javascript:/i.test(String(value).replace(/[^!-\uffff]/g, ''))
        ),
    ),
  );

// The DOM lowercases attribute names, React does not (cellPadding), so the
// original spelling is recovered from the source.
function attributeNameCase(html: string) {
  const names = new Map<string, string>();
  for (const [tag] of html.matchAll(/<[a-zA-Z][^<>]*>/g)) {
    for (const [, name] of tag.matchAll(
      /\s([^\s"'<>/=A-Z]*[A-Z][^\s"'<>/=]*)=/g,
    )) {
      names.set(name.toLowerCase(), name);
    }
  }
  return names;
}

export function sourceDoctype(html: string) {
  const pattern = /<!--|<!doctype[^<>]*>|<[a-z]/gi;
  for (let match = pattern.exec(html); match; match = pattern.exec(html)) {
    if (match[0] !== '<!--') return match[0].length > 2 ? match[0] : '';
    const end = html.indexOf('-->', pattern.lastIndex);
    if (end < 0) break;
    pattern.lastIndex = end + 3;
  }
  return '';
}

const BLANK = /^[ \t\n\r\f]*$/;
const PREFORMATTED = /white-space:\s*(pre|break-spaces)/i;
const OWN_LINES =
  /display:\s*(inline-block|block|inline-flex|flex|inline-table|table)/i;
const styleOf = (bag?: Record<string, any>) =>
  String(bag?.attributes?.style ?? '');

// The editor needs white-space: pre-wrap where typing happens, so whitespace is
// collapsed in the document the way an email client collapses it on screen.
// shortcut: only the block and its inline content are checked for white-space
// styles, upgrade to walking ancestors if preformatted containers show up.
// edges: whether the block continues the line of an inline-level sibling.
function collapseWhitespace(
  original: JSONContent[],
  attrs: Record<string, unknown>,
  edges = { start: false, end: false },
): JSONContent[] {
  if (
    /^(pre|style|textarea|title)$/.test(String(attrs.tag)) ||
    PREFORMATTED.test(styleOf(attrs))
  ) {
    return original;
  }
  type Token = {
    node: JSONContent;
    context: string;
    text?: string;
    keep?: boolean;
  };
  const content: JSONContent[] = JSON.parse(JSON.stringify(original));
  const tokens: Token[] = [];
  const ownLines = (bag?: Record<string, any>) => OWN_LINES.test(styleOf(bag));
  const preformatted = (bag?: Record<string, any>) =>
    PREFORMATTED.test(styleOf(bag));
  // Inline-block elements lay their text out on lines of their own.
  const walk = (nodes: JSONContent[], outer: string, keep: boolean) => {
    for (const node of nodes) {
      const context =
        outer +
        (node.marks ?? [])
          .filter((mark) => ownLines(mark.attrs))
          .map((mark) => JSON.stringify(mark.attrs))
          .join();
      if (node.type === 'text') {
        if (
          keep ||
          (node.marks ?? []).some((mark) => preformatted(mark.attrs))
        ) {
          if (node.text) {
            tokens.push({ node, context, text: node.text, keep: true });
          }
        } else {
          for (const text of (node.text ?? '').split(/([ \t\n\r\f]+)/)) {
            if (text) tokens.push({ node, context, text });
          }
        }
      } else if (node.type === 'inlineContainer') {
        walk(
          node.content ?? [],
          ownLines(node.attrs) ? `${context}#${tokens.length}` : context,
          keep || preformatted(node.attrs),
        );
      } else {
        tokens.push({ node, context });
      }
    }
  };
  walk(content, '', false);

  let changed = false;
  const set = (token: Token | null, text: string) => {
    if (!token) return;
    changed ||= token.text !== text;
    token.text = text;
  };
  type Line = { start: boolean; pending: Token | null };
  const block: Line = { start: !edges.start, pending: null };
  let nested: Line | null = null;
  let context = '';
  for (const token of tokens) {
    if (token.context !== context) {
      context = token.context;
      set(nested?.pending ?? null, '');
      nested = context ? { start: true, pending: null } : null;
      if (nested) Object.assign(block, { start: false, pending: null });
    }
    const line = nested ?? block;
    const { type } = token.node;
    if (token.text === undefined) {
      if (type === 'comment') continue;
      if (type === 'hardBreak') set(line.pending, '');
      Object.assign(line, { start: type === 'hardBreak', pending: null });
    } else if (token.keep || !BLANK.test(token.text)) {
      Object.assign(line, { start: false, pending: null });
    } else if (line.start || line.pending) {
      set(token, '');
    } else {
      set(token, ' ');
      line.pending = token;
    }
  }
  set(nested?.pending ?? null, '');
  if (!edges.end) set(block.pending, '');
  if (!changed) return original;

  for (const token of tokens) {
    if (token.text !== undefined) token.node.text = '';
  }
  for (const token of tokens) {
    if (token.text !== undefined) token.node.text += token.text;
  }
  const prune = (nodes: JSONContent[]): JSONContent[] =>
    nodes
      .filter((node) => node.type !== 'text' || node.text)
      .map((node) =>
        node.content ? { ...node, content: prune(node.content) } : node,
      );
  return prune(content);
}

const parseWithDom = (html: string) =>
  new DOMParser().parseFromString(html, 'text/html');

export function htmlToJson(html: string, parse = parseWithDom): JSONContent {
  const dom = parse(html);
  const names = attributeNameCase(html);
  const inlineCache = new WeakMap<Node, boolean>();

  const attrs = (element: Element): Attributes =>
    Object.fromEntries(
      Array.from(element.attributes, (attribute) => [
        names.get(attribute.name) ?? attribute.name,
        attribute.value,
      ]),
    );

  const isInline = (node: Node): boolean => {
    if (node.nodeType !== ELEMENT) return true;
    let result = inlineCache.get(node);
    if (result === undefined) {
      const tag = (node as Element).localName;
      result =
        tag === 'img' ||
        tag === 'br' ||
        (INLINE_TAGS.has(tag) && Array.from(node.childNodes).every(isInline));
      inlineCache.set(node, result);
    }
    return result;
  };

  const isInlineLevel = (element: Element): boolean => {
    const display = /(?:^|;)\s*display:\s*([a-z-]+)/i.exec(
      element.getAttribute('style') ?? '',
    )?.[1];
    return display
      ? /^inline/i.test(display)
      : INLINE_TAGS.has(element.localName) ||
          INLINE_LEVEL_TAGS.has(element.localName);
  };

  const isTextOnly = (element: Element): boolean =>
    element.childNodes.length > 0 &&
    Array.from(element.childNodes).every(
      (node) =>
        node.nodeType === TEXT ||
        (node.nodeType === ELEMENT &&
          INLINE_TAGS.has((node as Element).localName) &&
          isTextOnly(node as Element)),
    );

  const inline = (
    nodes: Node[],
    marks: NonNullable<JSONContent['marks']>,
  ): JSONContent[] => {
    let previous = '';
    let key = 0;
    return nodes.flatMap((node): JSONContent[] => {
      const marked = marks.length ? { marks } : {};
      const before = previous;
      previous = '';
      if (node.nodeType === TEXT) {
        const text = (node as Text).data;
        return text ? [{ type: 'text', text, ...marked }] : [];
      }
      if (node.nodeType === COMMENT) {
        const data = (node as Comment).data;
        return [{ type: 'comment', attrs: { data }, ...marked }];
      }
      if (node.nodeType !== ELEMENT) return [];
      const element = node as Element;
      const tag = element.localName;
      const attributes = attrs(element);
      if (DROPPED_TAGS.has(tag) || isHijack(tag, attributes)) return [];
      if (tag === 'br') {
        return [{ type: 'hardBreak', attrs: { attributes }, ...marked }];
      }
      const children = Array.from(element.childNodes);
      if (!children.length) {
        return [{ type: 'inlineElement', attrs: { tag, attributes } }];
      }
      // Collaboration only syncs marks on text, so an element holding
      // anything else (an image, a comment, a line break) is a node.
      if (!isTextOnly(element)) {
        return [
          {
            type: 'inlineContainer',
            attrs: { tag, attributes },
            content: inline(children, []),
          },
        ];
      }
      // Adjacent identical elements would merge into one mark, the key keeps them apart.
      previous = JSON.stringify([tag, attributes]);
      key = previous === before ? key + 1 : 0;
      // Yjs keeps one mark per identical attrs, so an identical ancestor needs another key.
      while (
        marks.some(
          (mark) =>
            mark.attrs?.key === key &&
            JSON.stringify([mark.attrs.tag, mark.attrs.attributes]) ===
              previous,
        )
      ) {
        key++;
      }
      return inline(children, [
        ...marks,
        {
          type: 'inline',
          attrs: { tag, attributes, key, depth: marks.length },
        },
      ]);
    });
  };

  const hasContent = (node: Node) =>
    node.nodeType === ELEMENT ||
    (node.nodeType === TEXT && !BLANK.test((node as Text).data));

  const textblock = (
    type: string,
    attrs: Record<string, unknown>,
    nodes: Node[],
    edges?: { start: boolean; end: boolean },
  ): JSONContent => {
    const content = inline(nodes, []);
    const collapsed = collapseWhitespace(content, attrs, edges);
    if (collapsed === content) return { type, attrs, content };
    const source = { html: inlineHtml(collapsed, escapeHtml), content };
    return { type, attrs: { ...attrs, source }, content: collapsed };
  };

  const blocks = (parent: Node): JSONContent[] => {
    const out: JSONContent[] = [];
    let run: Node[] = [];
    let start = false;
    const flush = (end: boolean) => {
      if (
        run.some(hasContent) ||
        (start && end && run.some((node) => node.nodeType === TEXT))
      ) {
        out.push(
          textblock('paragraph', { tag: '', attributes: {} }, run, {
            start,
            end,
          }),
        );
      } else {
        for (const node of run) {
          const data = (node as CharacterData).data;
          if (node.nodeType === COMMENT) {
            out.push({ type: 'commentBlock', attrs: { data, space: '' } });
          } else if (data && !data.includes('\n')) {
            out.push({
              type: 'commentBlock',
              attrs: { data: null, space: data },
            });
          }
        }
      }
      run = [];
    };
    for (const child of Array.from(parent.childNodes)) {
      if (child.nodeType === ELEMENT && !isInline(child)) {
        const level = isInlineLevel(child as Element);
        flush(level);
        start = level;
        const converted = block(child as Element);
        if (converted) out.push(converted);
      } else {
        run.push(child);
      }
    }
    flush(false);
    return out;
  };

  const block = (element: Element): JSONContent | null => {
    const tag = element.localName;
    const attributes = attrs(element);
    if (DROPPED_TAGS.has(tag) || isHijack(tag, attributes)) return null;
    if (VOID_TAGS.has(tag)) {
      return { type: 'voidElement', attrs: { tag, attributes } };
    }
    const children = Array.from(element.childNodes);
    if (children.every(isInline) && children.some(hasContent)) {
      const level = /^h([1-6])$/.exec(tag);
      return level
        ? textblock(
            'heading',
            { level: Number(level[1]), attributes },
            children,
          )
        : textblock('paragraph', { tag, attributes }, children);
    }
    return {
      type: 'element',
      attrs: { tag, attributes },
      content: blocks(element),
    };
  };

  const body = blocks(dom.body);
  if (!body.length) {
    body.push({ type: 'paragraph', attrs: { tag: 'p', attributes: {} } });
  }
  if (
    !/<html[\s>]/i.test(html) &&
    !dom.head.childNodes.length &&
    !dom.head.attributes.length &&
    !dom.body.attributes.length
  ) {
    return { type: 'doc', content: body };
  }
  const comments = (nodes: Node[], from: Node | null, to: Node | null) =>
    nodes
      .slice(
        from ? nodes.indexOf(from) + 1 : 0,
        to ? nodes.indexOf(to) : undefined,
      )
      .filter((node) => node.nodeType === COMMENT)
      .map((node) => (node as Comment).data);
  const top = Array.from(dom.childNodes);
  const root = Array.from(dom.documentElement.childNodes);
  return {
    type: 'doc',
    content: [
      {
        type: 'head',
        attrs: {
          doctype: dom.doctype ? sourceDoctype(html) : '',
          html: attrs(dom.documentElement),
          attributes: attrs(dom.head),
          body: attrs(dom.body),
          comments: [
            comments(top, null, dom.documentElement),
            comments(root, null, dom.head),
            comments(root, dom.head, dom.body),
            comments(root, dom.body, null),
            comments(top, dom.documentElement, null),
          ],
        },
        content: blocks(dom.head),
      },
      ...body,
    ],
  };
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#x27;',
};
const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (character) => ESCAPES[character]);
const escapeMarkup = (text: string) =>
  text.replace(/[&<]/g, (character) => ESCAPES[character]);
const raw = (text: string) => text;
type Escape = (text: string) => string;

const attributesHtml = (attributes: unknown) =>
  Object.entries(safeAttributes(attributes))
    .map(([name, value]) => ` ${name}="${escapeHtml(String(value))}"`)
    .join('');

const elementHtml = (tag: unknown, attributes: unknown, content: string) => {
  if (!isSafeTag(tag) || isHijack(tag, attributes)) return '';
  if (VOID_TAGS.has(tag)) return `<${tag}${attributesHtml(attributes)}/>`;
  // A parser that reads the element as raw text ends it at its first end tag.
  const inner = RAW_CONTENT_TAGS.has(tag.toLowerCase())
    ? content.replace(new RegExp(`</(?=${tag})`, 'gi'), '<\\/')
    : content;
  return `<${tag}${attributesHtml(attributes)}>${inner}</${tag}>`;
};

// A space is inserted rather than the terminator removed, so none can re-form.
const commentHtml = (data: unknown) =>
  `<!--${String(data ?? '').replace(/(^-?|--!?)>/g, '$1 >')}-->`;

function inlineHtml(nodes: JSONContent[] | undefined, encode: Escape) {
  let out = '';
  let open: { tag: string; key: string }[] = [];
  const close = (keep: number) => {
    for (let index = open.length - 1; index >= keep; index--) {
      out += `</${open[index].tag}>`;
    }
  };
  for (const node of nodes ?? []) {
    const marks = (node.type === 'text' ? (node.marks ?? []) : [])
      .filter(
        (mark) =>
          mark.type === 'inline' &&
          isSafeTag(mark.attrs?.tag) &&
          !isHijack(mark.attrs?.tag, mark.attrs?.attributes),
      )
      .sort((a, b) => (a.attrs?.depth ?? 0) - (b.attrs?.depth ?? 0))
      .map((mark) => ({
        tag: mark.attrs?.tag as string,
        key: JSON.stringify(mark.attrs),
        attributes: mark.attrs?.attributes,
      }));
    let keep = 0;
    while (
      keep < open.length &&
      keep < marks.length &&
      open[keep].key === marks[keep].key
    ) {
      keep++;
    }
    close(keep);
    for (const mark of marks.slice(keep)) {
      out += `<${mark.tag}${attributesHtml(mark.attributes)}>`;
    }
    open = marks;
    if (node.type === 'text') {
      out += encode(node.text ?? '');
    } else if (node.type === 'comment') {
      out += commentHtml(node.attrs?.data);
    } else if (node.type === 'hardBreak') {
      out += elementHtml('br', node.attrs?.attributes, '');
    } else if (node.type === 'inlineElement') {
      out += elementHtml(node.attrs?.tag, node.attrs?.attributes, '');
    } else if (node.type === 'inlineContainer') {
      const content = inlineHtml(node.content, encode);
      out += elementHtml(node.attrs?.tag, node.attrs?.attributes, content);
    }
  }
  close(0);
  return out;
}

// An untouched block is written back with the whitespace it was imported with.
function textblockHtml(node: JSONContent, encode: Escape) {
  const html = inlineHtml(node.content, encode);
  const source = node.attrs?.source;
  return source && source.html === html
    ? inlineHtml(source.content, encode)
    : html;
}

function blocksHtml(nodes: JSONContent[] | undefined, markup = ''): string {
  let out = '';
  for (const node of nodes ?? []) {
    const { tag, attributes } = node.attrs ?? {};
    if (node.type === 'element') {
      const name = String(tag).toLowerCase();
      const inside =
        name === 'math' || name === 'select'
          ? name
          : markup === 'svg' && SVG_HTML_TAGS.has(name)
            ? ''
            : markup || (name === 'svg' ? 'svg' : '');
      out += elementHtml(tag, attributes, blocksHtml(node.content, inside));
    } else if (node.type === 'voidElement') {
      out += elementHtml(tag, attributes, '');
    } else if (node.type === 'heading') {
      const level = Math.min(6, Math.max(1, Number(node.attrs?.level) || 1));
      out += elementHtml(
        `h${level}`,
        attributes,
        textblockHtml(node, escapeHtml),
      );
    } else if (node.type === 'paragraph') {
      const encode = !RAW_TEXT_TAGS.has(tag)
        ? escapeHtml
        : markup
          ? escapeMarkup
          : raw;
      const content = textblockHtml(node, encode);
      out += !tag ? content : elementHtml(tag, attributes, content);
    } else if (node.type === 'commentBlock') {
      const { data, space } = node.attrs ?? {};
      out +=
        data == null
          ? String(space ?? '').replace(/\S/g, '')
          : commentHtml(data);
    }
  }
  return out;
}

export function jsonToHtml(doc: JSONContent): string {
  const [first, ...rest] = doc.content ?? [];
  if (first?.type !== 'head') return blocksHtml(doc.content);
  const { doctype, html, attributes, body, comments } = first.attrs ?? {};
  const safeDoctype = /^<!doctype[^<>]*>$/i.test(doctype) ? doctype : '';
  const outer = (slot: number) =>
    (Array.isArray(comments?.[slot]) ? comments[slot] : [])
      .map(commentHtml)
      .join('');
  return `${safeDoctype}${outer(0)}<html${attributesHtml(html)}>${outer(1)}<head${attributesHtml(attributes)}>${blocksHtml(first.content)}</head>${outer(2)}<body${attributesHtml(body)}>${blocksHtml(rest)}</body>${outer(3)}</html>${outer(4)}`;
}
