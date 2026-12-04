import type { Editor } from '@tiptap/core';
import { PluginKey } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import { useState } from 'react';
import { BubbleMenu } from '../../src/ui/bubble-menu';
import { bubbleMenuTriggers } from '../../src/ui/bubble-menu/triggers';
import {
  AlignCenterIcon,
  AlignLeftIcon,
  AlignRightIcon,
  LinkIcon,
} from '../../src/ui/icons';
import { pickImage } from './media';

const BLOCK_NODES = [
  'emailImage',
  'emailButton',
  'emailDivider',
  'emailHtml',
  'emailSocialLinks',
  'codeBlock',
];

const HIGHLIGHT = '#fef08a';

function selectedNode(editor: Editor, type: string) {
  const { selection } = editor.state;
  const node = editor.state.doc.nodeAt(selection.from);
  if (node?.type.name === type) return { pos: selection.from, node };
  const { $from } = selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name === type) {
      return { pos: $from.before(depth), node: $from.node(depth) };
    }
  }
  return null;
}

function AlignGroup({ editor, type }: { editor: Editor; type?: string }) {
  const current = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      if (type) return selectedNode(e, type)?.node.attrs.align ?? 'left';
      return e.state.selection.$from.parent.attrs.align ?? 'left';
    },
  });
  const items = [
    ['left', AlignLeftIcon],
    ['center', AlignCenterIcon],
    ['right', AlignRightIcon],
  ] as const;
  return (
    <BubbleMenu.ItemGroup>
      {items.map(([align, Icon]) => (
        <BubbleMenu.Item
          key={align}
          name={`align-${align}`}
          isActive={current === align}
          onCommand={() => {
            if (type) {
              const found = selectedNode(editor, type);
              if (found)
                editor
                  .chain()
                  .setEmailNodeAttrs(found.pos, { align })
                  .setNodeSelection(found.pos)
                  .run();
              return;
            }
            editor.chain().focus().setEmailAlign(align).run();
          }}
        >
          <Icon />
        </BubbleMenu.Item>
      ))}
    </BubbleMenu.ItemGroup>
  );
}

function TextBubbleMenu({ editor }: { editor: Editor }) {
  const [nodeOpen, setNodeOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const highlighted = useEditorState({
    editor,
    selector: ({ editor: e }) => e.isActive('highlight'),
  });
  return (
    <BubbleMenu.Root
      pluginKey={new PluginKey('labTextBubble')}
      hideWhenActiveNodes={BLOCK_NODES}
      onHide={() => {
        setNodeOpen(false);
        setLinkOpen(false);
      }}
    >
      <BubbleMenu.NodeSelector
        open={nodeOpen}
        onOpenChange={(open) => {
          setNodeOpen(open);
          if (open) setLinkOpen(false);
        }}
      />
      <BubbleMenu.LinkSelector
        open={linkOpen}
        onOpenChange={(open) => {
          setLinkOpen(open);
          if (open) setNodeOpen(false);
        }}
      />
      <BubbleMenu.ItemGroup>
        <BubbleMenu.Bold />
        <BubbleMenu.Italic />
        <BubbleMenu.Underline />
        <BubbleMenu.Strike />
        <BubbleMenu.Code />
        <BubbleMenu.Item
          name="highlight"
          isActive={Boolean(highlighted)}
          onCommand={() =>
            editor
              .chain()
              .focus()
              .toggleMark('highlight', { color: HIGHLIGHT })
              .run()
          }
        >
          <span className="lab-highlight-icon">A</span>
        </BubbleMenu.Item>
      </BubbleMenu.ItemGroup>
      <AlignGroup editor={editor} />
    </BubbleMenu.Root>
  );
}

function UrlForm({
  initial,
  placeholder,
  onApply,
  onCancel,
}: {
  initial: string;
  placeholder: string;
  onApply: (value: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <form
      data-re-link-bm-form=""
      onSubmit={(event) => {
        event.preventDefault();
        onApply(value.trim());
      }}
    >
      <input
        data-re-link-bm-input=""
        autoFocus
        value={value}
        placeholder={placeholder}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onCancel();
        }}
      />
      <button data-re-link-bm-apply="" type="submit">
        Apply
      </button>
    </form>
  );
}

