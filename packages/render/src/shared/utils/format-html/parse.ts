import { getDisplay } from './display';

export type NodeKind =
  | 'root'
  | 'element'
  | 'text'
  | 'comment'
  | 'docType'
  | 'ieConditionalComment'
  | 'ieConditionalStartComment'
  | 'ieConditionalEndComment';

export interface Attribute {
  name: string;
  value: string | null;
}

export class HtmlNode {
  parent: HtmlNode | undefined = undefined;
  prev: HtmlNode | undefined = undefined;
  next: HtmlNode | undefined = undefined;
  children: HtmlNode[] | undefined = undefined;
  name = '';
  rawName = '';
  fullName = '';
  attributes: Attribute[] = [];
  value = '';
  condition = '';
  display = 'inline';
  openEnd = 0;
  closeStart = -1;
  isComplete = true;
  isVoid = false;
  isSelfClosing: boolean;
  isWhitespaceSensitive = false;
  isPreformatted = false;
  hasLeadingSpaces = false;
  hasTrailingSpaces = false;
  hasDanglingSpaces = false;
  isLeadingSpaceSensitive = false;
  isTrailingSpaceSensitive = false;

  constructor(
    public kind: NodeKind,
    public start: number,
    public end: number,
  ) {
    this.isSelfClosing =
      kind !== 'root' && kind !== 'element' && kind !== 'ieConditionalComment';
  }

  get firstChild() {
    return this.children?.[0];
  }

  get lastChild() {
    return this.children?.[this.children.length - 1];
  }
}

export class UnsupportedHtmlError extends Error {}

class MalformedHtmlError extends Error {}

const voidElements = new Set(
  'area base br col embed hr img input link meta param source track wbr'.split(
    ' ',
  ),
);

const unsupportedElements = new Set(
  'foreignobject iframe listing math plaintext script template textarea xmp'.split(
    ' ',
  ),
);

const closedByParentElements = new Set(
  'dd li optgroup option p rb rp rt rtc tbody td tfoot th tr'.split(' '),
);

const closedByChildElements: Record<string, Set<string>> = Object.fromEntries(
  Object.entries({
    dd: 'dd dt',
    dt: 'dd dt',
    li: 'li',
    optgroup: 'optgroup',
    option: 'optgroup option',
    p: 'address article aside blockquote div dl fieldset footer form h1 h2 h3 h4 h5 h6 header hgroup hr main nav ol p pre section table ul',
    rb: 'rb rp rt rtc',
    rp: 'rb rp rt rtc',
    rt: 'rb rp rt rtc',
    rtc: 'rb rp rtc',
    tbody: 'tbody tfoot',
    td: 'td th',
    tfoot: 'tbody',
    th: 'td th',
    thead: 'tbody tfoot',
    tr: 'tr',
  }).map(([name, children]) => [name, new Set(children.split(' '))]),
);

const elementsByCaseInsensitiveAttribute: Record<string, string[]> =
  Object.fromEntries(
    Object.entries({
      accesskey: '*',
      autocomplete: 'form input select textarea',
      autofocus: '*',
      autoplay: 'audio video',
      bgcolor: 'body table td th tr',
      cellpadding: 'table',
      cellspacing: 'table',
      charset: 'a link meta script',
      colspan: 'td th',
      contenteditable: '*',
      crossorigin: 'audio img link script video',
      datetime: 'del ins time',
      enctype: 'form',
      fetchpriority: 'img link script',
      formaction: 'button input',
      hreflang: 'a area link',
      imagesizes: 'link',
      imagesrcset: 'link',
      inputmode: '*',
      itemid: '*',
      itemprop: '*',
      itemref: '*',
      itemscope: '*',
      itemtype: '*',
      maxlength: 'input textarea',
      minlength: 'input textarea',
      novalidate: 'form',
      nowrap: 'td th',
      playsinline: 'video',
      readonly: 'input textarea',
      referrerpolicy: 'a area iframe img link script',
      rowspan: 'td th',
      spellcheck: '*',
      srcset: 'img source',
      tabindex: '*',
      usemap: 'img input object',
      valign: 'col colgroup tbody td tfoot th thead tr',
    }).map(([name, elements]) => [name, elements.split(' ')]),
  );

const elementsWithKnownAttributes = new Set(
  'a applet area audio base basefont blockquote body br button canvas caption col colgroup data del details dialog dir div dl embed fieldset font form frame frameset h1 h2 h3 h4 h5 h6 head hr html iframe img input ins isindex label legend li link map menu meta meter object ol optgroup option output p param pre progress q script select slot source style table tbody td template textarea tfoot th thead time tr track ul video'.split(
    ' ',
  ),
);

