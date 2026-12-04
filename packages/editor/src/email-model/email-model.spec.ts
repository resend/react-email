import { type AnyExtension, Editor, type JSONContent } from '@tiptap/core';
import Collaboration from '@tiptap/extension-collaboration';
import {
  DOMParser,
  DOMSerializer,
  type Node as ProseMirrorNode,
} from '@tiptap/pm/model';
import * as Y from 'yjs';
import cart from './__fixtures__/cart-legacy.json';
import {
  canvasThemeCss,
  convertLegacyDocument,
  EmailModelKit,
  type EmailTheme,
  mobileFontSize,
  renderEmail,
  withMobileRules,
} from './index';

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

describe('legacy conversion of real-template content', () => {
  const findAll = (node: JSONContent, type: string): JSONContent[] => [
    ...(node.type === type ? [node] : []),
    ...(node.content ?? []).flatMap((child) => findAll(child, type)),
  ];
  const convertBody = (content: JSONContent[], styles?: unknown[]) =>
    convertLegacyDocument(
      {
        type: 'doc',
        content: [
          ...(styles
            ? [{ type: 'globalContent', attrs: { data: { styles } } }]
            : []),
          { type: 'container', content },
        ],
      },
      { emoji: (name) => (name === 'tada' ? '🎉' : null) },
    );

  it('keeps emoji as text and variables as variable nodes', () => {
    const doc = convertBody([
      {
        type: 'paragraph',
        content: [
          { type: 'emoji', attrs: { name: 'tada' } },
          { type: 'emoji', attrs: { name: 'unknown_one' } },
          { type: 'text', text: ' hi ' },
          { type: 'variable', attrs: { id: '{{{first_name}}}' } },
        ],
      },
    ]);
    const [paragraph] = findAll(doc, 'paragraph');
    expect(
      paragraph!
        .content!.map((node) =>
          node.type === 'variable' ? `[${node.attrs!.id}]` : node.text,
        )
        .join(''),
    ).toBe('🎉:unknown_one: hi [{{{first_name}}}]');
  });

  it('drops a trailing line break the current email never shows', () => {
    const doc = convertBody([
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'a' }, { type: 'hardBreak' }],
      },
    ]);
    const [paragraph] = findAll(doc, 'paragraph');
    expect(paragraph!.content!.map((node) => node.type)).toEqual(['text']);
  });

  it('reads em spacing against the theme font size', () => {
    const doc = convertBody(
      [
        {
          type: 'paragraph',
          attrs: { style: 'margin-bottom: 8px' },
          content: [{ type: 'text', text: 'a' }],
        },
      ],
      [
        {
          id: 'typography',
          classReference: 'body',
          inputs: [
            { prop: 'fontSize', value: 20, unit: 'px', classReference: 'body' },
          ],
        },
      ],
    );
    expect(doc.content![0]!.attrs!.fontSize).toBe(20);
    const [paragraph] = findAll(doc, 'paragraph');
    expect(paragraph!.attrs!.paddingBottom).toBe(18);
    expect(paragraph!.attrs!.paddingTop).toBeNull();
  });

  it('carries pasted list styles and keeps full-width images unsized', () => {
    const doc = convertBody([
      {
        type: 'bulletList',
        attrs: { style: 'color: rgb(34, 34, 34); padding-bottom: 1em' },
        content: [
          {
            type: 'listItem',
            attrs: { style: 'padding: 0px' },
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: 'a' }] },
            ],
          },
        ],
      },
      { type: 'image', attrs: { src: 'https://x/y.png', width: '100%' } },
    ]);
    const [list] = findAll(doc, 'bulletList');
    expect(list!.attrs).toEqual({
      color: 'rgb(34, 34, 34)',
      paddingBottom: 14,
    });
    expect(list!.content![0]!.attrs).toEqual({ paddingTop: 0 });
    expect(findAll(doc, 'emailImage')[0]!.attrs!.width).toBeNull();
  });

  it('keeps the browser spacing around legacy dividers', () => {
    const doc = convertBody([
      { type: 'horizontalRule', attrs: { style: 'border-color: #1a1a1a' } },
    ]);
    expect(findAll(doc, 'emailDivider')[0]!.attrs).toMatchObject({
      paddingTop: 7,
      paddingBottom: 21,
      color: '#eaeaea',
    });
  });

  it('renders list styles in both the canvas and the email', async () => {
    const doc = convertBody([
      {
        type: 'bulletList',
        attrs: { style: 'color: #222222' },
        content: [
          {
            type: 'listItem',
            attrs: { style: 'padding: 0px' },
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: 'a' }] },
            ],
          },
        ],
      },
    ]);
    const { html } = await renderEmail(doc);
    expect(html).toMatch(/<ul style="[^"]*color:#222222/);
    expect(html).toMatch(/<li style="[^"]*padding-top:0px/);
    const editor = createEditor(doc);
    const dom = DOMSerializer.fromSchema(editor.schema).serializeFragment(
      editor.state.doc.content,
      { document },
    );
    const container = document.createElement('div');
    container.append(dom);
    expect(container.querySelector('ul')!.getAttribute('style')).toContain(
      'color: #222222',
    );
    editor.destroy();
  });
});

