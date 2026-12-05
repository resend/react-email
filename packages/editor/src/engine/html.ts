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
const RAW_SOURCE_TAGS = set(
  'iframe noembed noframes plaintext script style textarea title xmp',
);
const URL_ATTRIBUTES = set('href src action formaction xlink:href background');

const ELEMENT = 1;
const TEXT = 3;
const COMMENT = 8;

const TAG_NAME = /^[a-z][a-z0-9:_.-]*$/i;

export const isSafeTag = (tag: unknown): tag is string =>
  typeof tag === 'string' &&
  TAG_NAME.test(tag) &&
  !DROPPED_TAGS.has(tag.toLowerCase().replace(/^.*:/, ''));

// Yjs compares the attrs of a mark shallowly, so a mark carries its attributes
// as one JSON string. Documents written before that carry an object.
export const attributeBag = (attributes: unknown): Attributes => {
  if (typeof attributes !== 'string') {
    return (attributes as Attributes | null) ?? {};
  }
  try {
    const parsed: unknown = JSON.parse(attributes);
    return parsed && typeof parsed === 'object' ? (parsed as Attributes) : {};
  } catch {
    return {};
  }
};

const ESC = '\u001b';
const plain = (text: string) => text.replaceAll(ESC, '');

const isHijack = (tag: unknown, attributes: unknown) => {
  const name = String(tag).toLowerCase().replace(/^.*:/, '');
  const values = (attribute: string) =>
    Object.entries(attributeBag(attributes))
      .filter(([key]) => key.toLowerCase() === attribute)
      .map(([, value]) => plain(String(value)).trim().toLowerCase());
  if (name === 'meta') return values('http-equiv').includes('refresh');
  if (name === 'base') return values('href').length > 0;
  if (name === 'use') {
    return [...values('href'), ...values('xlink:href')].some((value) =>
      /^data:/.test(value.replace(/[^!-\uffff]/g, '')),
    );
  }
  if (name !== 'animate' && name !== 'set') return false;
  const targets = values('attributename');
  return !targets.length || targets.some((target) => /(^|:)href$/.test(target));
};

// Browsers ignore whitespace and control characters in a URL scheme.
export const safeAttributes = (attributes: unknown): Attributes =>
  Object.fromEntries(
    Object.entries(attributeBag(attributes)).filter(
      ([name, value]) =>
        /^[^\s"'<>/=]+$/.test(name) &&
        !name.includes(ESC) &&
        !/^on/i.test(name) &&
        !(
          URL_ATTRIBUTES.has(name.toLowerCase()) &&
          /^javascript:/i.test(String(value).replace(/[^!-\uffff]/g, ''))
        ),
    ),
  );

// Reads the tags and attribute names the source is written with, skipping
// comments, attribute values and the content of raw text elements.
function scanSource(html: string) {
  const tags = new Set<string>();
  const names: string[] = [];
  const open = /<!--|<(\/?[a-zA-Z][^\s/>]*)/g;
  const attribute = /[\s/]*([^\s/>=]+)(\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]*))?/y;
  for (let tag = open.exec(html); tag; tag = open.exec(html)) {
    if (!tag[1]) {
      const end = html.indexOf('-->', tag.index + 2);
      if (end < 0) break;
      open.lastIndex = end + 3;
      continue;
    }
    const name = tag[1].toLowerCase();
    tags.add(name);
    let at = open.lastIndex;
    attribute.lastIndex = at;
    for (
      let match = attribute.exec(html);
      match;
      match = attribute.exec(html)
    ) {
      if (match[2]) names.push(match[1]);
      at = attribute.lastIndex;
    }
    if (RAW_SOURCE_TAGS.has(name)) {
      const close = new RegExp(`</${name}`, 'gi');
      close.lastIndex = at;
      const end = close.exec(html);
      if (!end) break;
      at = end.index;
    }
    open.lastIndex = at;
  }
  return { tags, names };
}

