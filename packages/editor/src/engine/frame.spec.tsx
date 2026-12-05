import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, render as mount } from '@testing-library/react';
import { Editor } from '@tiptap/core';
import { EditorProvider, useCurrentEditor } from '@tiptap/react';
import { createRef, type ReactElement } from 'react';
import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { Button, Heading, Hr, Text } from 'react-email';
import { EmailEditor } from '../email-editor/email-editor';
import { StarterKit } from '../extensions';
import { BUTTON, DIVIDER, H1, H2, H3, TEXT } from '../ui/slash-command';
import { SlashCommandRoot } from '../ui/slash-command/root';
import { EmailEngine } from './extensions';
import { EmailFrame } from './frame';
import * as html from './html';
import { slashCommands } from './slash-commands';

const floating = vi.hoisted(() => {
  const state = {
    stub: false,
    reference: null as { getBoundingClientRect: () => DOMRect } | null,
  };
  const stubbed = {
    refs: {
      setReference: (value: typeof state.reference) => {
        state.reference = value;
      },
      setFloating: () => {},
    },
    floatingStyles: {},
    update: () => {},
  };
  return { state, stubbed };
});

vi.mock('@floating-ui/react-dom', async (original) => {
  const actual = await original<typeof import('@floating-ui/react-dom')>();
  return {
    ...actual,
    useFloating: (...args: Parameters<typeof actual.useFloating>) => {
      const real = actual.useFloating(...args);
      return floating.state.stub ? floating.stubbed : real;
    },
  };
});

const editors: Editor[] = [];

const edit = (content: string) => {
  const editor = new Editor({
    extensions: [EmailEngine],
    content: html.htmlToJson(content),
  });
  editors.push(editor);
  return editor;
};
const output = (editor: Editor) => html.jsonToHtml(editor.getJSON());

async function load(iframe: HTMLIFrameElement) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    iframe.dispatchEvent(new Event('load'));
  });
}

