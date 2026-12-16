import {
  type CssNode,
  type Declaration,
  generate,
  parse,
  string,
  type Value,
  walk,
} from 'css-tree';
import { sanitizeClassName } from '../compatibility/sanitize-class-name.js';
import type { CustomProperties } from './get-custom-properties.js';
import { isRuleInlinable } from './is-rule-inlinable.js';
import { sanitizeDeclarations } from './sanitize-declarations.js';
import { stripEmptyTailwindVars } from './strip-empty-tailwind-vars.js';
import { unwrapValue } from './unwrap-value.js';

function replaceTailwindVarsWithFallbacks(
  node: CssNode,
  customProperties: CustomProperties,
) {
  walk(node, {
    visit: 'Function',
    leave(func, item) {
      if (func.name !== 'var') return;
      const children = func.children.toArray();
      const name = children[0] ? generate(children[0]).trim() : '';
      const comma = children.findIndex(
        (child) => child.type === 'Operator' && child.value === ',',
      );
      if (!name.startsWith('--tw-')) return;
      if (comma === -1) {
        const initialValue = customProperties.get(name)?.initialValue;
        if (initialValue) item.data = unwrapValue(initialValue.value);
        return;
      }

      const fallback: Declaration = {
        type: 'Declaration',
        property: 'value',
        important: false,
        value: parse(
          children
            .slice(comma + 1)
            .map((child) => generate(child))
            .join(''),
          { context: 'value' },
        ) as Value,
      };
      try {
        sanitizeDeclarations(fallback);
      } catch {
        return;
      }
      item.data = unwrapValue(fallback.value);
    },
  });
}

/**
 * This function goes through a few steps to ensure the best email client support and
 * to ensure that media queries and pseudo classes are applied correctly alongside
 * the inline styles.
 *
 * What it does:
 * 1. Converts all declarations in all rules into important ones
 * 2. Sanitizes class selectors of all non-inlinable rules
 * 3. Removes --tw-* custom property declarations — by this point all CSS
 *    variables have been resolved, so these are dead weight in email HTML.
 * 4. Strips empty-fallback var(--tw-*,) refs that Tailwind v4 emits for
 *    variant-stacking idioms (filter, font-variant-numeric, etc.) — email
 *    clients can't resolve CSS custom properties reliably, so any --tw-*
 *    left as a bare empty-fallback ref would reach the client broken.
 */
export function sanitizeNonInlinableRules(
  node: CssNode,
  customProperties: CustomProperties = new Map(),
) {
  walk(node, {
    visit: 'Rule',
    enter(rule) {
      if (!isRuleInlinable(rule)) {
        walk(rule.prelude, (node) => {
          if (node.type === 'ClassSelector') {
            const unescapedClassName = string.decode(node.name);
            node.name = sanitizeClassName(unescapedClassName);
          }
        });

        walk(rule, {
          visit: 'Declaration',
          enter(declaration, item, list) {
            if (declaration.property.startsWith('--tw-')) {
              list.remove(item);
              return;
            }

            declaration.important = true;
            stripEmptyTailwindVars(declaration.value);
            replaceTailwindVarsWithFallbacks(
              declaration.value,
              customProperties,
            );
          },
        });
      }
    },
  });
}
