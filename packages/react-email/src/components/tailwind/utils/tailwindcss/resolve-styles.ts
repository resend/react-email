import {
  type CssNode,
  type Declaration,
  find,
  generate,
  List,
  type Rule,
  type StyleSheet,
  walk,
} from 'css-tree';
import type { ResolvedTailwind } from '../../../element-marker.js';
import { sanitizeStyleSheet } from '../../sanitize-stylesheet.js';
import { sanitizeClassName } from '../compatibility/sanitize-class-name.js';
import { downlevelForEmailClients } from '../css/downlevel-for-email-clients.js';
import { extractRulesPerClass } from '../css/extract-rules-per-class.js';
import { getCustomProperties } from '../css/get-custom-properties.js';
import { makeInlineStylesFor } from '../css/make-inline-styles-for.js';
import { sanitizeNonInlinableRules } from '../css/sanitize-non-inlinable-rules.js';
import { separateAdjacentClosingBraces } from '../css/separate-adjacent-closing-braces.js';

const MAX_CLASS_NAMES_PER_CLASS = 4;

export interface ResolvedStyles {
  nonInlineCss: string;
  nonInlinableClasses: string[];
  resolveClassName(className: string): ResolvedTailwind;
}

interface NonInlinableClass {
  sanitizedName: string;
  properties: string[];
}

export function resolveStyles(
  styleSheet: StyleSheet,
  classes: string[],
): ResolvedStyles {
  sanitizeStyleSheet(styleSheet);

  const {
    inlinable: inlinableRules,
    nonInlinable: nonInlinableRules,
    ruleOrder,
  } = extractRulesPerClass(styleSheet, classes);

  const customProperties = getCustomProperties(styleSheet);

  const nonInlineStyles: StyleSheet = {
    type: 'StyleSheet',
    children: new List<CssNode>().fromArray(
      Array.from(nonInlinableRules.values()).flat(),
    ),
  };
  sanitizeNonInlinableRules(nonInlineStyles, customProperties);
  downlevelForEmailClients(nonInlineStyles);

  const nonInlinableClasses = new Map<string, NonInlinableClass>();
  for (const [className, rules] of nonInlinableRules) {
    nonInlinableClasses.set(className, {
      sanitizedName: sanitizeClassName(className),
      properties: getDeclaredProperties(rules),
    });
  }

  const maxResolvedClassNames = classes.length * MAX_CLASS_NAMES_PER_CLASS;
  const resolvedClassNames = new Map<string, ResolvedTailwind>();

  const resolveClassName = (className: string): ResolvedTailwind => {
    const residualClasses: string[] = [];
    const classProperties: Record<string, string[]> = Object.create(null);
    const rules: Rule[] = [];

    for (const singleClass of className.trim().split(/\s+/)) {
      const classRules = inlinableRules.get(singleClass);
      if (classRules) {
        rules.push(...classRules);
      }
      const nonInlinable = nonInlinableClasses.get(singleClass);
      if (nonInlinable) {
        residualClasses.push(nonInlinable.sanitizedName);
        classProperties[nonInlinable.sanitizedName] = nonInlinable.properties;
      } else if (!classRules) {
        residualClasses.push(singleClass);
      }
    }

    rules.sort(
      (a, b) =>
        Number(isImportant(a)) - Number(isImportant(b)) ||
        ruleOrder.get(a)! - ruleOrder.get(b)!,
    );

    return {
      style: makeInlineStylesFor(rules, customProperties),
      className:
        residualClasses.length > 0 ? residualClasses.join(' ') : undefined,
      classProperties,
    };
  };

  return {
    nonInlineCss: generate(nonInlineStyles, {
      decorator: separateAdjacentClosingBraces,
    }),
    nonInlinableClasses: Array.from(nonInlinableRules.keys()),
    resolveClassName(className) {
      let resolved = resolvedClassNames.get(className);
      if (!resolved) {
        resolved = resolveClassName(className);
        if (resolvedClassNames.size >= maxResolvedClassNames) {
          resolvedClassNames.clear();
        }
        resolvedClassNames.set(className, resolved);
      }
      return resolved;
    },
  };
}

function isImportant(rule: Rule): boolean {
  return !find(rule, (node) => node.type === 'Declaration' && !node.important);
}

function getDeclaredProperties(rules: Rule[]): string[] {
  const properties: string[] = [];
  for (const rule of rules) {
    walk(rule, {
      visit: 'Declaration',
      enter(declaration: Declaration) {
        properties.push(declaration.property);
      },
    });
  }
  return properties;
}
