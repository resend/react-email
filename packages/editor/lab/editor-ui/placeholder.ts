import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export const CaretPlaceholder = Extension.create<{ text: string }>({
  name: 'caretPlaceholder',
  addOptions() {
    return { text: "Press '/' for blocks" };
  },
  addProseMirrorPlugins() {
    const text = this.options.text;
    const editor = this.editor;
    return [
      new Plugin({
        key: new PluginKey('caretPlaceholder'),
        props: {
          decorations(state) {
            const { selection } = state;
            if (!selection.empty || !editor.isEditable) return null;
            const { $from } = selection;
            const parent = $from.parent;
            if (parent.type.name !== 'paragraph' || parent.content.size > 0) {
              return null;
            }
            return DecorationSet.create(state.doc, [
              Decoration.node($from.before(), $from.after(), {
                class: 'is-empty',
                'data-placeholder': text,
              }),
            ]);
          },
        },
      }),
    ];
  },
});
