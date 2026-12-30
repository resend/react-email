import {
  breakParent,
  type Doc,
  flatten,
  type Group,
  group,
  hardLine,
  indent,
  line,
  lines,
  printDoc,
  rootSoftLine,
  softLine,
  softLineIfFlat,
  words,
} from './doc';
import {
  type Attribute,
  countTrailingWhitespace,
  type HtmlNode,
  parseHtml,
  UnsupportedHtmlError,
} from './parse';

const elementsWithBrokenChildren = new Set([
  'head',
  'html',
  'ol',
  'select',
  'ul',
]);

function isTextLike(node: HtmlNode) {
  return node.kind === 'text' || node.kind === 'comment';
}

function getDeepestLastChild(node: HtmlNode) {
  let deepest = node;
  while (deepest.lastChild) {
    deepest = deepest.lastChild;
  }
  return deepest;
}

function borrowsPreviousClosingTagEnd(node: HtmlNode) {
  return (
    node.prev !== undefined &&
    node.prev.kind !== 'docType' &&
    !isTextLike(node.prev) &&
    node.isLeadingSpaceSensitive &&
    !node.hasLeadingSpaces
  );
}

function borrowsLastChildClosingTagEnd(node: HtmlNode) {
  const { lastChild } = node;
  return (
    lastChild?.isTrailingSpaceSensitive === true &&
    !lastChild.hasTrailingSpaces &&
    !isTextLike(getDeepestLastChild(lastChild)) &&
    !node.isPreformatted
  );
}

function borrowsParentClosingTagStart(node: HtmlNode) {
  return (
    node.next === undefined &&
    !node.hasTrailingSpaces &&
    node.isTrailingSpaceSensitive &&
    isTextLike(getDeepestLastChild(node))
  );
}

function borrowsNextOpeningTagStart(node: HtmlNode) {
  return (
    node.next !== undefined &&
    !isTextLike(node.next) &&
    isTextLike(node) &&
    node.isTrailingSpaceSensitive &&
    !node.hasTrailingSpaces
  );
}

function borrowsParentOpeningTagEnd(node: HtmlNode) {
  return (
    node.prev === undefined &&
    node.isLeadingSpaceSensitive &&
    !node.hasLeadingSpaces
  );
}

function hasUnclosedLastChild(node: HtmlNode) {
  const { lastChild } = node;
  return (
    lastChild !== undefined &&
    lastChild.kind === 'element' &&
    !lastChild.isSelfClosing &&
    lastChild.closeStart === -1
  );
}

function shouldPreserveContent(node: HtmlNode) {
  if (node.kind === 'ieConditionalComment') {
    return !node.isComplete || hasUnclosedLastChild(node);
  }
  return (
    node.isPreformatted && node.children!.some((child) => child.kind !== 'text')
  );
}

function isMissingClosingTag(node: HtmlNode) {
  return (
    node.kind === 'element' &&
    !node.isSelfClosing &&
    node.closeStart === -1 &&
    shouldPreserveContent(node.parent!)
  );
}

function closingTagStartMarker(node: HtmlNode) {
  if (isMissingClosingTag(node)) {
    return '';
  }
  return node.kind === 'ieConditionalComment' ? '<!' : `</${node.rawName}`;
}

function closingTagEndMarker(node: HtmlNode) {
  if (isMissingClosingTag(node)) {
    return '';
  }
  switch (node.kind) {
    case 'ieConditionalComment':
    case 'ieConditionalEndComment':
      return '[endif]-->';
    case 'ieConditionalStartComment':
      return ']><!-->';
    case 'element':
      return node.isSelfClosing ? '/>' : '>';
    default:
      return '>';
  }
}

function openingTagStartMarker(node: HtmlNode, source: string) {
  switch (node.kind) {
    case 'ieConditionalComment':
    case 'ieConditionalStartComment':
      return `<!--[if ${node.condition}`;
    case 'ieConditionalEndComment':
      return '<!--<!';
    case 'docType':
      return source.slice(node.start, node.start + '<!doctype'.length);
    default:
      return `<${node.rawName}`;
  }
}

function openingTagEndMarker(node: HtmlNode) {
  return node.kind === 'ieConditionalComment' ? ']>' : '>';
}

function openingTagPrefix(node: HtmlNode) {
  if (borrowsParentOpeningTagEnd(node)) {
    return openingTagEndMarker(node.parent!);
  }
  return borrowsPreviousClosingTagEnd(node)
    ? closingTagEndMarker(node.prev!)
    : '';
}

function closingTagSuffix(node: HtmlNode, source: string) {
  if (borrowsParentClosingTagStart(node)) {
    return closingTagStartMarker(node.parent!);
  }
  return borrowsNextOpeningTagStart(node)
    ? openingTagStartMarker(node.next!, source)
    : '';
}

