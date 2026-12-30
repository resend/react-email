import type * as React from 'react';
import { mapReactTree } from './map-react-tree.js';

const activeWalks = Symbol.for('react-email.tailwind.active-walks');

const shared = globalThis as { [activeWalks]?: number };

export const isWalkingReactTree = () => (shared[activeWalks] ?? 0) > 0;

export function walkReactTree(
  value: React.ReactNode,
  process: (node: React.ReactNode) => React.ReactNode,
): React.ReactNode {
  shared[activeWalks] = (shared[activeWalks] ?? 0) + 1;
  try {
    return mapReactTree(value, process);
  } finally {
    shared[activeWalks] -= 1;
  }
}