// The DOM lowercases attribute names, React does not (cellPadding), so the
// original spelling is recovered from the source.
// Spellings are paired with the elements carrying the attribute in document
// order, and shared by the whole document when the two counts disagree.
function attributeNameCase(source: string[], dom: Document) {
  const spellings = new Map<string, string[]>();
  for (const name of source) {
    const key = name.toLowerCase();
    const list = spellings.get(key);
    if (list) list.push(name);
    else spellings.set(key, [name]);
  }
  const mixed = new Map<string, string>();
  for (const [key, list] of spellings) {
    const name = list.findLast((spelling) => spelling !== key);
    if (name) mixed.set(key, name);
  }
  const names = new WeakMap<Element, Map<string, string>>();
  if (mixed.size) {
    const owners = new Map<string, Element[]>();
    for (const element of Array.from(dom.querySelectorAll('*'))) {
      for (const { name } of Array.from(element.attributes)) {
        if (!mixed.has(name)) continue;
        const list = owners.get(name);
        if (list) list.push(element);
        else owners.set(name, [element]);
      }
    }
    for (const [key, elements] of owners) {
      const list = spellings.get(key) ?? [];
      if (elements.length !== list.length) continue;
      elements.forEach((element, index) => {
        const own = names.get(element) ?? new Map<string, string>();
        own.set(key, list[index]);
        names.set(element, own);
      });
    }
  }
  return (element: Element, name: string) =>
    names.get(element)?.get(name) ?? mixed.get(name) ?? name;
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

const BOGUS = /^(\[[^[\]<>]*\]|\?[^<>]*)$/;

function bogusComments(html: string) {
  const bogus = new Set<string>();
  const written = new Set<string>();
  let closable = true;
  for (let at = html.indexOf('<'); at !== -1; at = html.indexOf('<', at)) {
    const mark = html[at + 1];
    if (mark !== '!' && mark !== '?') {
      at += 1;
      continue;
    }
    const comment = html.startsWith('<!--', at);
    const close = closable && comment ? html.indexOf('-->', at + 4) : -1;
    if (close !== -1) {
      written.add(html.slice(at + 4, close));
      at = close + 3;
      continue;
    }
    if (comment) closable = false;
    const end = html.indexOf('>', at + 2);
    if (end === -1) break;
    const data = html.slice(at + 2, end);
    bogus.add(mark === '?' ? `?${data}` : data);
    at = end + 1;
  }
  return (data: string): { data: string; bogus?: true } =>
    BOGUS.test(data) && bogus.has(data) && !written.has(data)
      ? { data, bogus: true }
      : { data };
}

const BLANK = /^[ \t\n\r\f]*$/;
const PREFORMATTED = /white-space:\s*(pre|break-spaces)/i;
const OWN_LINES =
  /display:\s*(inline-block|block|inline-flex|flex|inline-table|table)/i;
const styleOf = (bag?: Record<string, any>) =>
  String(attributeBag(bag?.attributes).style ?? '');

function perObject<T>(compute: (bag?: Record<string, any>) => T) {
  const cache = new WeakMap<object, T>();
  return (bag?: Record<string, any>): T => {
    if (!bag || typeof bag !== 'object') return compute(bag);
    if (!cache.has(bag)) cache.set(bag, compute(bag));
    return cache.get(bag) as T;
  };
}

function interner() {
  const ids = new Map<string, number>();
  return perObject((bag) => {
    const json = typeof bag === 'string' ? bag : JSON.stringify(bag);
    if (!ids.has(json)) ids.set(json, ids.size);
    return ids.get(json) as number;
  });
}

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
  const clone = (nodes: JSONContent[]): JSONContent[] =>
    nodes.map((node) =>
      node.content ? { ...node, content: clone(node.content) } : { ...node },
    );
  const content = clone(original);
  const tokens: Token[] = [];
  const ownLines = perObject((bag) => OWN_LINES.test(styleOf(bag)));
  const preformatted = perObject((bag) => PREFORMATTED.test(styleOf(bag)));
  const id = interner();
  // Inline-block elements lay their text out on lines of their own.
  const walk = (nodes: JSONContent[], outer: string, keep: boolean) => {
    for (const node of nodes) {
      const context =
        outer +
        (node.marks ?? [])
          .filter((mark) => ownLines(mark.attrs))
          .map((mark) => `@${id(mark.attrs)}`)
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

const pristine = <T extends Node, K extends keyof T>(node: T, key: K): T[K] =>
  Reflect.get(Object.getPrototypeOf(node), key, node);

function unclobber(dom: Document) {
  for (const form of Array.from(dom.querySelectorAll('form'))) {
    const twin = dom.createElementNS(null, 'form');
    for (const attribute of Array.from(pristine(form, 'attributes'))) {
      twin.setAttributeNode(attribute.cloneNode() as Attr);
    }
    twin.append(...Array.from(pristine(form, 'childNodes')));
    pristine(form, 'parentNode')?.replaceChild(twin, form);
  }
  for (const element of Array.from(dom.querySelectorAll('*'))) {
    if (!TAG_NAME.test(element.localName)) {
      element.replaceWith(...Array.from(element.childNodes));
    }
  }
  return dom;
}

const LEADING_NEWLINE_TAGS = set('pre textarea listing');
const keepsNewline = new WeakMap<(html: string) => Document, boolean>();

function dropLeadingNewlines(dom: Document, parse: (html: string) => Document) {
  if (!keepsNewline.has(parse)) {
    const probe = parse('<pre>\n</pre>').querySelector('pre');
    keepsNewline.set(parse, probe?.textContent === '\n');
  }
  if (!keepsNewline.get(parse)) return;
  for (const element of Array.from(
    dom.querySelectorAll(Array.from(LEADING_NEWLINE_TAGS).join()),
  )) {
    const first = element.firstChild;
    if (first?.nodeType === TEXT && (first as Text).data.startsWith('\n')) {
      (first as Text).data = (first as Text).data.slice(1);
    }
  }
}

const OPTIONAL_TAGS = ['head', '/head', 'body', '/body'];

export function htmlToJson(html: string, parse = parseWithDom): JSONContent {
  const dom = unclobber(parse(html));
  dropLeadingNewlines(dom, parse);
  const source = scanSource(html);
  const nameCase = attributeNameCase(source.names, dom);
  const commentAttrs = bogusComments(html);
  const inlineCache = new WeakMap<Node, boolean>();
  const textOnlyCache = new WeakMap<Node, boolean>();

  const attrs = (element: Element): Attributes =>
    Object.fromEntries(
      Array.from(element.attributes, (attribute) => [
        nameCase(element, attribute.name),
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

  const isTextOnly = (element: Element): boolean => {
    let result = textOnlyCache.get(element);
    if (result === undefined) {
      const children = Array.from(element.childNodes);
      result =
        children.length > 0 &&
        children.every(
          (node) =>
            node.nodeType === TEXT ||
            (node.nodeType === ELEMENT &&
              INLINE_TAGS.has((node as Element).localName) &&
              isTextOnly(node as Element)),
        );
      textOnlyCache.set(element, result);
    }
    return result;
  };

  const inline = (
    nodes: Node[],
    marks: NonNullable<JSONContent['marks']>,
    taken = new Map<string, Set<number>>(),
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
        return [{ type: 'comment', attrs: commentAttrs(data), ...marked }];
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
      const keys = taken.get(previous) ?? new Set<number>();
      taken.set(previous, keys);
      while (keys.has(key)) key++;
      keys.add(key);
      const content = inline(
        children,
        [
          ...marks,
          {
            type: 'inline',
            attrs: {
              tag,
              attributes: JSON.stringify(attributes),
              key,
              depth: marks.length,
            },
          },
        ],
        taken,
      );
      keys.delete(key);
      return content;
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
            out.push({
              type: 'commentBlock',
              attrs: { ...commentAttrs(data), space: '' },
            });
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
    const level = /^h([1-6])$/.exec(tag);
    if (
      children.every(isInline) &&
      (children.some(hasContent) || tag === 'p' || level)
    ) {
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

  const comments = (nodes: Node[], from: Node | null, to: Node | null) =>
    nodes
      .slice(
        from ? nodes.indexOf(from) + 1 : 0,
        to ? nodes.indexOf(to) : undefined,
      )
      .filter((node) => node.nodeType === COMMENT)
      .map((node) => commentAttrs((node as Comment).data))
      .map((comment) => (comment.bogus ? comment : comment.data));
  const top = Array.from(dom.childNodes);
  const root = Array.from(dom.documentElement.childNodes);
  const fragment =
    !source.tags.has('html') &&
    !source.tags.has('head') &&
    !dom.head.attributes.length &&
    !dom.body.attributes.length;
  // A parser puts a comment that precedes any content above <html>.
  const outer = (data: ReturnType<typeof comments>): JSONContent[] =>
    fragment
      ? data.map((data) => ({
          type: 'commentBlock',
          attrs: { ...(typeof data === 'string' ? { data } : data), space: '' },
        }))
      : [];
  const body = [
    ...outer([
      ...comments(top, dom.doctype, dom.documentElement),
      ...comments(root, null, dom.head),
    ]),
    ...(fragment ? blocks(dom.head) : []),
    ...outer(comments(root, dom.head, dom.body)),
    ...blocks(dom.body),
    ...outer([
      ...comments(root, dom.body, null),
      ...comments(top, dom.documentElement, null),
    ]),
  ];
  if (!body.length) {
    body.push({ type: 'paragraph', attrs: { tag: 'p', attributes: {} } });
  }
  if (fragment) {
    if (!dom.doctype) return { type: 'doc', content: body };
    return {
      type: 'doc',
      content: [
        {
          type: 'head',
          attrs: {
            fragment: true,
            doctype: sourceDoctype(html),
            comments: [[], [], [], [], [], comments(top, null, dom.doctype)],
          },
        },
        ...body,
      ],
    };
  }
  const omit = OPTIONAL_TAGS.filter((tag) => !source.tags.has(tag));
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
          omit,
          comments: [
            comments(top, dom.doctype, dom.documentElement),
            comments(root, null, dom.head),
            comments(root, dom.head, dom.body),
            comments(root, dom.body, null),
            comments(top, dom.documentElement, null),
            dom.doctype ? comments(top, null, dom.doctype) : [],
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
  plain(text).replace(/[&<>"']/g, (character) => ESCAPES[character]);
const escapeMarkup = (text: string) =>
  plain(text).replace(/[&<]/g, (character) => ESCAPES[character]);
const raw = plain;
type Escape = (text: string) => string;

const attributesHtml = (attributes: unknown) =>
  Object.entries(safeAttributes(attributes))
    .map(([name, value]) => ` ${name}="${escapeHtml(String(value))}"`)
    .join('');

// A parser that reads an element as raw text ends it at its first end tag.
// Under svg or math it may be an ordinary element instead, whose children keep
// their end tags, so only the text and comments written there are guarded.
const rawWithin = (within: string[], tag: unknown) =>
  isSafeTag(tag) && RAW_CONTENT_TAGS.has(tag.toLowerCase())
    ? [...within, tag.toLowerCase()]
    : within;
const guard = (text: string, within: string[]) =>
  within.length
    ? text.replace(new RegExp(`</(?=${within.join('|')})`, 'gi'), '<\\/')
    : text;

const elementHtml = (
  tag: unknown,
  attributes: unknown,
  content: string,
  foreign = false,
) => {
  if (!isSafeTag(tag) || isHijack(tag, attributes)) return '';
  if (VOID_TAGS.has(tag)) return `<${tag}${attributesHtml(attributes)}/>`;
  const inner = foreign ? content : guard(content, rawWithin([], tag));
  const lead =
    LEADING_NEWLINE_TAGS.has(tag.toLowerCase()) && inner.startsWith('\n')
      ? '\n'
      : '';
  return `<${tag}${attributesHtml(attributes)}>${lead}${inner}</${tag}>`;
};

// A space is inserted rather than the terminator removed, so none can re-form.
const commentHtml = (comment: unknown) => {
  const { data, bogus } =
    comment && typeof comment === 'object'
      ? (comment as { data?: unknown; bogus?: unknown })
      : { data: comment, bogus: false };
  const text = plain(String(data ?? ''));
  return bogus === true && BOGUS.test(text)
    ? `<${text[0] === '?' ? '' : '!'}${text}>`
    : `<!--${text.replace(/(^-?|--!?)>/g, '$1 >')}-->`;
};

function inlineHtml(
  nodes: JSONContent[] | undefined,
  encode: Escape,
  within: string[] = [],
  foreign = false,
) {
  let out = '';
  let open: { tag: string; key: string }[] = [];
  const id = interner();
  const keyOf = perObject(
    (attrs) =>
      `${JSON.stringify({ ...attrs, attributes: undefined })}@${id(attrs?.attributes)}`,
  );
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
        key: keyOf(mark.attrs),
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
      out += guard(encode(node.text ?? ''), within);
    } else if (node.type === 'comment') {
      out += guard(commentHtml(node.attrs), within);
    } else if (node.type === 'hardBreak') {
      out += elementHtml('br', node.attrs?.attributes, '');
    } else if (node.type === 'inlineElement') {
      out += elementHtml(node.attrs?.tag, node.attrs?.attributes, '');
    } else if (node.type === 'inlineContainer') {
      const { tag, attributes } = node.attrs ?? {};
      const content = inlineHtml(
        node.content,
        encode,
        rawWithin(within, tag),
        foreign,
      );
      out += elementHtml(tag, attributes, content, foreign);
    }
  }
  close(0);
  return out;
}

// An untouched block is written back with the whitespace it was imported with.
function textblockHtml(
  node: JSONContent,
  encode: Escape,
  within: string[],
  foreign: boolean,
) {
  const source = node.attrs?.source;
  const untouched =
    source && source.html === inlineHtml(node.content, escapeHtml);
  return inlineHtml(
    untouched ? source.content : node.content,
    encode,
    within,
    foreign,
  );
}

function blocksHtml(
  nodes: JSONContent[] | undefined,
  markup = '',
  within: string[] = [],
): string {
  let out = '';
  const foreign = markup === 'foreign';
  for (const node of nodes ?? []) {
    const { tag, attributes } = node.attrs ?? {};
    if (node.type === 'element') {
      const name = String(tag).toLowerCase();
      const inside =
        foreign || name === 'svg' || name === 'math'
          ? 'foreign'
          : markup || (name === 'select' ? 'select' : '');
      out += elementHtml(
        tag,
        attributes,
        blocksHtml(node.content, inside, rawWithin(within, tag)),
        inside === 'foreign',
      );
    } else if (node.type === 'voidElement') {
      out += elementHtml(tag, attributes, '');
    } else if (node.type === 'heading') {
      const level = Math.min(6, Math.max(1, Number(node.attrs?.level) || 1));
      out += elementHtml(
        `h${level}`,
        attributes,
        textblockHtml(node, escapeHtml, within, foreign),
        foreign,
      );
    } else if (node.type === 'paragraph') {
      const encode = !RAW_TEXT_TAGS.has(tag)
        ? escapeHtml
        : markup
          ? escapeMarkup
          : raw;
      const content = textblockHtml(
        node,
        encode,
        rawWithin(within, tag),
        foreign,
      );
      out += !tag ? content : elementHtml(tag, attributes, content, foreign);
    } else if (node.type === 'commentBlock') {
      const { data, space } = node.attrs ?? {};
      out +=
        data == null
          ? String(space ?? '').replace(/\S/g, '')
          : guard(commentHtml(node.attrs), within);
    }
  }
  return out;
}

export function jsonToHtml(doc: JSONContent): string {
  const [first, ...rest] = doc.content ?? [];
  if (first?.type !== 'head') return blocksHtml(doc.content);
  const { doctype, html, attributes, body, comments, omit, fragment } =
    first.attrs ?? {};
  const safeDoctype =
    /^<!doctype[^<>]*>$/i.test(doctype) && !doctype.includes(ESC)
      ? doctype
      : '';
  const outer = (slot: number) =>
    (Array.isArray(comments?.[slot]) ? comments[slot] : [])
      .map(commentHtml)
      .join('');
  if (fragment === true) {
    return `${outer(5)}${safeDoctype}${blocksHtml(rest)}`;
  }
  const omitted = new Set(Array.isArray(omit) ? omit : []);
  const tag = (name: string, attributes = '') =>
    omitted.has(name) && !attributes ? '' : `<${name}${attributes}>`;
  return `${outer(5)}${safeDoctype}${outer(0)}<html${attributesHtml(html)}>${outer(1)}${tag('head', attributesHtml(attributes))}${blocksHtml(first.content)}${tag('/head')}${outer(2)}${tag('body', attributesHtml(body))}${blocksHtml(rest)}${tag('/body')}${outer(3)}</html>${outer(4)}`;
}
