import { Editor, type JSONContent } from '@tiptap/core';
import { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getGlobalContent } from './global-content';
import { StarterKit } from './index';

const globalContent = (data: Record<string, unknown>): JSONContent => ({
  type: 'globalContent',
  attrs: { data },
});

const paragraph = (text: string): JSONContent => ({
  type: 'paragraph',
  content: [{ type: 'text', text }],
});

describe('global content', () => {
  const editors: Editor[] = [];

  afterEach(() => {
    vi.restoreAllMocks();
    for (const editor of editors.splice(0)) {
      editor.destroy();
    }
  });

  function createEditor(...content: JSONContent[]) {
    const editor = new Editor({
      extensions: [StarterKit],
      content: { type: 'doc', content },
    });
    editors.push(editor);
    return editor;
  }

  function globalContentPositions(editor: Editor) {
    const positions: number[] = [];
    editor.state.doc.descendants((node, position) => {
      if (node.type.name === 'globalContent') {
        positions.push(position);
      }
    });
    return positions;
  }

  it('follows the node as it is added, updated, moved and deleted', () => {
    const editor = createEditor(paragraph('hello'));
    expect(getGlobalContent('css', editor)).toBeNull();

    editor.commands.setGlobalContent('css', 'first');
    expect(getGlobalContent('css', editor)).toBe('first');

    editor.commands.setGlobalContent('css', 'second');
    expect(getGlobalContent('css', editor)).toBe('second');

    const node = editor.state.doc.nodeAt(0)!;
    const { tr } = editor.state;
    tr.delete(0, 1);
    tr.insert(tr.doc.content.size, node);
    editor.view.dispatch(tr);
    expect(globalContentPositions(editor)[0]).toBeGreaterThan(0);
    expect(getGlobalContent('css', editor)).toBe('second');

    const [position] = globalContentPositions(editor);
    editor.view.dispatch(editor.state.tr.delete(position, position + 1));
    expect(getGlobalContent('css', editor)).toBeNull();
  });

  it('keeps the values already stored when another key is set', () => {
    const editor = createEditor(
      globalContent({ theme: 'minimal' }),
      paragraph('hello'),
    );

    editor.commands.setGlobalContent('css', 'p {}');

    expect(getGlobalContent('theme', editor)).toBe('minimal');
    expect(getGlobalContent('css', editor)).toBe('p {}');
  });

  it('merges duplicated nodes into the first one when a value is set', () => {
    const editor = createEditor(
      globalContent({ theme: 'minimal' }),
      paragraph('hello'),
      globalContent({ theme: 'basic' }),
      globalContent({ theme: 'basic' }),
    );

    editor.commands.setGlobalContent('css', 'p {}');

    expect(globalContentPositions(editor)).toEqual([0]);
    expect(getGlobalContent('theme', editor)).toBe('minimal');
    expect(editor.getText()).toContain('hello');
  });

  it('keeps two editors apart', () => {
    const first = createEditor(paragraph('a'), globalContent({ css: 'first' }));
    const second = createEditor(globalContent({ css: 'second' }));

    expect(getGlobalContent('css', first)).toBe('first');
    expect(getGlobalContent('css', second)).toBe('second');
    expect(getGlobalContent('css', first)).toBe('first');
  });

  it('searches a document without the node only once', () => {
    const editor = createEditor(paragraph('hello'));
    editor.commands.insertContentAt(1, 'changed ');
    const descendants = vi.spyOn(ProseMirrorNode.prototype, 'descendants');

    getGlobalContent('css', editor);
    descendants.mockClear();
    getGlobalContent('theme', editor);
    getGlobalContent('styles', editor);

    expect(descendants).not.toHaveBeenCalled();
  });
});