function openingTagStart(node: HtmlNode, source: string) {
  return node.prev && borrowsNextOpeningTagStart(node.prev)
    ? ''
    : openingTagPrefix(node) + openingTagStartMarker(node, source);
}

function closingTagStart(node: HtmlNode) {
  if (node.lastChild && borrowsParentClosingTagStart(node.lastChild)) {
    return '';
  }
  return (
    (borrowsLastChildClosingTagEnd(node)
      ? closingTagEndMarker(node.lastChild!)
      : '') + closingTagStartMarker(node)
  );
}

function closingTagEnd(node: HtmlNode, source: string) {
  const isBorrowed = node.next
    ? borrowsPreviousClosingTagEnd(node.next)
    : borrowsLastChildClosingTagEnd(node.parent!);
  return isBorrowed
    ? ''
    : closingTagEndMarker(node) + closingTagSuffix(node, source);
}

function closingTag(node: HtmlNode, source: string) {
  return (
    (node.isSelfClosing ? '' : closingTagStart(node)) +
    closingTagEnd(node, source)
  );
}

function printAttribute({ name, value }: Attribute): Doc {
  if (value === null) {
    return name;
  }
  const unescaped = value.includes('&')
    ? value.replaceAll('&apos;', "'").replaceAll('&quot;', '"')
    : value;
  if (name === 'class' && value !== '' && !value.includes('{{')) {
    return `class="${unescaped.trim().split(/\s+/).join(' ').replaceAll('"', '&quot;')}"`;
  }

  let quote = '"';
  if (unescaped.includes('"')) {
    const doubleQuotes = unescaped.split('"').length;
    const singleQuotes = unescaped.split("'").length;
    quote = doubleQuotes > singleQuotes ? "'" : '"';
  }
  const escaped =
    quote === '"'
      ? unescaped.replaceAll('"', '&quot;')
      : unescaped.replaceAll("'", '&apos;');
  return lines(`${name}=${quote}${escaped}${quote}`.split('\n'), true);
}

function printOpeningTag(node: HtmlNode, source: string): Doc {
  const start = openingTagStart(node, source);
  const end =
    node.isSelfClosing ||
    (node.firstChild && borrowsParentOpeningTagEnd(node.firstChild))
      ? ''
      : openingTagEndMarker(node);

  if (node.attributes.length === 0) {
    return start + (node.isSelfClosing ? ' ' : '') + end;
  }
  const attributes: Doc[] = [];
  for (const attribute of node.attributes) {
    attributes.push(line, printAttribute(attribute));
  }
  return [start, indent(attributes), (node.isSelfClosing ? ' ' : '') + end];
}

function createLineCounter(source: string) {
  const newLines: number[] = [];
  for (
    let index = source.indexOf('\n');
    index !== -1;
    index = source.indexOf('\n', index + 1)
  ) {
    newLines.push(index);
  }
  return (offset: number) => {
    let low = 0;
    let high = newLines.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (newLines[middle] < offset) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    return low;
  };
}