describe('sent email', () => {
  it('mirrors vertical padding as Outlook-only margins and pins line height for Outlook', async () => {
    const { html } = await renderEmail(cartDoc());
    const paragraph = /<p style="([^"]*mso-margin-top-alt[^"]*)"/.exec(
      html,
    )![1]!;
    const top = /padding-top:([\d.]+px)/.exec(paragraph)![1];
    expect(paragraph).toContain(`mso-margin-top-alt:${top}`);
    expect(html).toContain('mso-line-height-rule:exactly');
  });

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
  it('scopes every part of a grouped selector so nested lists lose their bottom padding', () => {
    const css = canvasThemeCss(
      cartDoc().content![0]!.attrs as EmailTheme,
      '.scope',
    );
    expect(css).toContain('.scope li ul,.scope li ol{padding-bottom:0;}');
  });

  it('turns a pasted image into an email image', () => {
    const editor = createEditor(cartDoc());
    const parsed = DOMParser.fromSchema(editor.schema).parse(
      Object.assign(document.createElement('div'), {
        innerHTML:
          '<img src="https://example.com/a.png" alt="pic" width="120">',
      }),
    );
    let image: ProseMirrorNode | null = null;
    parsed.descendants((node) => {
      if (node.type.name === 'emailImage') image = node;
    });
    expect((image as ProseMirrorNode | null)?.attrs).toMatchObject({
      src: 'https://example.com/a.png',
      alt: 'pic',
      width: 120,
    });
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
    expect(html).toContain('"> a   b</p>');
  });
});

