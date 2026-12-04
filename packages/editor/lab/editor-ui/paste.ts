import { type Editor, Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { embedFromPastedText, readFile } from './media';

function contentWidth(editor: Editor) {
  const body = editor.state.doc.firstChild;
  if (!body) return 600;
  return (
    Number(body.attrs.width) -
    Number(body.attrs.paddingLeft) -
    Number(body.attrs.paddingRight)
  );
}

async function insertImages(editor: Editor, files: File[], at?: number) {
  for (const file of files) {
    const src = await readFile(file);
    const chain = editor.chain().focus();
    if (at !== undefined) chain.setTextSelection(at);
    chain
      .insertEmailBlock({
        type: 'emailImage',
        attrs: {
          src,
          alt: file.name,
          width: Math.min(contentWidth(editor), 600),
        },
      })
      .run();
  }
}

const images = (list: FileList | null | undefined) =>
  Array.from(list ?? []).filter((file) => file.type.startsWith('image/'));

export const LabPasteHandlers = Extension.create({
  name: 'labPasteHandlers',
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      new Plugin({
        key: new PluginKey('labPasteHandlers'),
        props: {
          handlePaste(_view, event) {
            const files = images(event.clipboardData?.files);
            if (files.length) {
              event.preventDefault();
              void insertImages(editor, files);
              return true;
            }
            const text = event.clipboardData?.getData('text/plain') ?? '';
            const html = event.clipboardData?.getData('text/html') ?? '';
            if (html) return false;
            const embed = embedFromPastedText(text, contentWidth(editor));
            if (!embed) return false;
            event.preventDefault();
            editor.chain().focus().insertEmailBlock(embed).run();
            return true;
          },
          handleDrop(view, event, _slice, moved) {
            if (moved) return false;
            const files = images(event.dataTransfer?.files);
            if (!files.length) return false;
            event.preventDefault();
            const at = view.posAtCoords({
              left: event.clientX,
              top: event.clientY,
            })?.pos;
            void insertImages(editor, files, at);
            return true;
          },
        },
      }),
    ];
  },
});
