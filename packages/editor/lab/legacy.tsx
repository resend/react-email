import type { JSONContent } from '@tiptap/core';
import { Color, TextStyle } from '@tiptap/extension-text-style';
import { useMemo, useRef } from 'react';
import { composeReactEmail } from '../src/core/serializer/compose-react-email';
import { EmailMark } from '../src/core/serializer/email-mark';
import { EmailEditor } from '../src/email-editor';
import { StarterKit } from '../src/extensions';
import { EmailTheming } from '../src/plugins/email-theming/extension';
import { createImageExtension } from '../src/plugins/image/extension';
import { Inspector } from '../src/ui/inspector';
import '../src/ui/inspector/inspector.css';
import '../src/ui/bubble-menu/bubble-menu.css';
import '../src/ui/slash-command/slash-command.css';
import { gitHubEmojis } from '@tiptap/extension-emoji';
import type { Schema } from '@tiptap/pm/model';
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

function forSchema(node: JSONContent, schema: Schema): JSONContent[] {
  const text = (value: string) =>
    value ? [{ type: 'text', text: value }] : [];
  if (node.type === 'text') {
    return node.text
      ? [
          {
            ...node,
            marks: node.marks?.filter((mark) => schema.marks[mark.type]),
          },
        ]
      : [];
  }
  const name = String(node.attrs?.name ?? '');
  if (node.type === 'emoji') return text(emojiByName.get(name) ?? `:${name}:`);
  if (node.type === 'variable' || node.type === 'mention') {
    return text(String(node.attrs?.id ?? ''));
  }
  if (node.type === 'plot' && schema.nodes.image) {
    return [
      { type: 'image', attrs: { src: node.attrs?.internal_imageSource } },
    ];
  }
  const content = (node.content ?? []).flatMap((child) =>
    forSchema(child, schema),
  );
  if (!node.type || !schema.nodes[node.type]) return content;
  return [{ ...node, content }];
}

const LegacyTextStyle = EmailMark.from(
  TextStyle,
  ({ children, mark, style }) => {
    const color = mark.attrs?.color as string | undefined;
    return (
      <span style={{ ...style, ...(color ? { color } : {}) }}>{children}</span>
    );
  },
);

export function LegacyLab({
  content,
  onHtml,
}: {
  content: JSONContent;
  onHtml?: (html: string) => void;
}) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const extensions = useMemo(
    () => [
      StarterKit.configure(),
      LegacyTextStyle,
      Color,
      EmailTheming,
      createImageExtension({ uploadImage: async () => ({ url: '' }) }),
    ],
    [],
  );
  return (
    <div className="lab-split">
      <div className="lab-canvas legacy">
        <EmailEditor
          content={content}
          extensions={extensions}
          onReady={({ editor }) => {
            if (!editor) return;
            const cleaned = forSchema(content, editor.schema)[0];
            if (cleaned && editor.isEmpty) {
              editor.commands.setContent(cleaned, { emitUpdate: false });
            }
            const autosave = async () => {
              const json = editor.getJSON();
              const { unformattedHtml } = await composeReactEmail({
                editor,
                pretty: false,
              });
              return { json, html: unformattedHtml };
            };
            publish({ mode: 'legacy', editor, autosave, convertMs: 0 });
            if (onHtml) autosave().then(({ html }) => onHtml(html));
          }}
          onUpdate={({ editor }) => {
            if (!editor || !onHtml) return;
            clearTimeout(timer.current);
            timer.current = setTimeout(() => {
              composeReactEmail({ editor, pretty: false }).then((r) =>
                onHtml(r.unformattedHtml),
              );
            }, 250);
          }}
        >
          <div className="lab-inspector legacy">
            <Inspector.Root>
              <Inspector.Document />
              <Inspector.Node />
              <Inspector.Text />
            </Inspector.Root>
          </div>
        </EmailEditor>
      </div>
    </div>
  );
}