function ImageBubbleMenu({ editor }: { editor: Editor }) {
  const [editing, setEditing] = useState<'link' | 'alt' | null>(null);
  const image = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const found = selectedNode(e, 'emailImage');
      return found ? { pos: found.pos, attrs: found.node.attrs } : null;
    },
  });
  const set = (attrs: Record<string, unknown>) => {
    if (!image) return;
    editor
      .chain()
      .setEmailNodeAttrs(image.pos, attrs)
      .setNodeSelection(image.pos)
      .run();
  };
  const width = (fraction: number) => {
    const body = editor.state.doc.firstChild!;
    const available =
      Number(body.attrs.width) -
      Number(body.attrs.paddingLeft) -
      Number(body.attrs.paddingRight);
    set({ width: Math.round(available * fraction), height: null });
  };
  return (
    <BubbleMenu.Root
      pluginKey={new PluginKey('labImageBubble')}
      trigger={bubbleMenuTriggers.node('emailImage')}
      placement="top"
      onHide={() => setEditing(null)}
    >
      {editing && image ? (
        <UrlForm
          initial={String(
            (editing === 'link' ? image.attrs.href : image.attrs.alt) ?? '',
          )}
          placeholder={editing === 'link' ? 'https://' : 'Describe the image'}
          onApply={(value) => {
            set(editing === 'link' ? { href: value || null } : { alt: value });
            setEditing(null);
          }}
          onCancel={() => setEditing(null)}
        />
      ) : (
        <>
          <BubbleMenu.ItemGroup>
            <BubbleMenu.Item
              name="replace-image"
              isActive={false}
              onCommand={async () => {
                const src = await pickImage();
                if (src) set({ src, embed: null });
              }}
            >
              Replace
            </BubbleMenu.Item>
            <BubbleMenu.Item
              name="image-link"
              isActive={Boolean(image?.attrs.href)}
              onCommand={() => setEditing('link')}
            >
              <LinkIcon />
            </BubbleMenu.Item>
            <BubbleMenu.Item
              name="image-alt"
              isActive={Boolean(image?.attrs.alt)}
              onCommand={() => setEditing('alt')}
            >
              Alt
            </BubbleMenu.Item>
          </BubbleMenu.ItemGroup>
          <BubbleMenu.ItemGroup>
            {[0.25, 0.5, 0.75, 1].map((fraction) => (
              <BubbleMenu.Item
                key={fraction}
                name={`width-${fraction * 100}`}
                isActive={false}
                onCommand={() => width(fraction)}
              >
                {fraction * 100}%
              </BubbleMenu.Item>
            ))}
          </BubbleMenu.ItemGroup>
          <AlignGroup editor={editor} type="emailImage" />
        </>
      )}
    </BubbleMenu.Root>
  );
}

function ButtonBubbleMenu({ editor }: { editor: Editor }) {
  const [editing, setEditing] = useState(false);
  const button = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const found = selectedNode(e, 'emailButton');
      return found ? { pos: found.pos, href: found.node.attrs.href } : null;
    },
  });
  return (
    <BubbleMenu.Root
      pluginKey={new PluginKey('labButtonBubble')}
      trigger={bubbleMenuTriggers.node('emailButton')}
      placement="top"
      onHide={() => setEditing(false)}
    >
      {editing && button ? (
        <UrlForm
          initial={String(button.href ?? '')}
          placeholder="https://"
          onApply={(href) => {
            editor
              .chain()
              .focus()
              .setEmailNodeAttrs(button.pos, { href: href || '#' })
              .run();
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          <BubbleMenu.ItemGroup>
            <BubbleMenu.Item
              name="button-link"
              isActive={Boolean(button?.href && button.href !== 'https://')}
              onCommand={() => setEditing(true)}
            >
              <LinkIcon />
            </BubbleMenu.Item>
            <BubbleMenu.Bold />
            <BubbleMenu.Italic />
          </BubbleMenu.ItemGroup>
          <AlignGroup editor={editor} type="emailButton" />
        </>
      )}
    </BubbleMenu.Root>
  );
}

export function LabBubbleMenus({ editor }: { editor: Editor }) {
  return (
    <>
      <TextBubbleMenu editor={editor} />
      <BubbleMenu.LinkDefault />
      <ImageBubbleMenu editor={editor} />
      <ButtonBubbleMenu editor={editor} />
    </>
  );
}
