import { Editor, Extension } from '@tiptap/core';
import { ySyncPlugin } from 'y-prosemirror';
import * as Y from 'yjs';
import { StarterKit } from './index';

function createCollaborator() {
  const ydoc = new Y.Doc();
  const element = document.createElement('div');
  document.body.append(element);
  const editor = new Editor({
    element,
    extensions: [
      StarterKit.configure({ Container: false, TrailingNode: false }),
      Extension.create({
        name: 'ySync',
        addProseMirrorPlugins: () => [
          ySyncPlugin(ydoc.getXmlFragment('default')),
        ],
      }),
    ],
  });
  return { editor, ydoc };
}

function countDividers(editor: Editor) {
  return (
    editor.getJSON().content?.filter((n) => n.type === 'horizontalRule')
      .length ?? 0
  );
}

describe('Divider collaboration', () => {
  it('applies remote insertions while a divider is node-selected', () => {
    const requester = createCollaborator();
    const collaborator = createCollaborator();
    requester.ydoc.on('update', (update, origin) => {
      if (origin !== 'remote')
        Y.applyUpdate(collaborator.ydoc, update, 'remote');
    });
    collaborator.ydoc.on('update', (update, origin) => {
      if (origin !== 'remote') Y.applyUpdate(requester.ydoc, update, 'remote');
    });

    requester.editor.commands.insertContentAt(0, { type: 'horizontalRule' });
    requester.editor.commands.setNodeSelection(0);
    expect(countDividers(collaborator.editor)).toBe(1);

    collaborator.editor.commands.insertContentAt(0, {
      type: 'horizontalRule',
    });

    expect(countDividers(collaborator.editor)).toBe(2);
    expect(countDividers(requester.editor)).toBe(2);

    requester.editor.destroy();
    collaborator.editor.destroy();
  });
});