const unsupportedEntity =
  /&(?:#(?!\d{1,6};|x[\da-fA-F]{1,5};)|(?!(?:amp|apos|bull|cent|copy|deg|euro|gt|hellip|laquo|ldquo|lsaquo|lsquo|lt|mdash|middot|nbsp|ndash|pound|quot|raquo|rdquo|reg|rsaquo|rsquo|sect|shy|times|trade|yen|zwj|zwnj);)[a-zA-Z\d]*;)/;

const docType = /<!doctype\s+([^>]*[^>\s])\s*>/iy;
const openTagStart = /<([a-zA-Z][\w-]*)(?::([a-zA-Z][\w-]*))?(?=[\s/>])/y;
const attribute =
  /\s+([a-zA-Z_][\w.-]*(?::[a-zA-Z_][\w.-]*)?)(?:="([^"]*)"|='([^']*)'|(?=[\s/>]))/y;
const openTagEnd = /\s*(\/?)>/y;
const closeTag = /<\/([a-zA-Z][\w-]*)(?::([a-zA-Z][\w-]*))?\s*>/y;
const rawTextEnd = {
  style: /<\/style\s*>/iy,
  title: /<\/title\s*>/iy,
};

const ieConditionalComment = /^(\[if([^\]]*)\]>)[\s\S]*<!\s*\[endif\]$/;
const ieConditionalCommentEnd = /<!\s*\[endif\]$/;
const ieConditionalStartComment = /^\[if([^\]]*)\]><!$/;
const ieConditionalEndComment = /^<!\s*\[endif\]$/;
const unsupportedComment = /prettier-ignore|^\s*display:/;

const surrogatePair = /[\uD800-\uDBFF][\uDC00-\uDFFF]/;

const whitespace = /[\t\n\f\r ]/;

function isWhitespaceAt(text: string, index: number) {
  const code = text.charCodeAt(index);
  return code === 32 || code === 10 || code === 9 || code === 13 || code === 12;
}

function countLeadingWhitespace(text: string) {
  let count = 0;
  while (count < text.length && isWhitespaceAt(text, count)) {
    count++;
  }
  return count;
}

function countTrailingWhitespace(text: string) {
  let count = 0;
  while (count < text.length && isWhitespaceAt(text, text.length - 1 - count)) {
    count++;
  }
  return count;
}

function matchAt(pattern: RegExp, source: string, position: number) {
  pattern.lastIndex = position;
  return pattern.exec(source);
}

function getAttributeName(name: string, element: HtmlNode) {
  if (name.includes(':') || !/[A-Z]/.test(name)) {
    return name;
  }
  if (!elementsWithKnownAttributes.has(element.name)) {
    return name;
  }
  const lowercased = name.toLowerCase();
  const elements = elementsByCaseInsensitiveAttribute[lowercased];
  if (elements === undefined || element.fullName !== element.name) {
    throw new UnsupportedHtmlError();
  }
  return elements[0] === '*' || elements.includes(element.name)
    ? lowercased
    : name;
}

function resolveName(
  prefix: string | undefined,
  name: string,
  parent: HtmlNode,
): { name: string; fullName: string; isExplicit: boolean } {
  if (prefix !== undefined) {
    return { name, fullName: `${prefix}:${name}`, isExplicit: true };
  }
  const separator = parent.fullName.indexOf(':');
  const namespace =
    name.toLowerCase() === 'svg'
      ? 'svg'
      : separator === -1
        ? ''
        : parent.fullName.slice(0, separator);
  return {
    name,
    fullName: namespace ? `${namespace}:${name}` : name,
    isExplicit: false,
  };
}

