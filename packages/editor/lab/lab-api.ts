import type { Editor, JSONContent } from '@tiptap/core';

export interface LabApi {
  mode: 'legacy' | 'email';
  editor: Editor;
  /** What autosave does: serialize the document and compose the sent HTML. */
  autosave: () => Promise<{ json: JSONContent; html: string }>;
  /** Milliseconds spent converting legacy JSON to the email model. */
  convertMs: number;
}

declare global {
  interface Window {
    __lab?: LabApi;
    __labLoad?: JSONContent;
    __t0?: number;
    __labReady?: { openMs: number; convertMs: number };
    __compose?: (annotate?: boolean, pretty?: boolean) => Promise<string>;
    __autosave?: () => Promise<Record<string, number>>;
    __focusEnd?: () => void;
  }
}

const twoFrames = () =>
  new Promise<void>((done) =>
    requestAnimationFrame(() => requestAnimationFrame(() => done())),
  );

/** Hooks for the shared engine benchmark in
 * /mnt/project-files/broadcast-editor-engine-bench (see its README). */
export function publish(api: LabApi) {
  window.__lab = api;
  window.__compose = async () => (await api.autosave()).html;
  window.__autosave = async () => {
    const start = performance.now();
    const json = JSON.stringify(api.editor.getJSON());
    const serialized = performance.now();
    const { html } = await api.autosave();
    const end = performance.now();
    return {
      totalMs: end - start,
      serializeMs: serialized - start,
      renderHtmlMs: end - serialized,
      jsonBytes: json.length,
      htmlBytes: html.length,
    };
  };
  window.__focusEnd = () => {
    let last = 1;
    api.editor.state.doc.descendants((node, pos) => {
      if (node.isTextblock) last = pos + node.nodeSize - 1;
    });
    api.editor.chain().focus().setTextSelection(last).run();
  };
  twoFrames().then(() => {
    window.__labReady = {
      openMs: performance.now() - (window.__t0 ?? 0),
      convertMs: api.convertMs,
    };
  });
  window.dispatchEvent(new CustomEvent('lab-ready'));
}
