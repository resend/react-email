import { ident } from 'css-tree';

const STRUCTURAL_TOKENS =
  /\\.|\/\*.*?\*\/|"[^"\\]*(?:\\.[^"\\]*)*"|'[^'\\]*(?:\\.[^'\\]*)*'|[()[\]{};]/gs;
const CLASS_SELECTORS =
  /\.(?!\d)((?:\\[0-9a-f]{1,6}\s?|\\.|[\w-]|\P{ASCII})+)/gisu;

const PARENT_MARKER_CLASS = /^(?:[a-z]+:)?(?:group|peer)(?:\/.+)?$/;

function getSelectorClasses(selector: string): string[] {
  return Array.from(selector.matchAll(CLASS_SELECTORS), (match) =>
    ident.decode(match[1]!),
  );
}

function forEachRule(
  css: string,
  callback: (selector: string, start: number, end: number) => void,
): void {
  let statementStart = 0;
  let selectorEnd = 0;
  let ruleDepth = 0;
  let parenthesesDepth = 0;

  for (const { 0: token, index } of css.matchAll(STRUCTURAL_TOKENS)) {
    if (token === '(' || token === '[') {
      parenthesesDepth++;
      continue;
    }
    if (token === ')' || token === ']') {
      parenthesesDepth--;
      continue;
    }
    if (parenthesesDepth > 0) continue;

    if (token.startsWith('/*')) {
      if (ruleDepth === 0 && css.slice(statementStart, index).trim() === '') {
        statementStart = index + token.length;
      }
      continue;
    }

    if (token === '{') {
      if (
        ruleDepth === 0 &&
        css.slice(statementStart, index).trimStart().startsWith('@')
      ) {
        statementStart = index + 1;
        continue;
      }
      if (ruleDepth === 0) selectorEnd = index;
      ruleDepth++;
    } else if (token === '}') {
      if (ruleDepth > 0) {
        ruleDepth--;
        if (ruleDepth > 0) continue;
        callback(
          css.slice(statementStart, selectorEnd),
          statementStart,
          index + 1,
        );
      }
      statementStart = index + 1;
    } else if (token === ';' && ruleDepth === 0) {
      statementStart = index + 1;
    }
  }
}

export function getClassesInCss(css: string): Set<string> {
  const classes = new Set<string>();
  forEachRule(css, (selector) => {
    for (const className of getSelectorClasses(selector)) {
      classes.add(className);
    }
  });
  return classes;
}

export function removeUnusedClassRules(
  css: string,
  isUsed: (className: string) => boolean,
): string {
  let keptCss = '';
  let keptUntil = 0;
  forEachRule(css, (selector, start, end) => {
    const classes = getSelectorClasses(selector);
    if (classes.length === 0) return;
    const owners = classes.filter((name) => !PARENT_MARKER_CLASS.test(name));
    if ((owners.length > 0 ? owners : classes).some(isUsed)) return;
    keptCss += css.slice(keptUntil, start);
    keptUntil = end;
  });
  return keptCss + css.slice(keptUntil);
}