function parseOpenTag(source: string, position: number, parent: HtmlNode) {
  const match = matchAt(openTagStart, source, position);
  if (match === null) {
    throw new UnsupportedHtmlError();
  }

  const prefix = match[2] === undefined ? undefined : match[1];
  const { name, fullName, isExplicit } = resolveName(
    prefix,
    match[2] ?? match[1],
    parent,
  );
  const isSvg = fullName.startsWith('svg:');
  const isPlain = fullName === name;
  if (
    prefix === 'svg' ||
    prefix === 'math' ||
    prefix === 'html' ||
    unsupportedElements.has(name.toLowerCase()) ||
    (!isSvg && !isExplicit && /[A-Z]/.test(name)) ||
    (!isPlain && (name === 'style' || name === 'title' || name === 'pre')) ||
    (!isPlain && !isSvg && !isExplicit && voidElements.has(name)) ||
    (isSvg && name === 'SVG')
  ) {
    throw new UnsupportedHtmlError();
  }
  if (closedByChildElements[parent.fullName]?.has(fullName)) {
    throw new UnsupportedHtmlError();
  }

  const element = new HtmlNode('element', position, position);
  element.name = name;
  element.fullName = fullName;
  element.rawName = isExplicit ? fullName : name;
  element.isVoid = isPlain && voidElements.has(name);
  element.isPreformatted = name === 'pre' && isPlain;
  element.isWhitespaceSensitive =
    element.isPreformatted || (name === 'style' && isPlain);
  element.display = getDisplay(element);
  element.children = [];

  let end = openTagStart.lastIndex;
  for (;;) {
    const attributeMatch = matchAt(attribute, source, end);
    if (attributeMatch === null) {
      break;
    }
    end = attribute.lastIndex;
    const value = attributeMatch[2] ?? attributeMatch[3] ?? null;
    const attributeName = getAttributeName(attributeMatch[1], element);
    if (
      (value?.includes('{{') && value.includes('<')) ||
      (attributeName === 'srcset' && (name === 'img' || name === 'source'))
    ) {
      throw new UnsupportedHtmlError();
    }
    element.attributes.push({ name: attributeName, value });
  }

  const endMatch = matchAt(openTagEnd, source, end);
  if (endMatch === null) {
    throw new UnsupportedHtmlError();
  }
  element.openEnd = openTagEnd.lastIndex;
  element.end = element.openEnd;
  if (endMatch[1] === '/') {
    element.isSelfClosing = true;
    element.closeStart = position;
  } else if (element.isVoid) {
    element.isSelfClosing = true;
  }
  return element;
}

function closeElement(stack: HtmlNode[], fullName: string) {
  const current = stack[stack.length - 1];
  if (current.fullName === fullName && current.kind === 'element') {
    return stack.pop()!;
  }
  for (let i = stack.length - 1; i > 0; i--) {
    if (stack[i].fullName === fullName) {
      throw new UnsupportedHtmlError();
    }
    if (!closedByParentElements.has(stack[i].fullName)) {
      break;
    }
  }
  throw new MalformedHtmlError();
}

function parseComment(
  source: string,
  start: number,
  end: number,
  parent: HtmlNode,
  surrogatePairStart: number,
) {
  const value = source.slice(start + 4, end - 3);
  if (value.startsWith('[if')) {
    const match = ieConditionalComment.exec(value);
    if (match !== null) {
      const node = new HtmlNode('ieConditionalComment', start, end);
      node.condition = match[2].trim().replace(/\s+/g, ' ');
      node.openEnd = start + 4 + match[1].length;
      node.closeStart = start + 4 + value.search(ieConditionalCommentEnd);
      node.parent = parent;
      if (
        (source[node.openEnd] !== '<' || value.includes('<pre')) &&
        surrogatePairStart < node.openEnd
      ) {
        throw new UnsupportedHtmlError();
      }
      try {
        parseChildren(
          source,
          node,
          node.openEnd,
          node.closeStart,
          surrogatePairStart,
        );
      } catch (error) {
        if (!(error instanceof MalformedHtmlError)) {
          throw error;
        }
        const text = new HtmlNode('text', node.openEnd, node.closeStart);
        text.value = source.slice(node.openEnd, node.closeStart);
        text.parent = node;
        node.isComplete = false;
        node.children = [text];
        finalizeChildren(node);
      }
      return node;
    }
    const startMatch = ieConditionalStartComment.exec(value);
    if (startMatch !== null) {
      const node = new HtmlNode('ieConditionalStartComment', start, end);
      node.condition = startMatch[1].trim().replace(/\s+/g, ' ');
      return node;
    }
  }
  if (ieConditionalEndComment.test(value)) {
    return new HtmlNode('ieConditionalEndComment', start, end);
  }
  if (unsupportedComment.test(value)) {
    throw new UnsupportedHtmlError();
  }
  const node = new HtmlNode('comment', start, end);
  node.value = value;
  return node;
}

