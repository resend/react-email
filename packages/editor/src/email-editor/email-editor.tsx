import type { Content, Editor, Extensions, JSONContent } from '@tiptap/core';
import {
  EditorProvider,
  type UseEditorOptions,
  useCurrentEditor,
} from '@tiptap/react';
import {
  forwardRef,
  type ReactNode,
  type Ref,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { toPlainText } from 'react-email';
import { createPasteHandler } from '../core/create-paste-handler';
import { composeReactEmail } from '../core/serializer/compose-react-email';
import { EmailFrame } from '../engine/frame';
import { jsonToHtml } from '../engine/html';
import { slashCommands } from '../engine/slash-commands';
import { StarterKit } from '../extensions';
import { EmailTheming } from '../plugins/email-theming/extension';
import type { EditorThemeInput } from '../plugins/email-theming/types';
import { createImageExtension } from '../plugins/image/extension';
import { BubbleMenu } from '../ui/bubble-menu';
import { SlashCommandRoot } from '../ui/slash-command/root';
import '../ui/themes/default.css';
import { Placeholder } from '@tiptap/extension-placeholder';

export interface EmailEditorRef {
  getEmail: () => Promise<{ html: string; text: string }>;
  getEmailHTML: () => Promise<string>;
  getEmailText: () => Promise<string>;
  getJSON: () => JSONContent;
  editor: Editor | null;
}

export interface EmailEditorProps {
  /**
   * `lossless` edits the email's own HTML inside a frame and writes back
   * exactly what it was given. `content` is then the email HTML, and `theme`,
   * `placeholder` and `onUploadImage` do not apply.
   */
  engine?: 'classic' | 'lossless';
  content?: Content;
  onUpdate?: (ref: EmailEditorRef) => void;
  onReady?: (ref: EmailEditorRef) => void;
  theme?: EditorThemeInput;
  editable?: boolean;
  placeholder?: string;
  bubbleMenu?: {
    hideWhenActiveNodes?: string[];
    hideWhenActiveMarks?: string[];
  };
  extensions?: Extensions;
  onUploadImage?: (file: File) => Promise<{ url: string }>;
  className?: string;
  children?: ReactNode;
}

function buildRef(editor: Editor | null): EmailEditorRef {
  return {
    getEmail: async () => {
      if (!editor) return { html: '', text: '' };
      return composeReactEmail({ editor });
    },
    getEmailHTML: async () => {
      if (!editor) return '';
      const result = await composeReactEmail({ editor });
      return result.html;
    },
    getEmailText: async () => {
      if (!editor) return '';
      const result = await composeReactEmail({ editor });
      return result.text;
    },
    getJSON: () => editor?.getJSON() ?? { type: 'doc', content: [] },
    editor,
  };
}

function RefBridge({
  editorRef,
  onUpdateRef,
}: {
  editorRef: Ref<EmailEditorRef>;
  onUpdateRef: React.RefObject<((ref: EmailEditorRef) => void) | undefined>;
}) {
  const { editor } = useCurrentEditor();

  const emailEditorRef = useMemo(() => buildRef(editor), [editor]);

  useImperativeHandle(editorRef, () => emailEditorRef, [emailEditorRef]);

  useEffect(() => {
    if (!editor) return;

    const handler = () => {
      onUpdateRef.current?.(emailEditorRef);
    };

    editor.on('update', handler);
    return () => {
      editor.off('update', handler);
    };
  }, [editor, emailEditorRef, onUpdateRef]);

  return null;
}

function EmailEditorReadyBridge({
  onReadyRef,
}: {
  onReadyRef: React.RefObject<((ref: EmailEditorRef) => void) | undefined>;
}) {
  const { editor } = useCurrentEditor();

  useLayoutEffect(() => {
    if (!editor) return;
    onReadyRef.current?.(buildRef(editor));
  }, [editor, onReadyRef]);

  return null;
}

function losslessRef(editor: Editor | null): EmailEditorRef {
  const html = () => (editor ? jsonToHtml(editor.getJSON()) : '');
  return {
    getEmail: async () => ({ html: html(), text: toPlainText(html()) }),
    getEmailHTML: async () => html(),
    getEmailText: async () => toPlainText(html()),
    getJSON: () => editor?.getJSON() ?? { type: 'doc', content: [] },
    editor,
  };
}

const LosslessEmailEditor = forwardRef<EmailEditorRef, EmailEditorProps>(
  (
    { content, onUpdate, onReady, editable, extensions, className, children },
    ref,
  ) => {
    const [editor, setEditor] = useState<Editor | null>(null);
    const handle = useMemo(() => losslessRef(editor), [editor]);
    useImperativeHandle(ref, () => handle, [handle]);

    const onUpdateRef = useRef(onUpdate);
    onUpdateRef.current = onUpdate;
    const onReadyRef = useRef(onReady);
    onReadyRef.current = onReady;

    useEffect(() => {
      if (!editor) return;
      const handler = () => onUpdateRef.current?.(handle);
      editor.on('update', handler);
      return () => {
        editor.off('update', handler);
      };
    }, [editor, handle]);

    return (
      <EmailFrame
        className={className}
        content={
          typeof content === 'string' || (content && !Array.isArray(content))
            ? content
            : '<p></p>'
        }
        editable={editable}
        extensions={extensions}
        onReady={(instance) => {
          setEditor(instance);
          onReadyRef.current?.(losslessRef(instance));
        }}
      >
        <BubbleMenu.Root>
          <BubbleMenu.NodeSelector />
          <BubbleMenu.ItemGroup>
            <BubbleMenu.Bold />
            <BubbleMenu.Italic />
            <BubbleMenu.Underline />
            <BubbleMenu.Strike />
            <BubbleMenu.Code />
            <BubbleMenu.Uppercase />
          </BubbleMenu.ItemGroup>
          <BubbleMenu.LinkSelector />
          <BubbleMenu.ItemGroup>
            <BubbleMenu.AlignLeft />
            <BubbleMenu.AlignCenter />
            <BubbleMenu.AlignRight />
          </BubbleMenu.ItemGroup>
        </BubbleMenu.Root>
        <SlashCommandRoot items={slashCommands} />
        {children}
      </EmailFrame>
    );
  },
);

LosslessEmailEditor.displayName = 'LosslessEmailEditor';

export const EmailEditor = forwardRef<EmailEditorRef, EmailEditorProps>(
  (props, ref) =>
    props.engine === 'lossless' ? (
      <LosslessEmailEditor {...props} ref={ref} />
    ) : (
      <ClassicEmailEditor {...props} ref={ref} />
    ),
);

EmailEditor.displayName = 'EmailEditor';

const ClassicEmailEditor = forwardRef<EmailEditorRef, EmailEditorProps>(
  (
    {
      content,
      onUpdate,
      onReady,
      theme = 'basic',
      editable = true,
      placeholder,
      bubbleMenu,
      extensions: extensionsProp,
      onUploadImage,
      className,
      children,
    },
    ref,
  ) => {
    const onUpdateRef = useRef(onUpdate);
    onUpdateRef.current = onUpdate;

    const onReadyRef = useRef(onReady);
    onReadyRef.current = onReady;

    const imageExtension = useMemo(() => {
      if (!onUploadImage) return null;
      return createImageExtension({ uploadImage: onUploadImage });
    }, [onUploadImage]);

    const extensions = useMemo(() => {
      const base = extensionsProp ?? [
        StarterKit.configure(),
        Placeholder.configure({
          placeholder:
            placeholder ??
            (({ node }) => {
              if (node.type.name === 'heading') {
                return `Heading ${node.attrs.level}`;
              }
              return "Press '/' for commands";
            }),
          includeChildren: true,
        }),
        EmailTheming.configure({ theme }),
      ];

      return imageExtension ? [...base, imageExtension] : base;
    }, [extensionsProp, theme, placeholder, imageExtension]);

    const editorProps: UseEditorOptions['editorProps'] = useMemo(
      () => ({
        handlePaste: createPasteHandler({
          extensions,
        }),
      }),
      [extensions],
    );

    return (
      <EditorProvider
        key={typeof theme === 'string' ? theme : JSON.stringify(theme)}
        extensions={extensions}
        content={content}
        editable={editable}
        immediatelyRender={false}
        editorProps={editorProps}
        editorContainerProps={{ className }}
      >
        <RefBridge editorRef={ref} onUpdateRef={onUpdateRef} />
        <EmailEditorReadyBridge onReadyRef={onReadyRef} />
        <BubbleMenu
          hideWhenActiveNodes={
            bubbleMenu?.hideWhenActiveNodes ?? ['button', 'horizontalRule']
          }
          hideWhenActiveMarks={bubbleMenu?.hideWhenActiveMarks ?? ['link']}
        />
        <BubbleMenu.LinkDefault />
        <BubbleMenu.ButtonDefault />
        <BubbleMenu.ImageDefault />
        <SlashCommandRoot />
        {children}
      </EditorProvider>
    );
  },
);

ClassicEmailEditor.displayName = 'ClassicEmailEditor';
