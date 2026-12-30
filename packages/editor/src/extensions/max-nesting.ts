import { Extension } from '@tiptap/core';
import type { NodeRange, Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';

export interface MaxNestingOptions {
  maxDepth: number;
  nodeTypes?: string[];
}

function* findTooDeepPositions(
  doc: ProseMirrorNode,
  { maxDepth, nodeTypes }: MaxNestingOptions,
): Generator<number, void> {
  const ancestors = [{ node: doc, depth: 0, nextIndex: 0, nextPos: 0 }];

  while (ancestors.length > 0) {
    const parent = ancestors[ancestors.length - 1];
    if (parent.nextIndex === parent.node.childCount) {
      ancestors.pop();
      continue;
    }

    const node = parent.node.child(parent.nextIndex);
    const pos = parent.nextPos;
    parent.nextIndex++;
    parent.nextPos += node.nodeSize;

    const depth =
      !nodeTypes || nodeTypes.includes(node.type.name)
        ? parent.depth + 1
        : parent.depth;

    if (depth > maxDepth) {
      yield pos;
    }
    ancestors.push({ node, depth, nextIndex: 0, nextPos: pos + 1 });
  }
}

export const MaxNesting = Extension.create<MaxNestingOptions>({
  name: 'maxNesting',

  addOptions() {
    return {
      maxDepth: 3,
      nodeTypes: undefined,
    };
  },

  addProseMirrorPlugins() {
    const { maxDepth, nodeTypes } = this.options;

    if (typeof maxDepth !== 'number' || maxDepth < 1) {
      throw new Error('maxDepth must be a positive number');
    }

    return [
      new Plugin({
        key: new PluginKey('maxNesting'),

        appendTransaction(transactions, _oldState, newState) {
          const docChanged = transactions.some((tr) => tr.docChanged);
          if (!docChanged) {
            return null;
          }

          // Collect all ranges that need to be lifted
          const rangesToLift: { range: NodeRange; target: number }[] = [];

          for (const pos of findTooDeepPositions(newState.doc, {
            maxDepth,
            nodeTypes,
          })) {
            const $pos = newState.doc.resolve(pos);
            if ($pos.depth > 0) {
              const range = $pos.blockRange();
              if (
                range &&
                'canReplace' in newState.schema.nodes.doc &&
                typeof newState.schema.nodes.doc.canReplace === 'function' &&
                newState.schema.nodes.doc.canReplace(
                  range.start - 1,
                  range.end + 1,
                  newState.doc.slice(range.start, range.end).content,
                )
              ) {
                rangesToLift.push({ range, target: range.start - 1 });
              }
            }
          }

          if (rangesToLift.length === 0) {
            return null;
          }

          // Process ranges in reverse order (end to start) to maintain position validity
          const tr = newState.tr;
          for (let i = rangesToLift.length - 1; i >= 0; i--) {
            const { range, target } = rangesToLift[i];
            tr.lift(range, target);
          }

          return tr;
        },

        filterTransaction(tr) {
          if (!tr.docChanged) {
            return true;
          }

          const firstTooDeep = findTooDeepPositions(tr.doc, {
            maxDepth,
            nodeTypes,
          }).next();

          return firstTooDeep.done === true;
        },
      }),
    ];
  },
});
