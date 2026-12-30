import { getStringWidth } from './get-string-width';

const printWidth = 80;
const indentation = 2;

export interface Group {
  type: 'group';
  contents: Doc;
  hasBreak: boolean;
  isBroken: boolean | undefined;
}

export type Doc =
  | string
  | Doc[]
  | Group
  | { type: 'break'; hasBreak: true }
  | { type: 'line'; kind: 'line' | 'soft' | 'hard'; hasBreak: boolean }
  | { type: 'rootSoftLine'; hasBreak: false }
  | { type: 'indent'; contents: Doc; hasBreak: boolean }
  | { type: 'softLineIfFlat'; group: Group; hasBreak: false }
  | { type: 'words'; words: string[]; hasBreak: false }
  | { type: 'lines'; lines: string[]; isLiteral: boolean; hasBreak: boolean };

export const breakParent: Doc = { type: 'break', hasBreak: true };
export const line: Doc = { type: 'line', kind: 'line', hasBreak: false };
export const softLine: Doc = { type: 'line', kind: 'soft', hasBreak: false };
export const hardLine: Doc = { type: 'line', kind: 'hard', hasBreak: true };
export const rootSoftLine: Doc = { type: 'rootSoftLine', hasBreak: false };

function hasBreak(doc: Doc): boolean {
  if (typeof doc === 'string') {
    return false;
  }
  return Array.isArray(doc) ? doc.some(hasBreak) : doc.hasBreak;
}

export function group(contents: Doc): Group {
  return {
    type: 'group',
    contents,
    hasBreak: hasBreak(contents),
    isBroken: undefined,
  };
}

export function indent(contents: Doc): Doc {
  return { type: 'indent', contents, hasBreak: hasBreak(contents) };
}

export function softLineIfFlat(previous: Group): Doc {
  return { type: 'softLineIfFlat', group: previous, hasBreak: false };
}

export function words(list: string[]): Doc {
  return { type: 'words', words: list, hasBreak: false };
}

export function lines(list: string[], isLiteral: boolean): Doc {
  return list.length === 1
    ? list[0]
    : { type: 'lines', lines: list, isLiteral, hasBreak: true };
}

function printOnOneLine(doc: Doc): string {
  if (typeof doc === 'string') {
    return doc;
  }
  if (Array.isArray(doc)) {
    let text = '';
    for (const part of doc) {
      text += printOnOneLine(part);
    }
    return text;
  }
  switch (doc.type) {
    case 'group':
    case 'indent':
      return printOnOneLine(doc.contents);
    case 'line':
      return doc.kind === 'soft' ? '' : ' ';
    case 'words':
      return doc.words.join(' ');
    case 'lines':
      return doc.lines.join(' ');
    default:
      return '';
  }
}

export function flatten(doc: Doc): Doc {
  const text = printOnOneLine(doc);
  return hasBreak(doc) ? [text, breakParent] : text;
}

