import type { JSONContent } from '@tiptap/core';

export type Attributes = Record<string, string>;

const set = (tags: string) => new Set(tags.split(' '));

export const VOID_TAGS = set(
  'area base br col embed hr img input link meta source track wbr',
);
export const INLINE_TAGS = set(
  'a abbr b bdi bdo big cite code del dfn em font i ins kbd label mark nobr q s samp small span strike strong sub sup time tt u var',
);
const DROPPED_TAGS = set('script iframe object embed');
const RAW_TEXT_TAGS = set('style');
const URL_ATTRIBUTES = set('href src action formaction xlink:href background');

const ELEMENT = 1;
const TEXT = 3;
const COMMENT = 8;

export const isSafeTag = (tag: unknown): tag is string =>
  typeof tag === 'string' &&
  /^[a-z][a-z0-9-]*$/i.test(tag) &&
  !DROPPED_TAGS.has(tag.toLowerCase());

export const safeAttributes = (attributes: unknown): Attributes =>
  Object.fromEntries(
    Object.entries((attributes as Attributes | null) ?? {}).filter(
      ([name, value]) =>
        /^[^\s"'<>/=]+$/.test(name) &&
        !/^on/i.test(name) &&
        !(
          URL_ATTRIBUTES.has(name.toLowerCase()) &&
          /^\s*javascript:/i.test(String(value))
        ),
    ),
  );

// The DOM lowercases attribute names, React does not (cellPadding), so the
// original spelling is recovered from the source.
function attributeNameCase(html: string) {
  const names = new Map<string, string>();
  for (const [tag] of html.matchAll(/<[a-zA-Z][^<>]*>/g)) {
    for (const [, name] of tag.matchAll(
      /\s([^\s"'<>/=]*[A-Z][^\s"'<>/=]*)=/g,
    )) {
      names.set(name.toLowerCase(), name);
    }
  }
  return names;
}

const BLANK = /^[ \t\n\r\f]*$/;
const PREFORMATTED = /white-space:\s*(pre|break-spaces)/i;
const OWN_LINES =
  /display:\s*(inline-block|block|inline-flex|flex|inline-table|table)/i;

// The editor needs white-space: pre-wrap where typing happens, so whitespace is
// collapsed in the document the way an email client collapses it on screen.
// shortcut: only the block and its inline content are checked for white-space
// styles, upgrade to walking ancestors if preformatted containers show up.
function collapseWhitespace(
  original: JSONContent[],
  attrs: Record<string, unknown>,
): JSONContent[] {
  if (
    /^(pre|style|textarea|title)$/.test(String(attrs.tag)) ||
    PREFORMATTED.test(JSON.stringify([attrs, original]))
  ) {
    return original;
  }
  type Token = { node: JSONContent; context: string; text?: string };
  const content: JSONContent[] = JSON.parse(JSON.stringify(original));
  const tokens: Token[] = [];
  const ownLines = (bag?: Record<string, any>) =>
    OWN_LINES.test(bag?.attributes?.style ?? '');
  // Inline-block elements lay their text out on lines of their own.
  const walk = (nodes: JSONContent[], outer: string) => {
    for (const node of nodes) {
      const context =
        outer +
        (node.marks ?? [])
          .filter((mark) => ownLines(mark.attrs))
          .map((mark) => JSON.stringify(mark.attrs))
          .join();
      if (node.type === 'text') {
        for (const text of (node.text ?? '').split(/([ \t\n\r\f]+)/)) {
          if (text) tokens.push({ node, context, text });
        }
      } else if (node.type === 'inlineContainer') {
        walk(
          node.content ?? [],
          ownLines(node.attrs) ? `${context}#${tokens.length}` : context,
        );
      } else {
        tokens.push({ node, context });
      }
    }
  };
  walk(content, '');

  let changed = false;
  const set = (token: Token | null, text: string) => {
    if (!token) return;
    changed ||= token.text !== text;
    token.text = text;
  };
  type Line = { start: boolean; pending: Token | null };
  const block: Line = { start: true, pending: null };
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
    } else if (!BLANK.test(token.text)) {
      Object.assign(line, { start: false, pending: null });
    } else if (line.start || line.pending) {
      set(token, '');
    } else {
      set(token, ' ');
      line.pending = token;
    }
  }
  set(nested?.pending ?? null, '');
  set(block.pending, '');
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
      if (DROPPED_TAGS.has(tag)) return [];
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
      return inline(children, [
        ...marks,
        { type: 'inline', attrs: { tag, attributes, key } },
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
  ): JSONContent => {
    const content = inline(nodes, []);
    const collapsed = collapseWhitespace(content, attrs);
    if (collapsed === content) return { type, attrs, content };
    const source = { html: inlineHtml(collapsed, false), content };
    return { type, attrs: { ...attrs, source }, content: collapsed };
  };

  const blocks = (parent: Node): JSONContent[] => {
    const out: JSONContent[] = [];
    let run: Node[] = [];
    const flush = () => {
      if (run.some(hasContent)) {
        out.push(textblock('paragraph', { tag: null, attributes: {} }, run));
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
        flush();
        const converted = block(child as Element);
        if (converted) out.push(converted);
      } else {
        run.push(child);
      }
    }
    flush();
    return out;
  };

  const block = (element: Element): JSONContent | null => {
    const tag = element.localName;
    const attributes = attrs(element);
    if (DROPPED_TAGS.has(tag)) return null;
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
  if (!/<html[\s>]/i.test(html)) return { type: 'doc', content: body };
  return {
    type: 'doc',
    content: [
      {
        type: 'head',
        attrs: {
          doctype: /^\s*(<!doctype[^<>]*>)/i.exec(html)?.[1] ?? '',
          html: attrs(dom.documentElement),
          attributes: attrs(dom.head),
          body: attrs(dom.body),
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

const attributesHtml = (attributes: unknown) =>
  Object.entries(safeAttributes(attributes))
    .map(([name, value]) => ` ${name}="${escapeHtml(String(value))}"`)
    .join('');

const elementHtml = (tag: unknown, attributes: unknown, content: string) => {
  if (!isSafeTag(tag)) return '';
  return VOID_TAGS.has(tag)
    ? `<${tag}${attributesHtml(attributes)}/>`
    : `<${tag}${attributesHtml(attributes)}>${content}</${tag}>`;
};

const commentHtml = (data: unknown) =>
  `<!--${String(data ?? '').replace(/--!?>/g, '')}-->`;

function inlineHtml(nodes: JSONContent[] | undefined, raw: boolean) {
  let out = '';
  let open: { tag: string; key: string }[] = [];
  const close = (keep: number) => {
    for (let index = open.length - 1; index >= keep; index--) {
      out += `</${open[index].tag}>`;
    }
  };
  for (const node of nodes ?? []) {
    const marks = (node.type === 'text' ? (node.marks ?? []) : [])
      .filter((mark) => mark.type === 'inline' && isSafeTag(mark.attrs?.tag))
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
      const text = node.text ?? '';
      out += raw ? text.replace(/<\/(?=style)/gi, '<\\/') : escapeHtml(text);
    } else if (node.type === 'comment') {
      out += commentHtml(node.attrs?.data);
    } else if (node.type === 'hardBreak') {
      out += elementHtml('br', node.attrs?.attributes, '');
    } else if (node.type === 'inlineElement') {
      out += elementHtml(node.attrs?.tag, node.attrs?.attributes, '');
    } else if (node.type === 'inlineContainer') {
      const content = inlineHtml(node.content, raw);
      out += elementHtml(node.attrs?.tag, node.attrs?.attributes, content);
    }
  }
  close(0);
  return out;
}

// An untouched block is written back with the whitespace it was imported with.
function textblockHtml(node: JSONContent, raw: boolean) {
  const html = inlineHtml(node.content, raw);
  const source = node.attrs?.source;
  return source && source.html === html
    ? inlineHtml(source.content, raw)
    : html;
}

function blocksHtml(nodes: JSONContent[] | undefined): string {
  let out = '';
  for (const node of nodes ?? []) {
    const { tag, attributes } = node.attrs ?? {};
    if (node.type === 'element') {
      out += elementHtml(tag, attributes, blocksHtml(node.content));
    } else if (node.type === 'voidElement') {
      out += elementHtml(tag, attributes, '');
    } else if (node.type === 'heading') {
      const level = Math.min(6, Math.max(1, Number(node.attrs?.level) || 1));
      out += elementHtml(`h${level}`, attributes, textblockHtml(node, false));
    } else if (node.type === 'paragraph') {
      const content = textblockHtml(node, RAW_TEXT_TAGS.has(tag));
      out += tag == null ? content : elementHtml(tag, attributes, content);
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
  const { doctype, html, attributes, body } = first.attrs ?? {};
  const safeDoctype = /^<!doctype[^<>]*>$/i.test(doctype) ? doctype : '';
  return `${safeDoctype}<html${attributesHtml(html)}><head${attributesHtml(attributes)}>${blocksHtml(first.content)}</head><body${attributesHtml(body)}>${blocksHtml(rest)}</body></html>`;
}
