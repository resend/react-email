import { type AnyExtension, Editor, type JSONContent } from '@tiptap/core';
import Collaboration from '@tiptap/extension-collaboration';
import { DOMParser, DOMSerializer } from '@tiptap/pm/model';
import * as Y from 'yjs';
import cart from './__fixtures__/cart-legacy.json';
import { convertLegacyDocument, EmailModelKit, renderEmail } from './index';

const cartDoc = () => convertLegacyDocument(cart as JSONContent);

function createEditor(
  content: JSONContent,
  extensions: AnyExtension[] = [EmailModelKit],
) {
  const element = document.createElement('div');
  document.body.appendChild(element);
  return new Editor({
    element,
    extensions,
    content,
    enableContentCheck: true,
    onContentError: ({ error }) => {
      throw error;
    },
  });
}

function findPos(editor: Editor, type: string, index = 0) {
  const found: number[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === type) found.push(pos);
  });
  return found[index]!;
}

function textEnd(editor: Editor, text: string) {
  let end = -1;
  editor.state.doc.descendants((node, pos) => {
    if (node.isText && node.text?.includes(text)) end = pos + node.nodeSize;
  });
  return end;
}

describe('legacy conversion', () => {
  it('promotes Global CSS fonts and heading weight into typed theme settings', () => {
    const body = cartDoc().content![0]!;
    expect(body.attrs).toMatchObject({
      width: 640,
      fontFamily: "'Inter', Helvetica, Arial, sans-serif",
      headingFontFamily: "'Instrument Serif', Georgia, serif",
      headingWeight: 400,
      customCss: '',
    });
    expect(body.attrs!.fonts).toHaveLength(2);
  });

  it('keeps column widths as numbers and drops the invisible filler paragraphs', () => {
    const row = cartDoc().content![0]!.content![0]!.content!.find(
      (node) => node.type === 'emailRow',
    )!;
    expect(row.content!.map((column) => column.attrs!.width)).toEqual([
      214, 300,
    ]);
    expect(row.content![0]!.content!.map((node) => node.type)).toEqual([
      'emailImage',
    ]);
  });

  it('flattens a 1,001-level nested import into a bounded tree', () => {
    let inner: JSONContent = {
      type: 'paragraph',
      content: [{ type: 'text', text: 'deep' }],
    };
    for (let level = 0; level < 1001; level++) {
      inner = { type: 'section', content: [inner] };
    }
    const converted = convertLegacyDocument({
      type: 'doc',
      content: [{ type: 'container', content: [inner] }],
    });
    let maxDepth = 0;
    const walk = (node: JSONContent, depth: number) => {
      maxDepth = Math.max(maxDepth, depth);
      for (const child of node.content ?? []) walk(child, depth + 1);
    };
    walk(converted, 0);
    expect(maxDepth).toBeLessThanOrEqual(8);
    const editor = createEditor(converted);
    expect(editor.state.doc.textContent).toBe('deep');
    editor.destroy();
  });
});

describe('sent email', () => {
  it('renders typed sizes into the HTML without editor-only styles', async () => {
    const { html } = await renderEmail(cartDoc());
    expect(html).toContain('width="214"');
    expect(html).toContain('width:514px;table-layout:fixed');
    expect(html).toContain("@font-face{font-family:'Instrument Serif'");
    expect(html).not.toMatch(/flex:\s*none/);
    expect(html).toMatch(/<h3 style="[^"]*font-weight:400/);
  });

  it('renders an empty paragraph with the same line the canvas shows', async () => {
    const { html } = await renderEmail({
      type: 'doc',
      content: [
        {
          type: 'emailBody',
          content: [{ type: 'emailSection', content: [{ type: 'paragraph' }] }],
        },
      ],
    });
    expect(html).toMatch(/<p style="[^"]*"><br\/><\/p>/);
  });

  it('renders on the server without an editor instance', async () => {
    const started = performance.now();
    const { html, text } = await renderEmail(cartDoc());
    expect(performance.now() - started).toBeLessThan(2000);
    expect(text.toLowerCase()).toContain('daily c serum');
    expect(html.startsWith('<!DOCTYPE html')).toBe(true);
  });
});

describe('canvas theme', () => {
  it('applies the theme as one stylesheet scoped to the email body', () => {
    const editor = createEditor(cartDoc());
    const styles = Array.from(document.head.querySelectorAll('style'))
      .map((style) => style.textContent)
      .join('\n');
    expect(styles).toContain("@font-face{font-family:'Instrument Serif'");
    expect(styles).toMatch(
      /\[data-email-body="\d+"\] h3\{[^}]*font-weight:400/,
    );
    editor.destroy();
  });
});