describe('dashboard content blocks', () => {
  const legacy = (content: JSONContent[]): JSONContent => ({
    type: 'doc',
    content: [{ type: 'container', content }],
  });

  const converted = () =>
    convertLegacyDocument(
      legacy([
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Hi ' },
            {
              type: 'variable',
              attrs: { id: '{{{FIRST_NAME}}}', fallback: 'there' },
              marks: [{ type: 'bold' }],
            },
            {
              type: 'text',
              text: ' marked',
              marks: [{ type: 'highlight', attrs: { color: '#fef08a' } }],
            },
          ],
        },
        { type: 'htmlContent', attrs: { content: '<b>raw html</b>' } },
        {
          type: 'socialLinks',
          attrs: {
            links: { github: 'https://github.com/resend', twitter: false },
          },
        },
        {
          type: 'youtube',
          attrs: {
            internal_linkHref: 'https://www.youtube.com/watch?v=abc',
            internal_imageSource: 'https://example.com/thumb.png',
          },
        },
        {
          type: 'plot',
          attrs: {
            internal_imageSource: 'https://example.com/chart.png',
            internal_chartType: 'bar',
            internal_title: 'Monthly sends',
          },
        },
        {
          type: 'dataTable',
          attrs: { headerRow: true, striped: true, borders: 'horizontal' },
          content: [
            {
              type: 'dataTableRow',
              content: [
                {
                  type: 'dataTableCell',
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'Plan' }],
                    },
                  ],
                },
                {
                  type: 'dataTableCell',
                  attrs: { align: 'right' },
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'Price' }],
                    },
                  ],
                },
              ],
            },
            {
              type: 'dataTableRow',
              content: [
                {
                  type: 'dataTableCell',
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'Free' }],
                    },
                  ],
                },
                {
                  type: 'dataTableCell',
                  attrs: { align: 'right' },
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: '$0' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]),
    );

  it('keeps variables, embeds, custom HTML, social links and data tables', () => {
    const blocks = converted().content![0]!.content![0]!.content!;
    expect(blocks.map((block) => block.type)).toEqual([
      'paragraph',
      'emailHtml',
      'emailSocialLinks',
      'emailImage',
      'emailImage',
      'emailTable',
    ]);
    expect(blocks[0]!.content![1]).toMatchObject({
      type: 'variable',
      attrs: { id: '{{{FIRST_NAME}}}', fallback: 'there' },
      marks: [{ type: 'bold' }],
    });
    expect(blocks[2]!.attrs).toEqual({
      links: { github: 'https://github.com/resend' },
    });
    expect(blocks[3]!.attrs).toMatchObject({
      href: 'https://www.youtube.com/watch?v=abc',
      embed: { kind: 'youtube', url: 'https://www.youtube.com/watch?v=abc' },
    });
    expect(blocks[4]!.attrs!.embed).toMatchObject({
      kind: 'chart',
      chartType: 'bar',
      title: 'Monthly sends',
    });
    expect(blocks[5]!.attrs).toMatchObject({
      striped: true,
      borders: 'horizontal',
    });
  });

  it('loads the converted blocks into the editor without schema errors', () => {
    const editor = createEditor(converted());
    expect(findPos(editor, 'emailTableCell', 3)).toBeGreaterThan(0);
    expect(editor.getJSON()).toEqual(createEditor(editor.getJSON()).getJSON());
    editor.destroy();
  });

  it('renders them into the sent email like the current editor does', async () => {
    const { html } = await renderEmail(converted());
    expect(html).toContain('{{{FIRST_NAME|there}}}');
    expect(html).toMatch(/<strong>\{\{\{FIRST_NAME\|there\}\}\}<\/strong>/);
    expect(html).toContain('background-color:#fef08a');
    expect(html).toContain('<b>raw html</b>');
    expect(html).toContain('https://resend.com/static/email/social-github.png');
    expect(html).not.toContain('social-x.png');
    expect(html).toContain('href="https://www.youtube.com/watch?v=abc"');
    expect(html).toContain('https://example.com/chart.png');
    expect(html).toMatch(/text-align:right[^>]*>.*\$0/);
    expect(html).toContain('border-bottom:1px solid #e4e4e7');
  });

  it('turns typed {{{KEY|fallback}}} into a variable', () => {
    const editor = createEditor(cartDoc());
    editor.commands.focus('end');
    editor.commands.insertContent('{{{COMPANY|Acme}}');
    editor.view.someProp('handleTextInput', (handler) =>
      handler(
        editor.view,
        editor.state.selection.from,
        editor.state.selection.from,
        '}',
        () => editor.state.tr.insertText('}'),
      ),
    );
    let found: Record<string, unknown> | null = null;
    editor.state.doc.descendants((node) => {
      if (node.type.name === 'variable') found = node.attrs;
    });
    expect(found).toEqual({ id: '{{{COMPANY}}}', fallback: 'Acme' });
    editor.destroy();
  });
});

