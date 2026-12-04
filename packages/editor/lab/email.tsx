import type { Editor, JSONContent } from '@tiptap/core';
import { gitHubEmojis } from '@tiptap/extension-emoji';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import { useEffect, useMemo } from 'react';
import {
  convertLegacyDocument,
  EmailModelKit,
  renderEmail,
} from '../src/email-model';
import { EmailInspector } from './inspector';
import { publish } from './lab-api';

const emojiByName = new Map(
  gitHubEmojis.flatMap((item) =>
    item.emoji
      ? [item.name, ...item.shortcodes].map(
          (code) => [code, item.emoji!] as const,
        )
      : [],
  ),
);

function isEmailModel(doc: JSONContent) {
  return doc.content?.[0]?.type === 'emailBody';
}

function Toolbar({ editor }: { editor: Editor }) {
  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      link: e.isActive('link'),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });
  const b = (label: string, run: () => void, on = false, disabled = false) => (
    <button
      type="button"
      className={on ? 'on' : ''}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={run}
    >
      {label}
    </button>
  );
  const chain = () => editor.chain().focus();
  return (
    <div className="lab-toolbar">
      {b('Undo', () => chain().undo().run(), false, !active?.canUndo)}
      {b('Redo', () => chain().redo().run(), false, !active?.canRedo)}
      <span className="sep" />
      {b('P', () => chain().setParagraph().run())}
      {b('H1', () => chain().setHeading({ level: 1 }).run())}
      {b('H2', () => chain().setHeading({ level: 2 }).run())}
      {b('H3', () => chain().setHeading({ level: 3 }).run())}
      {b('• List', () => chain().toggleBulletList().run())}
      {b('1. List', () => chain().toggleOrderedList().run())}
      {b('Quote', () => chain().toggleBlockquote().run())}
      <span className="sep" />
      {b('B', () => chain().toggleBold().run(), active?.bold)}
      {b('I', () => chain().toggleItalic().run(), active?.italic)}
      {b('U', () => chain().toggleUnderline().run(), active?.underline)}
      {b('S', () => chain().toggleStrike().run(), active?.strike)}
      {b(
        'Link',
        () => {
          if (active?.link) {
            chain().unsetLink().run();
            return;
          }
          const href = window.prompt('Link URL', 'https://');
          if (href) chain().setLink({ href }).run();
        },
        active?.link,
      )}
      <input
        type="color"
        title="Text color"
        onChange={(event) => chain().setColor(event.target.value).run()}
      />
      <span className="sep" />
      {b('+ Section', () => chain().insertEmailSection().run())}
      {b('+ 2 cols', () => chain().insertEmailRow(2).run())}
      {b('+ 3 cols', () => chain().insertEmailRow(3).run())}
      {b('+ Image', () => {
        const src = window.prompt(
          'Image URL',
          `${window.location.origin}/editor-lab/serum.png`,
        );
        if (src) chain().insertEmailImage({ src, width: 200 }).run();
      })}
      {b('+ Button', () => chain().insertEmailButton().run())}
      {b('+ Divider', () => chain().insertEmailDivider().run())}
    </div>
  );
}

export function EmailLab({
  content,
  onHtml,
}: {
  content: JSONContent;
  onHtml?: (html: string) => void;
}) {
  const { doc, convertMs } = useMemo(() => {
    if (isEmailModel(content)) return { doc: content, convertMs: 0 };
    const start = performance.now();
    const converted = convertLegacyDocument(content, {
      emoji: (name) => emojiByName.get(name),
    });
    return { doc: converted, convertMs: performance.now() - start };
  }, [content]);

  const editor = useEditor({
    extensions: [EmailModelKit],
    content: doc,
    immediatelyRender: false,
    editorProps: { attributes: { class: 'email-canvas' } },
  });

  useEffect(() => {
    if (!editor) return;
    const autosave = async () => {
      const json = editor.getJSON();
      const { html } = await renderEmail(json);
      return { json, html };
    };
    publish({ mode: 'email', editor, autosave, convertMs });
    if (!onHtml) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        autosave().then(({ html }) => onHtml(html));
      }, 250);
    };
    refresh();
    editor.on('update', refresh);
    return () => {
      clearTimeout(timer);
      editor.off('update', refresh);
    };
  }, [editor, convertMs, onHtml]);

  if (!editor) return null;
  return (
    <div className="lab-split">
      <div className="lab-canvas">
        <Toolbar editor={editor} />
        <EditorContent editor={editor} />
      </div>
      <aside className="lab-inspector">
        <EmailInspector editor={editor} />
      </aside>
    </div>
  );
}