export function printDoc(root: Doc) {
  const docs: Doc[] = [root];
  const levels = [0];
  const breaks = [true];
  const fitDocs: Doc[] = [];
  const fitBreaks: boolean[] = [];

  let output = '';
  let currentLine = '';
  let column = 0;

  function push(doc: Doc, level: number, isBroken: boolean) {
    docs.push(doc);
    levels.push(level);
    breaks.push(isBroken);
  }

  function startLine(level: number) {
    let end = currentLine.length;
    while (
      end > 0 &&
      (currentLine[end - 1] === ' ' || currentLine[end - 1] === '\t')
    ) {
      end--;
    }
    output += currentLine.slice(0, end);
    column = level * indentation;
    currentLine = `\n${' '.repeat(column)}`;
  }

  function fits(contents: Doc) {
    let remaining = printWidth - column;
    let rest = docs.length;
    let hasPendingSpace = false;
    fitDocs.length = 0;
    fitBreaks.length = 0;
    fitDocs.push(contents);
    fitBreaks.push(false);

    while (remaining >= 0) {
      if (fitDocs.length === 0) {
        if (rest === 0) {
          return true;
        }
        rest--;
        fitDocs.push(docs[rest]);
        fitBreaks.push(breaks[rest]);
        continue;
      }

      const doc = fitDocs.pop()!;
      const isBroken = fitBreaks.pop()!;

      if (typeof doc === 'string') {
        if (doc !== '') {
          remaining -= getStringWidth(doc) + (hasPendingSpace ? 1 : 0);
          hasPendingSpace = false;
        }
        continue;
      }
      if (Array.isArray(doc)) {
        for (let i = doc.length - 1; i >= 0; i--) {
          fitDocs.push(doc[i]);
          fitBreaks.push(isBroken);
        }
        continue;
      }

      switch (doc.type) {
        case 'group':
          fitDocs.push(doc.contents);
          fitBreaks.push(doc.hasBreak || isBroken);
          break;
        case 'indent':
          fitDocs.push(doc.contents);
          fitBreaks.push(isBroken);
          break;
        case 'line':
          if (isBroken || doc.kind === 'hard') {
            return true;
          }
          if (doc.kind === 'line') {
            hasPendingSpace = true;
          }
          break;
        case 'rootSoftLine':
          if (isBroken) {
            return true;
          }
          break;
        case 'softLineIfFlat':
          if (!doc.group.isBroken && isBroken) {
            return true;
          }
          break;
        case 'words':
          for (let i = 0; i < doc.words.length && remaining >= 0; i++) {
            if (i > 0) {
              if (isBroken) {
                return true;
              }
              hasPendingSpace = true;
            }
            if (doc.words[i] !== '') {
              remaining -=
                getStringWidth(doc.words[i]) + (hasPendingSpace ? 1 : 0);
              hasPendingSpace = false;
            }
          }
          break;
        case 'lines':
          if (doc.lines[0] !== '') {
            remaining -=
              getStringWidth(doc.lines[0]) + (hasPendingSpace ? 1 : 0);
          }
          return remaining >= 0;
      }
    }
    return false;
  }

  while (docs.length > 0) {
    const doc = docs.pop()!;
    const level = levels.pop()!;
    const isBroken = breaks.pop()!;

    if (typeof doc === 'string') {
      currentLine += doc;
      column += getStringWidth(doc);
      continue;
    }
    if (Array.isArray(doc)) {
      for (let i = doc.length - 1; i >= 0; i--) {
        push(doc[i], level, isBroken);
      }
      continue;
    }

    switch (doc.type) {
      case 'group':
        doc.isBroken = doc.hasBreak || (isBroken && !fits(doc.contents));
        push(doc.contents, level, doc.isBroken);
        break;
      case 'indent':
        push(doc.contents, level + 1, isBroken);
        break;
      case 'line':
        if (isBroken || doc.kind === 'hard') {
          startLine(level);
        } else if (doc.kind === 'line') {
          currentLine += ' ';
          column += 1;
        }
        break;
      case 'rootSoftLine':
        if (isBroken) {
          startLine(0);
        }
        break;
      case 'softLineIfFlat':
        if (!doc.group.isBroken && isBroken) {
          startLine(level);
        }
        break;
      case 'words': {
        currentLine += doc.words[0];
        column += getStringWidth(doc.words[0]);
        for (let i = 1; i < doc.words.length; i++) {
          const word = doc.words[i];
          const width = getStringWidth(word);
          if (column + width + (word === '' ? 0 : 1) <= printWidth) {
            currentLine += ' ';
            column += 1;
          } else {
            startLine(level);
          }
          currentLine += word;
          column += width;
        }
        break;
      }
      case 'lines':
        currentLine += doc.lines[0];
        for (let i = 1; i < doc.lines.length; i++) {
          if (doc.isLiteral) {
            currentLine += '\n';
            column = 0;
          } else {
            startLine(level);
          }
          currentLine += doc.lines[i];
        }
        column += getStringWidth(doc.lines[doc.lines.length - 1]);
        break;
    }
  }

  return output + currentLine;
}
