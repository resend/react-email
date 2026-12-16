import { type CssNode, find, parse, type StyleSheet, walk } from 'css-tree';

function isNestedRule(node: CssNode): boolean {
  return (
    node.type === 'Rule' &&
    node.prelude.type === 'SelectorList' &&
    node.prelude.children
      .toArray()
      .every(
        (selector) =>
          find(selector, (child) => child.type === 'NestingSelector') !== null,
      )
  );
}

export function parseNestedRules(root: CssNode) {
  walk(root, {
    visit: 'Block',
    enter(block) {
      block.children.forEach((child, item, list) => {
        if (child.type !== 'Raw') return;

        const parsed = parse(child.value, {
          context: 'stylesheet',
        }) as StyleSheet;
        if (!parsed.children.toArray().every(isNestedRule)) return;

        parseNestedRules(parsed);
        list.replace(item, parsed.children);
      });
    },
  });
}