afterEach(() => {
  cleanup();
  for (const editor of editors.splice(0)) editor.destroy();
  floating.state.stub = false;
  floating.state.reference = null;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('EmailFrame', () => {
  it('does not accept a ref it cannot forward', () => {
    const ref = createRef<HTMLIFrameElement>();
    expect(
      // @ts-expect-error the frame keeps its own ref, the editor comes from onReady
      <EmailFrame ref={ref} content="<p>x</p>" />,
    ).toBeTruthy();
  });

  it('does not parse the content again on re-render', () => {
    const spy = vi.spyOn(html, 'htmlToJson');
    const content =
      '<!DOCTYPE html><html><head></head><body><p>hello</p></body></html>';
    const view = mount(<EmailFrame content={content} />);
    const parses = spy.mock.calls.length;
    view.rerender(<EmailFrame content={content} title="again" />);
    view.rerender(<EmailFrame content={content} title="and again" />);
    expect(spy.mock.calls.length).toBe(parses);
  });

  it('server-renders the lossless editor without a DOM parser', () => {
    vi.stubGlobal('DOMParser', undefined);
    const doctype =
      '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">';
    const document = renderToString(
      <EmailEditor
        engine="lossless"
        content={`<!-- lead -->\n${doctype}<html><head></head><body><p>Hi</p></body></html>`}
      />,
    );
    expect(document).toContain('<iframe');
    expect(document).toContain('DTD XHTML 1.0 Transitional');
    const fragment = renderToString(
      <EmailEditor engine="lossless" content="<p>Hi</p>" />,
    );
    expect(fragment).toContain('srcDoc="&lt;!DOCTYPE html&gt;&lt;html&gt;');
  });

  it('takes the doctype of the frame from the email', () => {
    const doctype = '<!DOCTYPE html PUBLIC "-//W3C//DTD HTML 4.01//EN">';
    const srcDoc = (content: string | ReturnType<typeof html.htmlToJson>) => {
      const view = mount(<EmailFrame content={content} />);
      const value = view.container.querySelector('iframe')!.srcdoc;
      view.unmount();
      return value;
    };
    const email = `${doctype}<html><head></head><body><p>a</p></body></html>`;
    expect(srcDoc(email).startsWith(`${doctype}<html>`)).toBe(true);
    expect(srcDoc(html.htmlToJson(email))).toBe(srcDoc(email));
    const xhtml =
      '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">';
    for (const content of [
      `<?xml version="1.0" encoding="UTF-8"?>${xhtml}<html><head></head><body><p>x</p></body></html>`,
      `${xhtml}<head><title>t</title></head><body><p>x</p></body>`,
      `${xhtml}<body bgcolor="#fff"><p>x</p></body>`,
    ]) {
      expect(srcDoc(content).startsWith(`${xhtml}<html>`), content).toBe(true);
      expect(srcDoc(html.htmlToJson(content)), content).toBe(srcDoc(content));
    }
    expect(srcDoc(`${doctype}<p>a</p>`).startsWith(`${doctype}<html>`)).toBe(
      true,
    );
    for (const content of [
      '<p>a</p>',
      `<p>a</p>${doctype}`,
      `<html><body><p>${doctype.replaceAll('<', '&lt;')}</p><!-- ${doctype} --></body></html>`,
    ]) {
      expect(srcDoc(content).startsWith('<!DOCTYPE html><html>')).toBe(true);
    }
  });

  it('finds the doctype in linear time behind a run of comments', () => {
    const start = performance.now();
    renderToString(
      <EmailFrame
        content={`${'<!---->'.repeat(20000)}<html><body>x</body></html>`}
      />,
    );
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('keeps canvas edits when the frame css changes', async () => {
    const ready: Editor[] = [];
    const onReady = (editor: Editor) => ready.push(editor);
    const view = mount(
      <EmailFrame
        content="<p>hello</p>"
        css=".a{color:red}"
        onReady={onReady}
      />,
    );
    const iframe = view.container.querySelector('iframe')!;
    await load(iframe);
    ready[0].commands.insertContentAt(1, 'EDIT ');
    const srcDoc = iframe.getAttribute('srcdoc');
    view.rerender(
      <EmailFrame
        content="<p>hello</p>"
        css=".a{color:blue}"
        onReady={onReady}
      />,
    );
    await load(iframe);
    expect(iframe.getAttribute('srcdoc')).toBe(srcDoc);
    expect(ready).toHaveLength(1);
    expect(ready[0].isDestroyed).toBe(false);
    expect(ready[0].getText()).toBe('EDIT hello');
    const head = iframe.contentDocument!.head.textContent;
    expect(head).toContain('.a{color:blue}');
    expect(head).not.toContain('.a{color:red}');
    expect(html.jsonToHtml(ready[0].getJSON())).toBe('<p>EDIT hello</p>');
  });

  it('cannot close the frame style element from the css prop', async () => {
    const css = 'a{}</s</styletyle><script>window.pwned = 1</script>';
    const view = mount(<EmailFrame content="<p>a</p>" css={css} />);
    const iframe = view.container.querySelector('iframe')!;
    const srcDoc = iframe.getAttribute('srcdoc')!;
    expect(
      new DOMParser()
        .parseFromString(srcDoc, 'text/html')
        .querySelectorAll('script'),
    ).toHaveLength(0);
    expect(srcDoc.match(/<\/style/gi)).toHaveLength(1);
    await load(iframe);
    const canvas = iframe.contentDocument!;
    expect(canvas.querySelectorAll('script')).toHaveLength(0);
    expect(canvas.head.lastElementChild?.textContent).toBe(css);
  });

  it('brings the editor UI styles of the host page into the frame', async () => {
    const theme = document.createElement('style');
    theme.textContent =
      ':root{--re-bg:#fff}[data-re-bubble-menu]{display:flex;background:var(--re-bg)}.tiptap [data-re-x]{color:red}p{color:blue}@media (prefers-color-scheme: dark){:root{--re-bg:#000}}';
    document.head.append(theme);
    let editor: Editor | undefined;
    const view = mount(
      <EmailFrame
        content="<p>hello</p>"
        onReady={(instance) => {
          editor = instance;
        }}
      />,
    );
    const iframe = view.container.querySelector('iframe')!;
    await load(iframe);
    theme.remove();
    const head = iframe.contentDocument!.head.textContent.replace(/\s/g, '');
    expect(head).toContain('[data-re-bubble-menu]{display:flex;');
    expect(head).not.toContain('color:red');
    expect(head).not.toContain('color:blue');
    expect(head).not.toContain(':root');
    expect(html.jsonToHtml(editor!.getJSON())).toBe('<p>hello</p>');
  });

  it('gives the frame the theme the host resolves, not the host rules', async () => {
    // happy-dom does not inherit custom properties, so the rules name the iframe.
    const theme = document.createElement('style');
    theme.textContent =
      ':root{--re-bg:#fff}.dark iframe{--re-bg:#1c1c1c}.mine > iframe{--re-text:#abc}body{--re-border:#000;background:#000}';
    document.head.append(theme);
    document.documentElement.className = 'dark';
    const view = mount(
      <div className="mine">
        <EmailFrame content="<p>hello</p>" />
      </div>,
    );
    const iframe = view.container.querySelector('iframe')!;
    await load(iframe);
    theme.remove();
    document.documentElement.className = '';
    const canvas = iframe.contentDocument!;
    const root = canvas.documentElement.style;
    expect(root.getPropertyValue('--re-bg')).toBe('#1c1c1c');
    expect(root.getPropertyValue('--re-text')).toBe('#abc');
    expect(canvas.head.textContent).not.toContain('background');
  });
});

describe('EmailEditor on the lossless engine', () => {
  it('opens an array of blocks instead of an empty document', async () => {
    let editor: Editor | null = null;
    const view = mount(
      <EmailEditor
        engine="lossless"
        content={[
          {
            type: 'paragraph',
            attrs: { tag: 'p' },
            content: [{ type: 'text', text: 'kept' }],
          },
        ]}
        onReady={(ref) => {
          editor = ref.editor;
        }}
      />,
    );
    await load(view.container.querySelector('iframe')!);
    expect(html.jsonToHtml(editor!.getJSON())).toBe('<p>kept</p>');
  });
});

describe('lossless slash commands', () => {
  const run = (title: string) => {
    const editor = edit('<p>/</p>');
    const item = slashCommands.find((entry) => entry.title === title);
    item!.command({ editor, range: { from: 1, to: 2 } });
    return editor;
  };

  it('lets the user type into an inserted text or heading block', () => {
    for (const [title, expected] of [
      [
        TEXT.title,
        '<p style="font-size:14px;line-height:24px;margin-top:16px;margin-bottom:16px">typed</p>',
      ],
      [H1.title, '<h1>typed</h1>'],
      [H2.title, '<h2>typed</h2>'],
      [H3.title, '<h3>typed</h3>'],
    ] as const) {
      const editor = run(title);
      expect(editor.state.selection.$from.parent.isTextblock, title).toBe(true);
      editor.commands.insertContent('typed');
      expect(output(editor), title).toBe(expected);
    }
  });

  it('inserts what each component renders without loading the server renderer', () => {
    const components: [string, ReactElement][] = [
      [TEXT.title, <Text key="text" />],
      [H1.title, <Heading as="h1" key="h1" />],
      [H2.title, <Heading as="h2" key="h2" />],
      [H3.title, <Heading as="h3" key="h3" />],
      [
        BUTTON.title,
        <Button href="#" key="button">
          Button
        </Button>,
      ],
      [DIVIDER.title, <Hr key="hr" />],
    ];
    expect(slashCommands.map((item) => item.title)).toEqual(
      components.map(([title]) => title),
    );
    for (const [title, element] of components) {
      const markup = renderToStaticMarkup(element);
      expect(output(run(title)).startsWith(markup), title).toBe(true);
    }
    const source = readFileSync(join(__dirname, 'slash-commands.tsx'), 'utf8');
    expect(source).not.toMatch(/from 'react-dom\/server'/);
  });
});

describe('slash menu position', () => {
  let editor: Editor | null = null;

  function CaptureEditor() {
    editor = useCurrentEditor().editor;
    return null;
  }

  async function type(text: string) {
    await act(async () => {
      if (!editor!.isInitialized) {
        await new Promise((resolve) => editor!.on('create', resolve));
      }
      editor!.commands.focus('end');
      editor!.commands.insertContent(text);
    });
  }

  const open = () =>
    mount(
      <EditorProvider extensions={[StarterKit]} immediatelyRender>
        <CaptureEditor />
        <SlashCommandRoot />
      </EditorProvider>,
    );

  it('ignores the frame the host page itself runs in', async () => {
    floating.state.stub = true;
    const host = document.createElement('iframe');
    host.getBoundingClientRect = () => new DOMRect(100, 200, 500, 500);
    Object.defineProperty(window, 'frameElement', {
      configurable: true,
      get: () => host,
    });
    try {
      open();
      await type('/');
      const rect = floating.state.reference!.getBoundingClientRect();
      expect([rect.x, rect.y]).toEqual([0, 0]);
    } finally {
      Reflect.deleteProperty(window, 'frameElement');
    }
  });

  it('keeps one resize observer while the query changes', async () => {
    let created = 0;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor() {
          created++;
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    open();
    await type('/');
    expect(
      document.querySelector('[data-re-slash-command-item]'),
    ).not.toBeNull();
    const before = created;
    expect(before).toBeGreaterThan(0);
    await type('b');
    await type('u');
    expect(
      document.querySelector('[data-re-slash-command-item]'),
    ).not.toBeNull();
    expect(created).toBe(before);
  });
});
