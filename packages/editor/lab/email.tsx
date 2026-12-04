import type { AnyExtension, Editor, JSONContent } from '@tiptap/core';
import { gitHubEmojis } from '@tiptap/extension-emoji';
import {
  EditorContent,
  EditorContext,
  useEditor,
  useEditorState,
} from '@tiptap/react';
import { Markdown } from 'tiptap-markdown';
import '../src/ui/themes/default.css';
import '../src/ui/bubble-menu/bubble-menu.css';
import '../src/ui/slash-command/slash-command.css';
import { useEffect, useMemo, useState } from 'react';
import {
  convertLegacyDocument,
  EmailModelKit,
  renderEmail,
} from '../src/email-model';
import { LabBubbleMenus } from './editor-ui/bubble-menus';
import { LabDragHandle } from './editor-ui/drag-handle';
import { LabPasteHandlers } from './editor-ui/paste';
import { CaretPlaceholder } from './editor-ui/placeholder';
import { LabSlashMenu } from './editor-ui/slash-menu';
import {
  EmojiSuggestion,
  SuggestionMenus,
  VariableSuggestion,
} from './editor-ui/suggestions';
import { PaletteDrop, ToolPalette } from './editor-ui/tool-palette';
import { EmailInspector } from './inspector';
import { publish } from './lab-api';

const LAB_EXTENSIONS = [
  EmailModelKit,
  VariableSuggestion,
  EmojiSuggestion,
  PaletteDrop,
  LabPasteHandlers,
  Markdown.configure({
    html: false,
    transformCopiedText: false,
    transformPastedText: true,
  }) as unknown as AnyExtension,
  CaretPlaceholder,
];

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
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });
  return (
    <div className="lab-toolbar">
      <button
        type="button"
        disabled={!active?.canUndo}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor.chain().focus().undo().run()}
      >
        Undo
      </button>
      <button
        type="button"
        disabled={!active?.canRedo}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor.chain().focus().redo().run()}
      >
        Redo
      </button>
      <span className="lab-toolbar-hint">
        Type / for blocks, {'{{'} for variables, : for emoji. Select text to
        format it. Hover a block for its handle.
      </span>
    </div>
  );
}

function useAfterFirstPaint(ready: unknown) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    if (!ready) return;
    const idle = window.requestIdleCallback ?? ((run) => setTimeout(run, 50));
    const cancel = window.cancelIdleCallback ?? clearTimeout;
    let id = 0;
    const frame = requestAnimationFrame(() => {
      id = idle(() => setMounted(true), { timeout: 200 });
    });
    return () => {
      cancelAnimationFrame(frame);
      cancel(id);
    };
  }, [ready]);
  return mounted;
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
    extensions: LAB_EXTENSIONS,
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

  const context = useMemo(() => ({ editor }), [editor]);
  const chrome = useAfterFirstPaint(editor);
  if (!editor) return null;
  return (
    <EditorContext.Provider value={context}>
      <div className="lab-split with-palette">
        {chrome ? (
          <ToolPalette editor={editor} />
        ) : (
          <nav className="lab-palette" />
        )}
        <div className="lab-canvas">
          <Toolbar editor={editor} />
          <EditorContent editor={editor} />
          {chrome ? (
            <>
              <LabDragHandle editor={editor} />
              <LabBubbleMenus editor={editor} />
              <LabSlashMenu />
              <SuggestionMenus />
            </>
          ) : null}
        </div>
        <aside className="lab-inspector">
          <EmailInspector editor={editor} />
        </aside>
      </div>
    </EditorContext.Provider>
  );
}
