import {
  type CssNode,
  type Declaration,
  generate,
  type List,
  type ListItem,
  parse,
  type Raw,
  type SelectorList,
  type Value,
  walk,
} from 'css-tree';
import { NON_INLINABLE_ATRULES } from './constants.js';
import { isRuleInlinable } from './is-rule-inlinable.js';

interface VariableUse {
  fallback?: string;
  variableName: string;
  raw: string;
}

export interface VariableDefinition {
  declaration: Declaration;
  path: CssNode[];
  variableName: string;
}

function hasUniversalSelector(
  selector: SelectorList | Raw,
  includeRoot: boolean,
): boolean {
  let hasSomeUniversal = false;
  const walker = (
    node: CssNode,
    _parentListItem: ListItem<CssNode>,
    parentList: List<CssNode>,
  ) => {
    if (hasSomeUniversal) return;
    if (
      includeRoot &&
      node.type === 'PseudoClassSelector' &&
      node.name === 'root'
    ) {
      hasSomeUniversal = true;
    }
    if (
      node.type === 'TypeSelector' &&
      node.name === '*' &&
      parentList.size === 1
    ) {
      hasSomeUniversal = true;
    }
  };
  walk(selector, walker);
  return hasSomeUniversal;
}

function doSelectorsIntersect(
  first: SelectorList | Raw,
  second: SelectorList | Raw,
): boolean {
  return (
    generate(first) === generate(second) ||
    hasUniversalSelector(first, true) ||
    hasUniversalSelector(second, true)
  );
}

function isInClassRule(path: CssNode[]) {
  const [block, rule] = path;
  if (block?.type !== 'Block' || rule?.type !== 'Rule') return false;
  const [selector, ...others] =
    rule.prelude.type === 'SelectorList' ? rule.prelude.children.toArray() : [];
  return (
    others.length === 0 &&
    selector?.type === 'Selector' &&
    selector.children.size === 1 &&
    selector.children.first?.type === 'ClassSelector' &&
    isRuleInlinable(rule) &&
    !path.some(
      (ancestor) =>
        ancestor.type === 'Atrule' &&
        NON_INLINABLE_ATRULES.has(ancestor.name.toLowerCase()),
    )
  );
}

// Custom properties can reference other variables too, e.g. Tailwind's
// `--tw-gradient-from: var(--color-red-500)`, which is only read later
// through `var(--tw-gradient-from)` when inlining. css-tree keeps their
// values as Raw, so they need parsing before their var()s can be found.
function getVariableUses(value: CssNode, uses: VariableUse[] = []) {
  walk(value, {
    visit: 'Function',
    enter(funcNode) {
      if (funcNode.name === 'var') {
        const children = funcNode.children.toArray();
        const fallback =
          // The second argument should be an "," Operator Node,
          // such that the actual fallback is only in the third argument
          children[2] ? generate(children[2]) : undefined;

        uses.push({
          fallback,
          variableName: generate(children[0]!),
          raw: generate(funcNode),
        });

        if (fallback?.includes('var(')) {
          getVariableUses(parse(fallback, { context: 'value' }), uses);
        }
      }
    },
  });
  return uses;
}

