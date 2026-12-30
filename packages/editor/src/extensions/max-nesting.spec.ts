import { Editor, type JSONContent } from '@tiptap/core';
import { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StarterKit } from './index';
import type { MaxNestingOptions } from './max-nesting';

const paragraph = (text: string): JSONContent => ({
  type: 'paragraph',
  content: [{ type: 'text', text }],
});

const section = (...content: JSONContent[]): JSONContent => ({
  type: 'section',
  content,
});

const bulletList = (...content: JSONContent[]): JSONContent => ({
  type: 'bulletList',
  content: [{ type: 'listItem', content }],
});

describe('MaxNesting', () => {
  let editor: Editor;

  afterEach(() => {
    vi.restoreAllMocks();
    editor.destroy();
  });

  function createEditor(content: JSONContent[], options: MaxNestingOptions) {
    editor = new Editor({
      extensions: [
        StarterKit.configure({ MaxNesting: options, TrailingNode: false }),
      ],
      content: { type: 'doc', content: [{ type: 'container', content }] },
    });
    return editor;
  }

  function insertAtText(text: string, content: JSONContent) {
    let position = -1;
    editor.state.doc.descendants((node, pos) => {
      if (node.text === text) {
        position = pos - 1;
      }
    });
    const node = ProseMirrorNode.fromJSON(editor.schema, content);
    editor.view.dispatch(editor.state.tr.insert(position, node));
  }

  it('rejects a change that nests the limited nodes deeper than the limit', () => {
    createEditor([section(section(paragraph('target')))], {
      maxDepth: 2,
      nodeTypes: ['section', 'bulletList'],
    });
    const before = editor.state.doc;

    insertAtText('target', section(paragraph('too deep')));
    expect(editor.state.doc.eq(before)).toBe(true);

    insertAtText('target', bulletList(paragraph('too deep')));
    expect(editor.state.doc.eq(before)).toBe(true);
  });

  it('accepts nesting up to the limit, however many siblings there are', () => {
    createEditor(
      [
        section(paragraph('a')),
        section(paragraph('b')),
        section(paragraph('target')),
      ],
      { maxDepth: 2, nodeTypes: ['section'] },
    );

    insertAtText('target', section(paragraph('nested')));
    expect(editor.getText()).toContain('nested');
  });

  it('does not count nodes that are not limited', () => {
    createEditor([section(paragraph('target'))], {
      maxDepth: 1,
      nodeTypes: ['section'],
    });

    insertAtText(
      'target',
      bulletList(paragraph('item'), bulletList(paragraph('nested'))),
    );
    expect(editor.getText()).toContain('nested');
  });

  it('counts every node when no node types are given', () => {
    createEditor([paragraph('target')], {
      maxDepth: 3,
      nodeTypes: undefined,
    });
    const before = editor.state.doc;

    insertAtText('target', section(paragraph('too deep')));
    expect(editor.state.doc.eq(before)).toBe(true);

    insertAtText('target', paragraph('sibling'));
    expect(editor.getText()).toContain('sibling');
  });

  it('stops at the first node that is too deep', () => {
    createEditor([paragraph('target'), paragraph('after')], {
      maxDepth: 1,
      nodeTypes: ['section'],
    });
    const { doc } = editor.state.tr.insert(
      1,
      ProseMirrorNode.fromJSON(
        editor.schema,
        section(section(paragraph('too deep'))),
      ),
    );
    const visited: string[] = [];
    const child = ProseMirrorNode.prototype.child;
    vi.spyOn(ProseMirrorNode.prototype, 'child').mockImplementation(function (
      this: ProseMirrorNode,
      index: number,
    ) {
      const node = child.call(this, index);
      visited.push(node.textContent);
      return node;
    });

    const plugin = editor.state.plugins.find((candidate) =>
      (candidate as unknown as { key: string }).key.startsWith('maxNesting'),
    )!;
    const accepted = plugin.spec.filterTransaction?.call(
      plugin,
      { docChanged: true, doc } as never,
      editor.state,
    );

    expect(accepted).toBe(false);
    expect(visited).toContain('too deep');
    expect(visited).not.toContain('after');
  });

  it('does not look up a position for every block when typing', () => {
    const blockCount = 200;
    createEditor(
      Array.from({ length: blockCount }, (_, index) => paragraph(`${index}`)),
      { maxDepth: 50, nodeTypes: ['section'] },
    );
    const nodeAt = vi.spyOn(ProseMirrorNode.prototype, 'nodeAt');
    const resolve = vi.spyOn(ProseMirrorNode.prototype, 'resolve');

    editor.view.dispatch(editor.state.tr.insertText('x', 2));

    expect(nodeAt.mock.calls.length + resolve.mock.calls.length).toBeLessThan(
      blockCount,
    );
  });
});
