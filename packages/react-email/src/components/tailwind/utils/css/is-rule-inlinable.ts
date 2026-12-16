import { find, type Rule } from 'css-tree';

export function isRuleInlinable(rule: Rule): boolean {
  const hasAtRuleInside = find(rule, (node) => node.type === 'Atrule') !== null;

  const hasPseudoSelector =
    find(
      rule,
      (node) =>
        node.type === 'PseudoClassSelector' ||
        node.type === 'PseudoElementSelector',
    ) !== null;

  const hasNestedRule =
    find(rule.block, (node) => node.type === 'Rule') !== null;

  return !hasAtRuleInside && !hasPseudoSelector && !hasNestedRule;
}