function parseChildren(
  source: string,
  container: HtmlNode,
  start: number,
  end: number,
  surrogatePairStart: number,
) {
  container.children = [];
  const stack = [container];
  let position = start;

  while (position < end) {
    const parent = stack[stack.length - 1];
    let node: HtmlNode;

    if (source.charCodeAt(position) !== 60) {
      let textEnd = source.indexOf('<', position);
      if (textEnd === -1 || textEnd > end) {
        textEnd = end;
      }
      node = new HtmlNode('text', position, textEnd);
      node.value = source.slice(position, textEnd);
      position = textEnd;
    } else if (source.startsWith('<!--', position)) {
      const commentEnd = source.indexOf('-->', position + 4);
      if (commentEnd === -1 || commentEnd + 3 > end) {
        throw new UnsupportedHtmlError();
      }
      node = parseComment(
        source,
        position,
        commentEnd + 3,
        parent,
        surrogatePairStart,
      );
      position = commentEnd + 3;
    } else if (source.charCodeAt(position + 1) === 33) {
      const match = matchAt(docType, source, position);
      if (match === null || /[^\t\n\f\r ]/.test(source.slice(0, position))) {
        throw new UnsupportedHtmlError();
      }
      position = docType.lastIndex;
      node = new HtmlNode('docType', match.index, position);
      node.value = match[1];
    } else if (source.charCodeAt(position + 1) === 47) {
      const match = matchAt(closeTag, source, position);
      if (match === null) {
        throw new UnsupportedHtmlError();
      }
      const { name, fullName } = resolveName(
        match[2] === undefined ? undefined : match[1],
        match[2] ?? match[1],
        parent,
      );
      if (fullName === name && /[A-Z]/.test(name)) {
        throw new UnsupportedHtmlError();
      }
      const element = closeElement(stack, fullName);
      element.closeStart = position;
      position = closeTag.lastIndex;
      element.end = position;
      finalizeChildren(element);
      continue;
    } else {
      node = parseOpenTag(source, position, parent);
      position = node.openEnd;
    }

    if (position > end) {
      throw new UnsupportedHtmlError();
    }

    node.parent = parent;
    parent.children!.push(node);
    if (node.kind !== 'element' || node.isSelfClosing) {
      continue;
    }

    stack.push(node);
    if (
      (node.name === 'style' || node.name === 'title') &&
      node.fullName === node.name
    ) {
      const textEnd = source.indexOf('</', position);
      if (
        textEnd === -1 ||
        textEnd >= end ||
        matchAt(rawTextEnd[node.name], source, textEnd) === null ||
        (node.name === 'title' && source.indexOf('<', position) !== textEnd)
      ) {
        throw new UnsupportedHtmlError();
      }
      if (textEnd > position) {
        const text = new HtmlNode('text', position, textEnd);
        text.value = source.slice(position, textEnd);
        text.parent = node;
        node.children!.push(text);
        position = textEnd;
      }
    }
  }

  if (stack.length > 1) {
    if (container.kind === 'root') {
      throw new UnsupportedHtmlError();
    }
    while (stack.length > 1) {
      finalizeChildren(stack.pop()!);
    }
  }
  finalizeChildren(container);
}

function linkChildren(node: HtmlNode, children: HtmlNode[]) {
  node.children = children;
  for (let i = 0; i < children.length; i++) {
    children[i].prev = children[i - 1];
    children[i].next = children[i + 1];
  }
}

function extractWhitespace(node: HtmlNode, children: HtmlNode[]) {
  const kept: HtmlNode[] = [];
  let hasSpacesBefore = false;
  for (const child of children) {
    if (child.kind !== 'text') {
      child.hasLeadingSpaces = hasSpacesBefore;
      hasSpacesBefore = false;
      kept.push(child);
      continue;
    }

    const leading = countLeadingWhitespace(child.value);
    const previous = kept[kept.length - 1];
    if (leading === child.value.length) {
      if (previous) {
        previous.hasTrailingSpaces = true;
      }
      hasSpacesBefore = true;
      continue;
    }

    const trailing = countTrailingWhitespace(child.value);
    child.value = child.value.slice(leading, child.value.length - trailing);
    child.start += leading;
    child.end -= trailing;
    child.hasLeadingSpaces = leading > 0;
    child.hasTrailingSpaces = trailing > 0;
    if (leading > 0 && previous) {
      previous.hasTrailingSpaces = true;
    }
    hasSpacesBefore = trailing > 0;
    kept.push(child);
  }
  linkChildren(node, kept);
}

function isBlockLike(display: string) {
  return (
    display === 'block' ||
    display === 'list-item' ||
    display.startsWith('table')
  );
}

function isLeadingSpaceSensitive(node: HtmlNode, parent: HtmlNode) {
  if (parent.display === 'none') {
    return false;
  }
  if (parent.isPreformatted) {
    return node.prev !== undefined;
  }
  if (node.prev) {
    return !isBlockLike(node.prev.display);
  }
  return !(
    parent.kind === 'root' ||
    node.isPreformatted ||
    parent.isWhitespaceSensitive ||
    isBlockLike(parent.display) ||
    parent.display === 'inline-block'
  );
}