describe('editing parity', () => {
  it('undoes and redoes a layout change and typing', () => {
    const editor = createEditor(cartDoc());
    const pos = findPos(editor, 'emailColumn');
    editor.commands.setEmailNodeAttrs(pos, { paddingRight: 12 });
    expect(editor.state.doc.nodeAt(pos)!.attrs.paddingRight).toBe(12);
    editor.commands.undo();
    expect(editor.state.doc.nodeAt(pos)!.attrs.paddingRight).toBe(36);
    editor.commands.redo();
    expect(editor.state.doc.nodeAt(pos)!.attrs.paddingRight).toBe(12);

    const end = textEnd(editor, 'Daily C Serum');
    editor.chain().setTextSelection(end).insertContent('!').run();
    expect(editor.state.doc.textContent).toContain('Daily C Serum!');
    editor.commands.undo();
    expect(editor.state.doc.textContent).not.toContain('Daily C Serum!');
    editor.destroy();
  });

  it('inserts sections, rows, images, buttons and dividers', () => {
    const editor = createEditor(cartDoc());
    const end = textEnd(editor, 'Your cart still holds');
    editor.chain().setTextSelection(end).insertEmailRow(3).run();
    editor.chain().setTextSelection(end).insertEmailButton('Checkout').run();
    editor.chain().setTextSelection(end).insertEmailDivider().run();
    editor
      .chain()
      .setTextSelection(end)
      .insertEmailImage({ src: 'https://example.com/a.png', width: 100 })
      .run();
    editor.chain().setTextSelection(end).insertEmailSection().run();
    const json = JSON.stringify(editor.getJSON());
    expect(json.match(/"emailRow"/g)).toHaveLength(3);
    expect(json).toContain('Checkout');
    expect(json).toContain('emailDivider');
    expect(json).toContain('https://example.com/a.png');
    expect(editor.getJSON().content![0]!.content).toHaveLength(2);
    editor.destroy();
  });

  it('copies and pastes layout blocks with their typed attributes', () => {
    const editor = createEditor(cartDoc());
    const pos = findPos(editor, 'emailRow');
    const row = editor.state.doc.nodeAt(pos)!;
    const dom = DOMSerializer.fromSchema(editor.schema).serializeFragment(
      editor.state.doc.slice(pos, pos + row.nodeSize).content,
    );
    const container = document.createElement('div');
    container.appendChild(dom);
    const parsed = DOMParser.fromSchema(editor.schema).parseSlice(container);
    expect(parsed.content.firstChild!.type.name).toBe('emailRow');
    expect(parsed.content.firstChild!.toJSON()).toEqual(row.toJSON());
    editor.destroy();
  });

  it('applies an AI full-document edit, its streamed partials, and reverts it in one undo', () => {
    const editor = createEditor(cartDoc());
    const before = editor.getJSON();
    const generated = cartDoc();
    const section = generated.content![0]!.content![0]!;
    section.content!.push({
      type: 'emailButton',
      attrs: { href: 'https://example.com/checkout', align: 'center' },
      content: [{ type: 'text', text: 'Finish checkout' }],
    });
    for (let size = 1; size <= section.content!.length; size++) {
      const partial = structuredClone(generated);
      partial.content![0]!.content![0]!.content = section.content!.slice(
        0,
        size,
      );
      expect(() => editor.schema.nodeFromJSON(partial).check()).not.toThrow();
    }
    editor.commands.setContent(generated);
    expect(editor.state.doc.textContent).toContain('Finish checkout');
    editor.commands.undo();
    expect(editor.getJSON()).toEqual(before);
    editor.destroy();
  });

  it('syncs layout and text edits between two collaborators', () => {
    const kit = EmailModelKit.configure({ undoRedo: false });
    const server = new Y.Doc();
    const seed = createEditor(null as unknown as JSONContent, [
      kit,
      Collaboration.configure({ document: server }),
    ]);
    seed.commands.setContent(cartDoc());
    seed.destroy();

    const docA = new Y.Doc();
    const docB = new Y.Doc();
    Y.applyUpdate(docA, Y.encodeStateAsUpdate(server));
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(server));
    docA.on('update', (update: Uint8Array) => Y.applyUpdate(docB, update));
    docB.on('update', (update: Uint8Array) => Y.applyUpdate(docA, update));
    const a = createEditor(null as unknown as JSONContent, [
      kit,
      Collaboration.configure({ document: docA }),
    ]);
    const b = createEditor(null as unknown as JSONContent, [
      kit,
      Collaboration.configure({ document: docB }),
    ]);
    expect(a.state.doc.textContent).toContain('Daily C Serum');
    expect(b.getJSON()).toEqual(a.getJSON());

    a.commands.setEmailNodeAttrs(findPos(a, 'emailColumn', 1), { width: 280 });
    const end = textEnd(b, 'Daily C Serum');
    b.chain().setTextSelection(end).insertContent(' Plus').run();
    expect(a.getJSON()).toEqual(b.getJSON());
    expect(b.state.doc.nodeAt(findPos(b, 'emailColumn', 1))!.attrs.width).toBe(
      280,
    );
    expect(a.state.doc.textContent).toContain('Daily C Serum Plus');

    a.commands.undo();
    expect(b.state.doc.nodeAt(findPos(b, 'emailColumn', 1))!.attrs.width).toBe(
      300,
    );
    expect(b.state.doc.textContent).toContain('Daily C Serum Plus');
    a.destroy();
    b.destroy();
  });
});

describe('spaces', () => {
  it('keeps typed runs of spaces visible in the email without pre-wrap', async () => {
    const { html } = await renderEmail({
      type: 'doc',
      content: [
        {
          type: 'emailBody',
          content: [
            {
              type: 'emailSection',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: ' a   b' }],
                },
              ],
            },
          ],
        },
      ],
    });
    expect(html).toContain('<p style="margin:0"> a   b</p>');
  });
});
