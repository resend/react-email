import type { Editor } from '@tiptap/core';
import { commands, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { EmailEditor, type EmailEditorRef } from '../email-editor';
import { BubbleMenu } from '../ui/bubble-menu';
import { templateNames } from './baseline';
import { EmailFrame } from './frame';
import { jsonToHtml } from './html';

declare module 'vitest/browser' {
  interface BrowserCommands {
    baseline: (name: string) => Promise<string>;
  }
}

// Larger than the headless window and Vitest scales the page down, hiding differences.
const WIDTH = 700;
const HEIGHT = 700;

async function settle(frame: HTMLIFrameElement) {
  const document = frame.contentDocument!;
  // Chromium picks the resampling quality of scaled images per paint, which
  // makes two identical documents differ; nearest-neighbour is deterministic.
  const style = document.createElement('style');
  style.textContent = 'img{image-rendering:pixelated}';
  document.head.append(style);
  await document.fonts.ready;
  await Promise.all(
    Array.from(document.images, (image) => image.decode().catch(() => {})),
  );
  await new Promise((resolve) => requestAnimationFrame(resolve));
  return document.documentElement.scrollHeight;
}

async function pixels(frame: HTMLIFrameElement, other: HTMLIFrameElement) {
  other.style.visibility = 'hidden';
  frame.style.visibility = 'visible';
  const { base64 } = await page.screenshot({ element: frame, base64: true });
  const bitmap = await createImageBitmap(
    await (await fetch(`data:image/png;base64,${base64}`)).blob(),
  );
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext('2d')!;
  context.drawImage(bitmap, 0, 0);
  return context.getImageData(0, 0, bitmap.width, bitmap.height);
}

function difference(a: ImageData, b: ImageData) {
  if (a.width !== b.width || a.height !== b.height) {
    return `size ${a.width}x${a.height} vs ${b.width}x${b.height}`;
  }
  let count = 0;
  const box = { left: a.width, top: a.height, right: 0, bottom: 0 };
  for (let index = 0; index < a.data.length; index += 4) {
    if (
      a.data[index] !== b.data[index] ||
      a.data[index + 1] !== b.data[index + 1] ||
      a.data[index + 2] !== b.data[index + 2]
    ) {
      count++;
      const x = (index / 4) % a.width;
      const y = Math.floor(index / 4 / a.width);
      box.left = Math.min(box.left, x);
      box.right = Math.max(box.right, x);
      box.top = Math.min(box.top, y);
      box.bottom = Math.max(box.bottom, y);
    }
  }
  return count ? `${count} pixels differ within ${JSON.stringify(box)}` : '';
}

async function compare(
  html: string,
  editable: boolean,
  edit?: (editor: Editor) => Promise<void>,
) {
  // Both frames sit at the same spot, rasterization depends on page position.
  const style = {
    position: 'absolute',
    top: 0,
    left: 0,
    width: WIDTH,
    height: HEIGHT,
    border: 0,
  } as const;
  let editor: Editor | undefined;
  const frames = (email: string) => (
    <div>
      <iframe title="email" data-testid="email" srcDoc={email} style={style} />
      <EmailFrame
        data-testid="editor"
        content={html}
        editable={editable}
        onReady={(instance) => {
          editor = instance;
        }}
        style={style}
      />
    </div>
  );
  const screen = await render(frames(html));
  await expect
    .poll(() => editor?.view.dom.childElementCount)
    .toBeGreaterThan(0);
  const email = screen.getByTestId('email').element() as HTMLIFrameElement;
  const canvas = screen.getByTestId('editor').element() as HTMLIFrameElement;
  const loaded = () =>
    new Promise((resolve) =>
      email.addEventListener('load', resolve, { once: true }),
    );
  if (edit) {
    await edit(editor!);
    const reloaded = loaded();
    await screen.rerender(frames(jsonToHtml(editor!.getJSON())));
    await reloaded;
  } else if (email.contentDocument?.readyState !== 'complete') {
    await loaded();
  }
  const height = await settle(email);
  expect(await settle(canvas)).toBe(height);
  let result = '';
  for (let top = 0; top < height && !result; top += HEIGHT) {
    email.contentWindow!.scrollTo(0, top);
    canvas.contentWindow!.scrollTo(0, top);
    // Images paint a frame or two after they decode, so a mismatch gets retried.
    for (let attempt = 0; attempt < 3 && (attempt === 0 || result); attempt++) {
      await new Promise((resolve) => setTimeout(resolve, attempt * 150));
      const expected = await pixels(email, canvas);
      expect(expected.width).toBeGreaterThanOrEqual(WIDTH);
      result = difference(expected, await pixels(canvas, email));
    }
    if (result) result += ` at scroll ${top}`;
  }
  const output = jsonToHtml(editor!.getJSON());
  await screen.unmount();
  return { result, output };
}

beforeAll(() => page.viewport(WIDTH, HEIGHT));

describe('the editor canvas renders exactly what the email renders', () => {
  it.each(templateNames)('%s', async (name) => {
    const html = await commands.baseline(name);
    const preview = await compare(html, false);
    expect(preview.result, 'read-only preview').toBe('');
    const editing = await compare(html, true);
    expect(editing.result, 'editable canvas').toBe('');
    expect(editing.output).toBe(preview.output);
  });
});

describe('editing in the canvas', () => {
  it('still renders exactly what the edited email renders', async () => {
    const html = await commands.baseline('01-Barebone/welcome.tsx');
    const { result, output } = await compare(html, true, async (editor) => {
      let end = 0;
      editor.state.doc.descendants((node, position) => {
        if (!end && node.type.name === 'heading') {
          end = position + node.nodeSize - 1;
        }
      });
      // Tiptap's focus command is a no-op here: an iframe's body is always
      // its document's active element, so the editor looks focused already.
      editor.commands.setTextSelection(end);
      editor.view.focus();
      await expect.poll(() => document.activeElement?.tagName).toBe('IFRAME');
      const heading = editor.view.dom.querySelector('h1');
      await expect.poll(() => heading?.style.whiteSpace).toBe('pre-wrap');
      await userEvent.keyboard(' and typed{Enter}A new paragraph');
      expect(heading?.style.whiteSpace).toBe('');
      editor.chain().selectParentNode().toggleBold().run();
      // A leftover selection highlight would be painted over the text.
      editor.chain().setTextSelection(end).blur().run();
    });

    expect(output).not.toBe(html);
    expect(output).toMatch(
      / and typed<\/h1><p><strong>A new paragraph<\/strong><\/p>/,
    );
    expect(result).toBe('');
  });
});

describe('names that shadow DOM properties', () => {
  it.each([
    '<p>hello</p><form name="getSelection"><p>inside</p></form>',
    '<p>hello <img name="getSelection" alt="x"></p>',
    '<p>hello <img name="createElement" id="head" alt="x"></p>',
    '<p>hello</p><form><p>inside</p><input name="childNodes"></form>',
    '<p>hello</p><form><p>inside</p><input id="nodeType"></form>',
    '<p>hello</p><form><p>inside</p><input name="parentNode"></form>',
    '<p>hello</p><form><p>inside</p><input name="other"></form>',
  ])('opens and edits %s', async (html) => {
    let editor: Editor | undefined;
    const screen = await render(
      <EmailFrame
        content={html}
        css="p{margin:0}"
        style={{ width: WIDTH, height: HEIGHT, border: 0 }}
        onReady={(instance) => {
          editor = instance;
        }}
      />,
    );
    await expect.poll(() => editor?.view.dom.childElementCount).toBeTruthy();
    const instance = editor!;
    const source = html.replace(/(<(?:img|input)[^>]*)>/g, '$1/>');
    expect(jsonToHtml(instance.getJSON())).toBe(source);
    instance.commands.setTextSelection(6);
    instance.view.focus();
    await expect.poll(() => document.activeElement?.tagName).toBe('IFRAME');
    await userEvent.keyboard('XY{Enter}Z');
    expect(jsonToHtml(instance.getJSON())).toBe(
      source.replace('hello', 'helloXY</p><p>Z'),
    );
    await screen.unmount();
  });
});

// Tiptap's bubble menu repositions on a 250ms debounce that it does not cancel
// when the editor is destroyed, so it has to run out before unmounting.
const idle = () => new Promise((resolve) => setTimeout(resolve, 400));

describe('editor UI inside the canvas', () => {
  it('shows the existing bubble menu over a selection and applies it', async () => {
    let editor: Editor | undefined;
    const screen = await render(
      <EmailFrame
        content="<p>hello world</p>"
        onReady={(instance) => {
          editor = instance;
        }}
        style={{ width: WIDTH, height: 300, border: 0 }}
      >
        <BubbleMenu.Root>
          <BubbleMenu.Bold />
        </BubbleMenu.Root>
      </EmailFrame>,
    );
    await expect
      .poll(() => editor?.view.dom.childElementCount)
      .toBeGreaterThan(0);
    const canvas = editor!.view.dom.ownerDocument;
    const button = () =>
      canvas.querySelector<HTMLElement>('[data-re-bubble-menu] button');
    editor!.view.focus();
    editor!.commands.setTextSelection({ from: 1, to: 6 });
    await expect
      .poll(() => {
        const element = button();
        return element && getComputedStyle(element).visibility === 'visible'
          ? element.getBoundingClientRect().width
          : 0;
      })
      .toBeGreaterThan(0);
    const paragraph = canvas.querySelector('p')!.getBoundingClientRect();
    expect(button()!.getBoundingClientRect().top).toBeGreaterThan(
      paragraph.top,
    );
    button()!.click();
    expect(jsonToHtml(editor!.getJSON())).toBe(
      '<p><strong>hello</strong> world</p>',
    );
    await idle();
    await screen.unmount();
  });

  it('styles the bubble menu inside the frame with the theme of the host page', async () => {
    let handle: EmailEditorRef | undefined;
    const screen = await render(
      <EmailEditor
        engine="lossless"
        content="<p>hello world</p>"
        onReady={(ref) => {
          handle = ref;
        }}
      />,
    );
    await expect
      .poll(() => handle?.editor?.view.dom.childElementCount)
      .toBeGreaterThan(0);
    const editor = handle!.editor!;
    const menu = () =>
      editor.view.dom.ownerDocument.querySelector<HTMLElement>(
        '[data-re-bubble-menu]',
      );
    editor.view.focus();
    editor.commands.setTextSelection({ from: 1, to: 6 });
    await expect
      .poll(() => {
        const element = menu();
        return element && getComputedStyle(element).visibility === 'visible'
          ? element.getBoundingClientRect().width
          : 0;
      })
      .toBeGreaterThan(0);
    const style = getComputedStyle(menu()!);
    expect(style.display).toBe('flex');
    expect(style.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
    expect(await handle!.getEmailHTML()).toBe('<p>hello world</p>');
    await idle();
    await screen.unmount();
  });

  it('runs the existing EmailEditor on the lossless engine', async () => {
    const html = await commands.baseline('01-Barebone/welcome.tsx');
    let handle: EmailEditorRef | undefined;
    const screen = await render(
      <div style={{ paddingTop: 40, paddingLeft: 30 }}>
        <EmailEditor
          engine="lossless"
          content={html}
          onReady={(ref) => {
            handle = ref;
          }}
        />
      </div>,
    );
    await expect
      .poll(() => handle?.editor?.view.dom.childElementCount)
      .toBeGreaterThan(0);
    const editor = handle!.editor!;
    expect(await handle!.getEmailHTML()).toBe(html);

    let end = 0;
    editor.state.doc.descendants((node, position) => {
      if (!end && node.type.name === 'heading') {
        end = position + node.nodeSize - 1;
      }
    });
    editor.commands.setTextSelection(end);
    editor.view.focus();
    await expect.poll(() => document.activeElement?.tagName).toBe('IFRAME');
    await userEvent.keyboard('{Enter}/');
    const item = () => document.querySelector('[data-re-slash-command-item]');
    await expect
      .poll(() => item()?.getBoundingClientRect().width)
      .toBeGreaterThan(0);
    const caret = editor.view.coordsAtPos(editor.state.selection.from);
    const frame = editor.view.dom.ownerDocument.defaultView!.frameElement!;
    expect(item()!.getBoundingClientRect().top).toBeGreaterThan(
      frame.getBoundingClientRect().top + caret.top,
    );
    await userEvent.keyboard('button');
    await expect
      .poll(() =>
        Array.from(
          document.querySelectorAll('[data-re-slash-command-item]'),
          (element) => element.textContent,
        ).join(),
      )
      .toMatch(/^Button[^,]*$/);
    await userEvent.keyboard('{Enter}');
    await expect
      .poll(() => handle!.getEmailHTML())
      .toContain('</h1><a href="#"');

    await idle();
    await screen.unmount();
  });
});
