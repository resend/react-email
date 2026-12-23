import type { CSSProperties } from 'react';
import { getButtonCanvasStyles } from '../../utils/button-canvas-styles';
import { ensureBorderStyleFallback } from '../../utils/styles';
import { RESET_NODE_TYPES } from './extension';
import type { CssJs, KnownThemeComponents, PanelGroup } from './types';

export function transformToCssJs(
  styleArray: PanelGroup[],
  baseFontSize: number,
): CssJs {
  // Use prototype-less objects so attacker-supplied keys like `__proto__`,
  // `constructor`, or `prototype` are stored as plain own properties instead
  // of routing through the Object.prototype setter, which would mutate the
  // global prototype.
  const cssJS = Object.create(null) as CssJs;

  if (!Array.isArray(styleArray)) {
    return cssJS;
  }

  for (const style of styleArray) {
    for (const input of style.inputs) {
      let value = input.value;

      // If there's a unit property, append it to the value
      if (input.unit && typeof value === 'number') {
        if (input.prop === 'fontSize' && input.classReference !== 'body') {
          value = `${value / baseFontSize}em`;
        } else {
          value = `${value}${input.unit}`;
        }
      }

      if (!input.classReference) {
        continue;
      }

      if (!cssJS[input.classReference]) {
        cssJS[input.classReference] = Object.create(null);
      }

      // @ts-expect-error -- backward compatibility: 'h-padding' is a legacy prop not in KnownCssProperties
      if (input.prop === 'h-padding') {
        cssJS[input.classReference].paddingLeft = value;
        cssJS[input.classReference].paddingRight = value;

        continue;
      }

      // @ts-expect-error -- input.prop is KnownCssProperties but CssJs values are React.CSSProperties; dynamic assignment is intentional
      cssJS[input.classReference][input.prop] = value;
    }
  }

  for (const key of Object.keys(cssJS)) {
    ensureBorderStyleFallback(
      cssJS[key as keyof CssJs] as Record<string, string | number>,
    );
  }

  return cssJS;
}

export function mergeCssJs(original: CssJs, newCssJs: CssJs) {
  // Same defensive pattern as `transformToCssJs`: a prototype-less root keeps
  // a hostile `__proto__` key in the input from triggering the
  // Object.prototype setter during assignment.
  const merged = Object.assign(Object.create(null), original) as CssJs;

  for (const key in newCssJs) {
    const keyType = key as keyof CssJs;

    if (
      Object.hasOwn(merged, key) &&
      typeof merged[keyType] === 'object' &&
      !Array.isArray(merged[keyType])
    ) {
      merged[keyType] = Object.assign(
        Object.create(null),
        merged[keyType],
        newCssJs[keyType],
      );
    } else {
      merged[keyType] = newCssJs[keyType];
    }
  }

  return merged;
}

export const HR_BASE_STYLES: CSSProperties = {
  width: '100%',
  border: 'none',
  borderColor: 'transparent',
  borderTop: '1px solid #eaeaea',
};

export function injectThemeCss(
  styles: CssJs,
  options: { styleId?: string; scopeSelector?: string } = {},
) {
  const container =
    options.scopeSelector ?? '.tiptap-extended .tiptap.ProseMirror';
  const prefix = '.node-';
  const styleId = options.styleId ?? 'tiptap-extended-theme-css';
  const getNodeSelector = (classReference: string) =>
    `${container} ${prefix}${classReference}`;
  const outsideList = ':not(:where(.node-list *))';
  const getSelectors = (classReference: KnownThemeComponents) => {
    switch (classReference) {
      case 'body':
        return [container];
      case 'reset':
        return [];
      case 'list':
        return [
          `${getNodeSelector('list')}${outsideList}`,
          `${getNodeSelector('bulletList')}${outsideList}`,
          `${getNodeSelector('orderedList')}${outsideList}`,
        ];
      case 'paragraph':
        return [`${getNodeSelector('paragraph')}${outsideList}`];
      case 'bulletList':
        return [getNodeSelector('bulletList')];
      case 'orderedList':
        return [getNodeSelector('orderedList')];
      case 'nestedList':
        return [
          getNodeSelector('nestedList'),
          `${container} .node-list .node-list`,
          `${container} .node-bulletList .node-bulletList`,
          `${container} .node-bulletList .node-orderedList`,
          `${container} .node-orderedList .node-bulletList`,
          `${container} .node-orderedList .node-orderedList`,
        ];
      case 'listParagraph':
        return [`${container} .node-list .node-paragraph`];
      default:
        return [getNodeSelector(classReference)];
    }
  };
  const resetStyles = styles.reset ?? {};
  const stylesWithBase = {
    ...styles,
    hr: { ...HR_BASE_STYLES, ...styles.hr },
  };

  const css = Object.entries(stylesWithBase).reduce((acc, [key, value]) => {
    const classReference = key as KnownThemeComponents;
    const selectors = getSelectors(classReference);
    if (selectors.length === 0) {
      return acc;
    }

    const themedStyles = RESET_NODE_TYPES.has(classReference)
      ? { ...resetStyles, ...value }
      : value;
    const resolvedStyles =
      classReference === 'button'
        ? getButtonCanvasStyles(themedStyles, { isBase: true })
        : themedStyles;

    const cssString = Object.entries(resolvedStyles).reduce(
      (acc, [prop, val]) => {
        const normalizeProp = prop.replace(/([A-Z])/g, '-$1').toLowerCase();

        if (val === undefined) {
          return acc;
        }

        return `${acc}${normalizeProp}:${val};`;
      },
      '',
    );

    return `${acc}${selectors.join(',')}{${cssString}}`;
  }, '');

  let styleTag = document.getElementById(styleId) as HTMLStyleElement;

  if (!styleTag) {
    styleTag = document.createElement('style');
    styleTag.textContent = css;
    styleTag.id = styleId;

    document.head.appendChild(styleTag);

    return;
  }

  styleTag.textContent = css;
}

