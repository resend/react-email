import { type AnyExtension, Editor, type JSONContent } from '@tiptap/core';
import { EditorContext } from '@tiptap/react';
import {
  type ComponentProps,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { EmailEngine } from './extensions';
import { htmlToJson } from './html';

// ProseMirror's cursor helpers (separator images, trailing break) are taken out
// of the flow: next to a block-level image each one would add an empty line the
// email does not have.
export const FRAME_CSS = `
.ProseMirror{outline:none}
.ProseMirror-trailingBreak:not(:only-child){display:none}
img.ProseMirror-separator{position:absolute!important;border:none!important;margin:0!important;padding:0!important;width:0!important;height:0!important}
.ProseMirror-gapcursor{display:none;pointer-events:none;position:absolute}
.ProseMirror-gapcursor:after{content:"";display:block;position:absolute;top:-2px;width:20px;border-top:1px solid black}
.ProseMirror-focused .ProseMirror-gapcursor{display:block}
`;

export interface EmailFrameProps
  extends Omit<ComponentProps<'iframe'>, 'content' | 'srcDoc' | 'children'> {
  content: string | JSONContent;
  /** Editor UI such as `<BubbleMenu />`, it reads the editor from context. */
  children?: ReactNode;
  /** Styles for that UI, the host page's stylesheets do not reach the frame. */
  css?: string;
  extensions?: AnyExtension[];
  editable?: boolean;
  onReady?: (editor: Editor) => void;
}

export function EmailFrame({
  content,
  extensions,
  editable = true,
  onReady,
  children,
  css = '',
  ...props
}: EmailFrameProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const editor = useRef<Editor | null>(null);
  const [mounted, setMounted] = useState<Editor | null>(null);
  const context = useMemo(() => ({ editor: mounted }), [mounted]);
  const latest = useRef({ content, extensions, editable, onReady });
  latest.current = { content, extensions, editable, onReady };

  const json = typeof content === 'string' ? htmlToJson(content) : content;
  const head = json.content?.[0];
  const doctype = head?.type === 'head' ? head.attrs?.doctype : '';
  const srcDoc = `${/^<!doctype[^<>]*>$/i.test(doctype) ? doctype : '<!DOCTYPE html>'}<html><head><style>${FRAME_CSS}${css.replace(/<\/style/gi, '')}</style></head><body></body></html>`;

  useEffect(() => {
    const iframe = frame.current;
    if (!iframe) return;
    const mount = () => {
      const document = iframe.contentDocument;
      // Until srcDoc loads the frame holds a throwaway about:blank document.
      if (
        document?.readyState !== 'complete' ||
        document.location.href !== 'about:srcdoc'
      ) {
        return;
      }
      const { body } = document;
      if (editor.current?.view.dom === body) return;
      editor.current?.destroy();
      const options = latest.current;
      editor.current = new Editor({
        element: { mount: body },
        injectCSS: false,
        editable: options.editable,
        extensions: options.extensions ?? [EmailEngine],
        content:
          typeof options.content === 'string'
            ? htmlToJson(options.content)
            : options.content,
      });
      setMounted(editor.current);
      options.onReady?.(editor.current);
    };
    iframe.addEventListener('load', mount);
    mount();
    return () => {
      iframe.removeEventListener('load', mount);
      editor.current?.destroy();
      editor.current = null;
      setMounted(null);
    };
  }, [srcDoc]);

  useEffect(() => {
    editor.current?.setEditable(editable);
  }, [editable]);

  return (
    <>
      <iframe title="Email" {...props} ref={frame} srcDoc={srcDoc} />
      {mounted && children ? (
        <EditorContext.Provider value={context}>
          {children}
        </EditorContext.Provider>
      ) : null}
    </>
  );
}