export function resolveAllCssVariables(node: CssNode) {
  const variableDefinitions = new Set<VariableDefinition>();
  const declarationsWithVariables: {
    declaration: Declaration;
    path: CssNode[];
    item: ListItem<CssNode>;
    list: List<CssNode>;
  }[] = [];

  const path: CssNode[] = [];

  walk(node, {
    leave() {
      path.shift();
    },
    enter(node: CssNode, item: ListItem<CssNode>, list: List<CssNode>) {
      if (node.type === 'Declaration') {
        const declaration = node;
        // Ignores @layer (properties) { ... } to avoid variable resolution conflicts
        if (
          path.some(
            (ancestor) =>
              ancestor.type === 'Atrule' &&
              ancestor.name === 'layer' &&
              ancestor.prelude !== null &&
              generate(ancestor.prelude).includes('properties'),
          )
        ) {
          path.unshift(node);
          return;
        }

        if (/--[\S]+/.test(declaration.property)) {
          variableDefinitions.add({
            declaration,
            path: [...path],
            variableName: declaration.property,
          });
        }

        if (generate(declaration.value).includes('var(')) {
          declarationsWithVariables.push({
            declaration,
            path: [...path],
            item,
            list,
          });
        }
      }
      path.unshift(node);
    },
  });

  const localDefinitions = new Map<CssNode, Map<string, VariableDefinition>>();
  for (const definition of variableDefinitions) {
    const block = definition.path[0];
    if (!block) continue;
    let definitions = localDefinitions.get(block);
    if (!definitions) {
      definitions = new Map();
      localDefinitions.set(block, definitions);
    }
    const previous = definitions.get(definition.variableName);
    if (!previous?.declaration.important || definition.declaration.important) {
      definitions.set(definition.variableName, definition);
    }
  }

  const variablesDefinedByClasses = new Set<string>();
  for (const definition of variableDefinitions) {
    if (isInClassRule(definition.path)) {
      variablesDefinedByClasses.add(definition.variableName);
    }
  }

  function findDefinition(variableName: string, path: CssNode[]) {
    const localDefinition = path[0]
      ? localDefinitions.get(path[0])?.get(variableName)
      : undefined;
    const useRule = path.find((ancestor) => ancestor.type === 'Rule');

    for (const definition of variableDefinitions) {
      if (variableName !== definition.variableName) {
        continue;
      }

      if (localDefinition && definition !== localDefinition) {
        const definitionRule = definition.path.find(
          (ancestor) => ancestor.type === 'Rule',
        );
        // A root default is inherited, but an important declaration on the
        // same selector or a bare universal selector applies directly.
        const appliesDirectly =
          definitionRule &&
          useRule &&
          (generate(definitionRule.prelude) === generate(useRule.prelude) ||
            hasUniversalSelector(definitionRule.prelude, false));
        if (
          localDefinition.declaration.important ||
          !definition.declaration.important ||
          !appliesDirectly
        ) {
          continue;
        }
      }

      if (
        path[0]?.type === 'Block' &&
        path[1]?.type === 'Atrule' &&
        path[2]?.type === 'Block' &&
        path[3]?.type === 'Rule' &&
        definition.path[0]!.type === 'Block' &&
        definition.path[1]!.type === 'Rule' &&
        doSelectorsIntersect(path[3].prelude, definition.path[1].prelude)
      ) {
        return definition;
      }

      if (
        path[0]?.type === 'Block' &&
        path[1]?.type === 'Rule' &&
        definition.path[0]?.type === 'Block' &&
        definition.path[1]?.type === 'Rule' &&
        doSelectorsIntersect(path[1].prelude, definition.path[1].prelude)
      ) {
        return definition;
      }

      // Both use and definition live inside the same nested @media (or other
      // at-rule) block of the same rule — e.g. Tailwind v4's
      //   .print_invert { @media print { --tw-invert: invert(100%); filter: var(--tw-invert,) ... } }
      // The previous two checks only cover a Rule directly containing the
      // declaration; this one covers Rule → Block → Atrule → Block → Declaration
      // on both sides.
      if (
        path[0]?.type === 'Block' &&
        path[1]?.type === 'Atrule' &&
        path[2]?.type === 'Block' &&
        path[3]?.type === 'Rule' &&
        definition.path[0]?.type === 'Block' &&
        definition.path[1]?.type === 'Atrule' &&
        definition.path[2]?.type === 'Block' &&
        definition.path[3]?.type === 'Rule' &&
        path[1].name === definition.path[1].name &&
        (path[1].prelude
          ? definition.path[1].prelude
            ? generate(path[1].prelude) === generate(definition.path[1].prelude)
            : false
          : definition.path[1].prelude === null) &&
        doSelectorsIntersect(path[3].prelude, definition.path[3].prelude)
      ) {
        return definition;
      }
    }
  }

  function resolveValue(
    value: CssNode,
    path: CssNode[],
    keepsFallbacks: boolean,
    stack: { declaration: Declaration; isCyclic: boolean }[],
  ): string | undefined {
    const parsed = parse(generate(value), { context: 'value' });
    let text = generate(parsed);
    const rule = path.find((ancestor) => ancestor.type === 'Rule');

    for (const use of getVariableUses(parsed)) {
      if (!text.includes(use.raw)) continue;

      const definition = findDefinition(use.variableName, path);
      if (!definition) {
        // A custom property's own fallback is left in place, since a declaration
        // on the element's other classes might still define the variable when
        // the styles are inlined.
        if (
          use.fallback &&
          !keepsFallbacks &&
          !(
            isInClassRule(path) &&
            variablesDefinedByClasses.has(use.variableName)
          )
        ) {
          text = text.replaceAll(use.raw, use.fallback);
        }
        continue;
      }

      let replacement: string | undefined;
      const cycleStart = stack.findIndex(
        (entry) => entry.declaration === definition.declaration,
      );
      if (cycleStart === -1) {
        const entry = { declaration: definition.declaration, isCyclic: false };
        const definitionRule = definition.path.find(
          (ancestor) => ancestor.type === 'Rule',
        );
        const resolved = resolveValue(
          definition.declaration.value,
          rule &&
            definitionRule &&
            generate(rule.prelude) === generate(definitionRule.prelude)
            ? path
            : definition.path,
          keepsFallbacks,
          [...stack, entry],
        );
        if (!entry.isCyclic) replacement = resolved;
      } else {
        for (const entry of stack.slice(cycleStart)) {
          entry.isCyclic = true;
        }
      }

      replacement ??= use.fallback;
      if (replacement === undefined) return undefined;
      text = text.replaceAll(use.raw, replacement);
    }

    return text;
  }

  const values = declarationsWithVariables.map(({ declaration, path }) => {
    const entry = { declaration, isCyclic: false };
    const value = resolveValue(
      declaration.value,
      path,
      declaration.property.startsWith('--'),
      [entry],
    );
    return entry.isCyclic ? undefined : value;
  });

  for (const [
    index,
    { declaration, item, list },
  ] of declarationsWithVariables.entries()) {
    const value = values[index];
    if (value === undefined) {
      list.remove(item);
    } else if (
      value !==
      generate(parse(generate(declaration.value), { context: 'value' }))
    ) {
      declaration.value = parse(value, { context: 'value' }) as Raw | Value;
    }
  }
}