function printHtml(root: HtmlNode, source: string) {
  const lineOf = createLineCounter(source);

  function hasSurroundingLineBreaks(node: HtmlNode) {
    return hasLeadingLineBreak(node) && hasTrailingLineBreak(node);
  }

  function hasLeadingLineBreak(node: HtmlNode) {
    if (!node.hasLeadingSpaces) {
      return false;
    }
    if (node.prev) {
      return lineOf(node.prev.end) < lineOf(node.start);
    }
    return (
      node.parent!.kind === 'root' ||
      lineOf(node.parent!.openEnd) < lineOf(node.start)
    );
  }

  function hasTrailingLineBreak(node: HtmlNode) {
    if (!node.hasTrailingSpaces) {
      return false;
    }
    if (node.next) {
      return lineOf(node.next.start) > lineOf(node.end);
    }
    return (
      node.parent!.kind === 'root' ||
      (node.parent!.closeStart !== -1 &&
        lineOf(node.parent!.closeStart) > lineOf(node.end))
    );
  }

  function hasBlankLineAfter(node: HtmlNode) {
    return (
      node.next !== undefined && lineOf(node.end) + 1 < lineOf(node.next.start)
    );
  }

  function forcesLineBreaksAround(node: HtmlNode) {
    return (
      node.kind === 'ieConditionalComment' ||
      node.kind === 'comment' ||
      (node.kind === 'element' && node.name === 'select') ||
      hasSurroundingLineBreaks(node)
    );
  }

  function isOnItsOwnLine(node: HtmlNode) {
    return (
      forcesLineBreaksAround(node) ||
      (node.prev !== undefined &&
        (forcesLineBreaksAround(node.prev) || node.prev.fullName === 'br'))
    );
  }

  function forcesBrokenChildren(node: HtmlNode) {
    return (
      node.kind === 'element' &&
      node.children!.length > 0 &&
      (elementsWithBrokenChildren.has(node.name) ||
        (node.display.startsWith('table') && node.display !== 'table-cell'))
    );
  }

  function forcesBrokenContent(node: HtmlNode) {
    if (forcesBrokenChildren(node)) {
      return true;
    }
    const children = node.children!;
    if (
      node.kind === 'element' &&
      children.length > 0 &&
      (node.name === 'body' ||
        node.name === 'style' ||
        children.some((child) =>
          child.children?.some((grandchild) => grandchild.kind !== 'text'),
        ))
    ) {
      return true;
    }
    const child = children[0];
    return (
      children.length === 1 &&
      child.kind !== 'text' &&
      hasLeadingLineBreak(child) &&
      (!child.isTrailingSpaceSensitive || hasTrailingLineBreak(child))
    );
  }

  function lineBetween(previous: HtmlNode, next: HtmlNode): Doc {
    if (isTextLike(previous) && isTextLike(next)) {
      if (previous.isTrailingSpaceSensitive) {
        if (previous.hasTrailingSpaces) {
          return isOnItsOwnLine(next) ? hardLine : line;
        }
        return '';
      }
      return isOnItsOwnLine(next) ? hardLine : softLine;
    }
    if (
      (borrowsNextOpeningTagStart(previous) &&
        (next.firstChild !== undefined ||
          next.isSelfClosing ||
          next.attributes.length > 0)) ||
      (previous.kind === 'element' &&
        previous.isSelfClosing &&
        borrowsPreviousClosingTagEnd(next))
    ) {
      return '';
    }
    if (
      !next.isLeadingSpaceSensitive ||
      isOnItsOwnLine(next) ||
      (borrowsPreviousClosingTagEnd(next) &&
        previous.lastChild &&
        borrowsParentClosingTagStart(previous.lastChild) &&
        previous.lastChild.lastChild &&
        borrowsParentClosingTagStart(previous.lastChild.lastChild))
    ) {
      return hardLine;
    }
    return next.hasLeadingSpaces ? line : softLine;
  }

  function printChildren(node: HtmlNode, depth: number): Doc {
    const children = node.children!;
    if (forcesBrokenChildren(node)) {
      const parts: Doc[] = [breakParent];
      for (const child of children) {
        if (child.prev) {
          const separator = lineBetween(child.prev, child);
          if (separator !== '') {
            parts.push(separator);
            if (hasBlankLineAfter(child.prev)) {
              parts.push(hardLine);
            }
          }
        }
        parts.push(printNode(child, depth));
      }
      return parts;
    }

    const parts: Doc[] = [];
    let previousGroup: Group | undefined;
    for (const child of children) {
      const { prev, next } = child;
      if (isTextLike(child)) {
        if (prev && isTextLike(prev)) {
          const separator = lineBetween(prev, child);
          if (separator !== '') {
            if (hasBlankLineAfter(prev)) {
              parts.push(hardLine, hardLine);
            } else {
              parts.push(separator);
            }
          }
        }
        parts.push(printNode(child, depth));
        previousGroup = undefined;
        continue;
      }

      const outer: Doc[] = [];
      const inner: Doc[] = [printNode(child, depth)];
      const after: Doc[] = [];
      const lineBefore = prev ? lineBetween(prev, child) : '';
      const lineAfter = next ? lineBetween(child, next) : '';

      if (prev && lineBefore !== '') {
        if (hasBlankLineAfter(prev)) {
          parts.push(hardLine, hardLine);
        } else if (lineBefore === hardLine) {
          parts.push(hardLine);
        } else if (isTextLike(prev)) {
          outer.push(lineBefore);
        } else {
          outer.push(softLineIfFlat(previousGroup!));
        }
      }
      if (next && lineAfter !== '') {
        if (hasBlankLineAfter(child)) {
          if (isTextLike(next)) {
            after.push(hardLine, hardLine);
          }
        } else if (lineAfter === hardLine) {
          if (isTextLike(next)) {
            after.push(hardLine);
          }
        } else {
          inner.push(lineAfter);
        }
      }

      previousGroup = group(inner);
      outer.push(previousGroup);
      parts.push(group(outer), after);
    }
    return parts;
  }

  function printText(node: HtmlNode): Doc {
    const prefix = openingTagPrefix(node);
    const suffix = closingTagSuffix(node, source);
    const parent = node.parent!;
    if (!parent.isWhitespaceSensitive) {
      const list = node.value.split(/[\t\n\f\r ]+/);
      list[0] = prefix + list[0];
      list[list.length - 1] += suffix;
      return words(list);
    }
    if (parent.isPreformatted) {
      return lines(`${prefix}${node.value}${suffix}`.split('\n'), true);
    }
    return lines(`${prefix}${dedent(node.value)}${suffix}`.split('\n'), false);
  }

  function printPreservedContent(node: HtmlNode) {
    let start = node.openEnd;
    let end = node.closeStart;
    const { firstChild, lastChild } = node;
    if (firstChild && borrowsParentOpeningTagEnd(firstChild)) {
      start -= openingTagEndMarker(node).length;
    }
    if (lastChild && borrowsParentClosingTagStart(lastChild)) {
      end += closingTagStartMarker(node).length;
    } else if (borrowsLastChildClosingTagEnd(node)) {
      end -= closingTagEndMarker(lastChild!).length;
    }
    return lines(source.slice(start, end).split('\n'), true);
  }

  function printLineBeforeChildren(node: HtmlNode): Doc {
    const firstChild = node.firstChild!;
    if (firstChild.hasLeadingSpaces && firstChild.isLeadingSpaceSensitive) {
      return line;
    }
    return firstChild.kind === 'text' && node.isPreformatted
      ? rootSoftLine
      : softLine;
  }

  function printLineAfterChildren(node: HtmlNode, depth: number): Doc {
    const lastChild = node.lastChild!;
    const hasSpace =
      lastChild.hasTrailingSpaces && lastChild.isTrailingSpaceSensitive;
    const isClosingTagEndBorrowed = node.next
      ? borrowsPreviousClosingTagEnd(node.next)
      : borrowsLastChildClosingTagEnd(node.parent!);
    if (isClosingTagEndBorrowed) {
      return hasSpace ? ' ' : '';
    }
    if (hasSpace) {
      return line;
    }
    const endsAtClosingTagIndentation =
      (lastChild.kind === 'comment' ||
        (lastChild.kind === 'text' && node.isPreformatted)) &&
      new RegExp(`\\n[\\t ]{${2 * depth}}$`).test(lastChild.value);
    return endsAtClosingTagIndentation ? '' : softLine;
  }

  function printElement(node: HtmlNode, depth: number): Doc {
    const openingTag = group(printOpeningTag(node, source));
    if (shouldPreserveContent(node)) {
      return [
        openingTagPrefix(node),
        openingTag,
        printPreservedContent(node),
        closingTag(node, source),
        closingTagSuffix(node, source),
      ];
    }
    if (node.children!.length === 0) {
      return group([
        openingTag,
        node.hasDanglingSpaces && isDanglingSpaceSensitive(node) ? line : '',
        closingTag(node, source),
      ]);
    }
    return group([
      openingTag,
      forcesBrokenContent(node) ? breakParent : '',
      indent([printLineBeforeChildren(node), printChildren(node, depth + 1)]),
      printLineAfterChildren(node, depth),
      closingTag(node, source),
    ]);
  }

  function printNode(node: HtmlNode, depth: number): Doc {
    switch (node.kind) {
      case 'element':
        return printElement(node, depth);
      case 'ieConditionalComment':
        return flatten(printElement(node, depth));
      case 'ieConditionalStartComment':
      case 'ieConditionalEndComment':
        return openingTagStart(node, source) + closingTagEnd(node, source);
      case 'text':
        return printText(node);
      case 'docType':
        return `${openingTagStart(node, source)} ${node.value
          .replace(/^html\b/i, 'html')
          .replace(/\s+/g, ' ')}${closingTagEnd(node, source)}`;
      default:
        return [
          openingTagPrefix(node),
          lines(source.slice(node.start, node.end).split('\n'), true),
          closingTagSuffix(node, source),
        ];
    }
  }

  return printDoc([group(printChildren(root, 0)), hardLine]);
}

function isDanglingSpaceSensitive(node: HtmlNode) {
  return (
    !node.isWhitespaceSensitive &&
    !['block', 'inline-block', 'list-item'].includes(node.display) &&
    !node.display.startsWith('table')
  );
}

function dedent(text: string) {
  const trimmed = text
    .slice(0, text.length - countTrailingWhitespace(text))
    .replace(/^[\t\f\r ]*\n/, '');
  const textLines = trimmed.split('\n');
  let smallest = Number.POSITIVE_INFINITY;
  for (const textLine of textLines) {
    const indentation = textLine.search(/[^\t\f\r ]/);
    if (indentation !== -1) {
      smallest = Math.min(smallest, indentation);
    }
  }
  return smallest === Number.POSITIVE_INFINITY || smallest === 0
    ? trimmed
    : textLines.map((textLine) => textLine.slice(smallest)).join('\n');
}

export function formatHtml(source: string) {
  if (source.trim() === '') {
    return undefined;
  }
  try {
    return printHtml(parseHtml(source), source);
  } catch (error) {
    if (error instanceof UnsupportedHtmlError) {
      return undefined;
    }
    throw error;
  }
}