export function injectGlobalPlainCss(
  css?: string | null,
  options: { styleId?: string; scopeSelector?: string } = {},
) {
  const styleId = options.styleId ?? 'global-editor-style';
  const container = options.scopeSelector ?? '.tiptap-extended .ProseMirror';
  let styleElement = document.getElementById(styleId);

  if (!css) {
    if (styleElement) {
      styleElement.textContent = '';
    }
    return;
  }

  if (!styleElement) {
    styleElement = document.createElement('style');
    styleElement.id = styleId;
    document.head.appendChild(styleElement);
  }

  const { hoisted, scoped } = splitTopLevelAtRules(css);
  // Remove CSS within @media (prefers-color-scheme: dark) blocks
  const cleanedCSS = scoped
    .replace(
      /@media\s?\(prefers-color-scheme:\s?dark\)\s?{([\s\S]+?})\s*}/g,
      '',
    )
    .trim();

  const scopedCss = cleanedCSS ? `:where(${container}) { ${cleanedCSS} }` : '';
  styleElement.textContent = hoisted
    ? `${hoisted}\n${scopedCss}`.trim()
    : scopedCss;
}

const HOISTED_AT_RULES = new Set([
  'charset',
  'import',
  'font-face',
  'keyframes',
  '-webkit-keyframes',
  'property',
  'counter-style',
  'font-feature-values',
  'font-palette-values',
  'namespace',
]);

function skipString(css: string, start: number): number {
  const quote = css[start];
  let i = start + 1;
  while (i < css.length && css[i] !== quote) {
    i += css[i] === '\\' ? 2 : 1;
  }
  return i + 1;
}

function endOfAtRule(css: string, start: number): number | null {
  let depth = 0;
  let parens = 0;
  let i = start;
  while (i < css.length) {
    const char = css[i];
    if (char === '\\') {
      i += 2;
      continue;
    }
    if (char === '"' || char === "'") {
      i = skipString(css, i);
      continue;
    }
    if (char === '/' && css[i + 1] === '*') {
      const close = css.indexOf('*/', i + 2);
      i = close === -1 ? css.length : close + 2;
      continue;
    }
    if (char === '(') {
      parens++;
    } else if (char === ')') {
      parens = Math.max(0, parens - 1);
    } else if (parens > 0) {
      i++;
      continue;
    }
    if (char === ';' && depth === 0) {
      return i + 1;
    }
    if (char === '{') {
      depth++;
    } else if (char === '}') {
      depth--;
      if (depth === 0) {
        return i + 1;
      }
    }
    i++;
  }
  return null;
}

export function splitTopLevelAtRules(css: string): {
  hoisted: string;
  scoped: string;
} {
  const hoisted: string[] = [];
  let scoped = '';
  let depth = 0;
  let i = 0;
  let chunkStart = 0;
  let canImport = true;

  while (i < css.length) {
    const char = css[i];
    if (char === '\\') {
      i += 2;
      continue;
    }
    if (char === '"' || char === "'") {
      i = skipString(css, i);
      continue;
    }
    if (char === '/' && css[i + 1] === '*') {
      const close = css.indexOf('*/', i + 2);
      i = close === -1 ? css.length : close + 2;
      continue;
    }
    if (char === '{') {
      depth++;
    } else if (char === '}') {
      depth--;
    } else if (char === '@' && depth === 0) {
      const name = /^@([-\w]+)/.exec(css.slice(i))?.[1]?.toLowerCase();
      const end = endOfAtRule(css, i);
      if (end === null) {
        break;
      }
      if (
        name &&
        HOISTED_AT_RULES.has(name) &&
        (name !== 'import' || canImport)
      ) {
        scoped += css.slice(chunkStart, i);
        hoisted.push(css.slice(i, end).trim());
        chunkStart = end;
      } else if (name !== 'layer' || css[end - 1] !== ';') {
        canImport = false;
      }
      i = end;
      continue;
    }
    if (char.trim()) {
      canImport = false;
    }
    i++;
  }
  scoped += css.slice(chunkStart);

  return { hoisted: hoisted.join('\n'), scoped };
}