function isTrailingSpaceSensitive(node: HtmlNode, parent: HtmlNode) {
  if (parent.display === 'none') {
    return false;
  }
  if (parent.isPreformatted) {
    return true;
  }
  if (node.next) {
    return !isBlockLike(node.next.display);
  }
  return !(
    parent.kind === 'root' ||
    node.isPreformatted ||
    parent.isWhitespaceSensitive ||
    isBlockLike(parent.display) ||
    parent.display === 'inline-block'
  );
}

function isMergeableInlineElement(node: HtmlNode) {
  const text = node.firstChild;
  return (
    node.kind === 'element' &&
    node.attributes.length === 0 &&
    node.children!.length === 1 &&
    text!.kind === 'text' &&
    !text!.hasLeadingSpaces &&
    !text!.hasTrailingSpaces &&
    node.isLeadingSpaceSensitive &&
    !node.hasLeadingSpaces &&
    node.isTrailingSpaceSensitive &&
    !node.hasTrailingSpaces &&
    node.prev?.kind === 'text' &&
    node.next?.kind === 'text' &&
    !whitespace.test(text!.value)
  );
}

function mergeInlineElementsIntoText(node: HtmlNode, children: HtmlNode[]) {
  const merged: HtmlNode[] = [];
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    const next = children[i + 1];
    if (!isMergeableInlineElement(child)) {
      merged.push(child);
      continue;
    }
    const text = merged[merged.length - 1];
    text.value += `<${child.rawName}>${child.firstChild!.value}</${child.rawName}>${next.value}`;
    text.end = next.end;
    text.isTrailingSpaceSensitive = next.isTrailingSpaceSensitive;
    text.hasTrailingSpaces = next.hasTrailingSpaces;
    i++;
  }
  if (merged.length !== children.length) {
    linkChildren(node, merged);
  }
}

function finalizeChildren(node: HtmlNode) {
  const children = node.children!;

  for (let i = 1; i < children.length; i++) {
    if (
      children[i].kind === 'element' &&
      children[i - 1].kind === 'ieConditionalStartComment' &&
      children[i - 1].end === children[i].start &&
      startsWithAdjacentEndComment(children[i])
    ) {
      throw new UnsupportedHtmlError();
    }
  }

  const first = children[0];
  if (
    node.isPreformatted &&
    first?.kind === 'text' &&
    first.value.startsWith('\n')
  ) {
    first.value = first.value.slice(1);
    if (first.value === '') {
      children.shift();
    }
  }

  if (
    children.length === 0 ||
    (children.length === 1 &&
      children[0].kind === 'text' &&
      countLeadingWhitespace(children[0].value) === children[0].value.length)
  ) {
    node.hasDanglingSpaces =
      children.length > 0 || node.kind === 'ieConditionalComment';
    node.children = [];
    return;
  }

  if (node.isWhitespaceSensitive) {
    linkChildren(node, children);
  } else {
    extractWhitespace(node, children);
  }

  const remaining = node.children!;
  for (const child of remaining) {
    child.isLeadingSpaceSensitive = isLeadingSpaceSensitive(child, node);
    child.isTrailingSpaceSensitive = isTrailingSpaceSensitive(child, node);
  }
  for (const child of remaining) {
    child.isLeadingSpaceSensitive &&=
      child.prev === undefined || child.prev.isTrailingSpaceSensitive;
    child.isTrailingSpaceSensitive &&=
      child.next === undefined || child.next.isLeadingSpaceSensitive;
  }
  mergeInlineElementsIntoText(node, remaining);
}

function startsWithAdjacentEndComment(element: HtmlNode) {
  const child = element.firstChild;
  return (
    child?.kind === 'ieConditionalEndComment' && child.start === element.openEnd
  );
}

export function parseHtml(source: string) {
  if (
    /^(?:\uFEFF|---|\+\+\+)|\r/.test(source) ||
    unsupportedEntity.test(source) ||
    (source.includes('{{') && source.includes('\\'))
  ) {
    throw new UnsupportedHtmlError();
  }

  const surrogatePairStart = source.search(surrogatePair);
  const root = new HtmlNode('root', 0, source.length);
  try {
    parseChildren(
      source,
      root,
      0,
      source.length,
      surrogatePairStart === -1 ? source.length : surrogatePairStart,
    );
  } catch (error) {
    if (error instanceof MalformedHtmlError) {
      throw new UnsupportedHtmlError();
    }
    throw error;
  }
  return root;
}