describe('block commands', () => {
  const doc = (): JSONContent => ({
    type: 'doc',
    content: [
      {
        type: 'emailBody',
        content: [
          {
            type: 'emailSection',
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: 'one' }] },
              { type: 'paragraph', content: [{ type: 'text', text: 'two' }] },
            ],
          },
        ],
      },
    ],
  });
  const texts = (editor: Editor) => {
    const result: string[] = [];
    editor.state.doc.descendants((node) => {
      if (node.isTextblock) result.push(node.textContent);
    });
    return result;
  };

  it('moves, duplicates and aligns the block holding the caret', () => {
    const editor = createEditor(doc());
    editor.commands.setTextSelection(textEnd(editor, 'two'));
    expect(editor.commands.moveEmailBlock('up')).toBe(true);
    expect(texts(editor)).toEqual(['two', 'one']);
    expect(editor.state.selection.$from.parent.textContent).toBe('two');
    expect(editor.commands.moveEmailBlock('up')).toBe(false);
    editor.commands.duplicateEmailBlock();
    expect(texts(editor)).toEqual(['two', 'two', 'one']);
    editor.commands.setEmailAlign('center');
    expect(editor.state.selection.$from.parent.attrs.align).toBe('center');
    editor.destroy();
  });

  it('replaces an empty paragraph when inserting a block', () => {
    const editor = createEditor(doc());
    editor.commands.setTextSelection(textEnd(editor, 'two'));
    editor.commands.splitBlock();
    editor.commands.insertEmailBlock({ type: 'emailDivider' });
    const types: string[] = [];
    editor.state.doc.firstChild!.firstChild!.forEach((node) => {
      types.push(node.type.name);
    });
    expect(types).toEqual(['paragraph', 'paragraph', 'emailDivider']);
    editor.destroy();
  });
});

describe('mobile rules', () => {
  const theme = { fontSize: 14 } as EmailTheme;

  it('scales body text and caps large headings on phones', () => {
    expect(mobileFontSize(14, 14)).toBe(16);
    expect(mobileFontSize(12, 14)).toBe(13.71);
    expect(mobileFontSize(31.5, 14)).toBe(31.5);
    expect(mobileFontSize(60, 14)).toBe(36);
    expect(mobileFontSize(16, 16)).toBe(16);
  });

  it('adds phone styles without changing the desktop inline styles', () => {
    const html = withMobileRules(
      '<html><head></head><body><table style="font-size:14px;padding-left:32px;padding-right:32px"><tbody><tr><td data-id="__react-email-column" style="vertical-align:top"><h1 style="font-size:60px">Big</h1><img src="a.png" width="600" style="display:block;max-width:100%"/><img src="b.png" style="max-width:100%"/><img src="icon.png" width="24" style="display:block"/><ul style="padding-left:29.4px">x</ul></td></tr></tbody></table></body></html>',
      theme,
    );
    expect(html).toContain('<meta name="viewport"');
    expect(html).toContain('class="m-f14 m-px"');
    expect(html).toContain('style="font-size:14px;padding-left:32px');
    expect(html).toContain('.m-f14{font-size:16px !important}');
    expect(html).toContain('.m-f60{font-size:36px !important}');
    expect(html).toContain('width:100%;max-width:600px;height:auto');
    expect(html).toContain('src="b.png" style="max-width:100%" class="m-img"');
    expect(html).toContain('src="icon.png" width="24" style="display:block"/>');
    expect(html).toContain('class="m-col"');
    expect(html).toContain('<ul style="padding-left:29.4px">');
    expect(html).toContain('@media only screen and (max-width:480px)');
  });

  it('applies the rules to rendered emails', async () => {
    const { html } = await renderEmail(cartDoc());
    expect(html).toContain('<meta name="viewport"');
    expect(html).toMatch(/\.m-f14\{font-size:16px !important\}/);
    expect(html).toContain('word-break:break-word');
  });
});
