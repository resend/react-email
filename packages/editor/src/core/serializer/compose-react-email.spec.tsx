import type { AnyExtension, JSONContent } from '@tiptap/core';
import { Editor } from '@tiptap/core';
import { pretty } from 'react-email';
import { afterEach, describe, expect, it } from 'vitest';
import { StarterKit } from '../../extensions';
import { EmailTheming } from '../../plugins/email-theming/extension';
import { composeReactEmail } from './compose-react-email';
import { EmailNode } from './email-node';

vi.mock('@/actions/ai', () => ({
  uploadImageViaAI: vi.fn(),
}));

vi.mock('react-email', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-email')>();
  return { ...actual, pretty: vi.fn(actual.pretty) };
});

/**
 * Minimal theme data structure for testing global content.
 */
const basicTheme = {
  colors: {
    background: '#ffffff',
    foreground: '#000000',
    primary: '#000000',
    secondary: '#ffffff',
  },
  fontSize: {
    small: '14px',
    base: '16px',
    large: '18px',
  },
};

const extensions = [StarterKit];
let editor: Editor | null = null;

afterEach(() => {
  editor?.destroy();
});

function createEditorWithContent(
  content: JSONContent,
  extraExtensions: AnyExtension[] = [],
) {
  editor = new Editor({
    content,
    extensions: [...extensions, ...extraExtensions],
  });
  return editor;
}

function docWithGlobalContent(
  content: JSONContent['content'],
  styles = basicTheme,
  theme: 'basic' | 'minimal' = 'basic',
): JSONContent {
  return {
    type: 'doc',
    content: [
      {
        type: 'globalContent',
        attrs: {
          data: { styles, theme, css: '' },
        },
      },
      ...(content ?? []),
    ],
  };
}

describe('Text marks', () => {
  it('nests bold and italic by schema mark rank (same as ProseMirror)', async () => {
    const content = docWithGlobalContent([
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Hello world',
            marks: [{ type: 'bold' }, { type: 'italic' }],
          },
        ],
      },
    ]);

    const editor = createEditorWithContent(content);
    const result = await composeReactEmail({
      editor,
      preview: '',
    });

    // StarterKit registers Italic before Bold at equal priority; link/bold order follows
    // Tiptap `sortExtensions` → italic lower `rank` than bold → italic wraps outside in DOM.
    const emOpen = result.html.indexOf('<em');
    const strongOpen = result.html.indexOf('<strong', emOpen);
    const strongClose = result.html.indexOf('</strong', strongOpen);
    const emClose = result.html.indexOf('</em', strongClose);
    const textIndex = result.html.indexOf('Hello world', strongOpen);

    expect(emOpen).toBeGreaterThan(-1);
    expect(strongOpen).toBeGreaterThan(emOpen);
    expect(textIndex).toBeGreaterThan(strongOpen);
    expect(textIndex).toBeLessThan(strongClose);
    expect(strongClose).toBeGreaterThan(strongOpen);
    expect(emClose).toBeGreaterThan(strongClose);
  });

  it('nests link and bold by schema mark rank (link extension priority 1000)', async () => {
    const content = docWithGlobalContent([
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Hello',
            marks: [
              { type: 'bold' },
              {
                type: 'link',
                attrs: { href: 'https://example.com' },
              },
            ],
          },
        ],
      },
    ]);

    const editor = createEditorWithContent(content);
    const result = await composeReactEmail({
      editor,
      preview: '',
    });

    // Link has higher extension priority than bold → lower ProseMirror rank → wraps outside.
    const linkOpen = result.html.indexOf('<a');
    const strongOpen = result.html.indexOf('<strong', linkOpen);
    const strongClose = result.html.indexOf('</strong', strongOpen);
    const linkClose = result.html.indexOf('</a', linkOpen);

    expect(linkOpen).toBeGreaterThan(-1);
    expect(result.html).toContain('href="https://example.com"');
    expect(strongOpen).toBeGreaterThan(linkOpen);
    expect(strongClose).toBeGreaterThan(strongOpen);
    expect(linkClose).toBeGreaterThan(strongClose);
  });

  it('wraps custom email nodes with marks around the rendered node', async () => {
    const CustomInlineNode = EmailNode.create({
      name: 'customInlineNode',
      group: 'inline',
      inline: true,
      content: 'text*',
      marks: '_',
      renderHTML({ HTMLAttributes }) {
        return ['span', HTMLAttributes, 0];
      },
      renderToReactEmail({ children }) {
        return <span>{children}</span>;
      },
    });

    const content = docWithGlobalContent([
      {
        type: 'paragraph',
        content: [
          {
            type: 'customInlineNode',
            marks: [{ type: 'bold' }],
            content: [
              {
                type: 'text',
                text: 'Hello',
              },
            ],
          },
        ],
      },
    ]);

    const editor = createEditorWithContent(content, [CustomInlineNode]);
    const result = await composeReactEmail({
      editor,
      preview: '',
    });

    expect(result.html).toContain('<strong><span>Hello</span></strong>');
  });

  it('renders uppercase marks using the extension renderer', async () => {
    const content = docWithGlobalContent([
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Hello world',
            marks: [{ type: 'uppercase' }],
          },
        ],
      },
    ]);

    const editor = createEditorWithContent(content);
    const result = await composeReactEmail({
      editor,
      preview: '',
    });

    expect(result.html).toMatch(/text-transform:\s*uppercase/i);
    expect(result.html).toContain('Hello world');
  });

  it('renders sup marks using the extension renderer', async () => {
    const content = docWithGlobalContent([
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: '2',
            marks: [{ type: 'sup' }],
          },
        ],
      },
    ]);

    const editor = createEditorWithContent(content);
    const result = await composeReactEmail({
      editor,
      preview: '',
    });

    expect(result.html).toContain('<sup');
    expect(result.html).toContain('>2</sup>');
  });

  it('applies inline styles to code marks only', async () => {
    const content = docWithGlobalContent([
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Code',
            attrs: { style: 'color: red; font-size: 16px;' },
            marks: [{ type: 'code' }],
          },
        ],
      },
    ]);

    const editor = createEditorWithContent(content);
    const result = await composeReactEmail({
      editor,
      preview: '',
    });

    expect(result.html).toContain('<code');
    expect(result.html).toContain('</code');
    expect(result.html).toMatch(/<code[^>]*>\s*Code\s*<\/code\s*>/s);
  });

  it('does not apply inline text styles to link-only marks', async () => {
    const content = docWithGlobalContent([
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Link',
            attrs: { style: 'color: red; font-size: 16px;' },
            marks: [
              {
                type: 'link',
                attrs: {
                  href: 'https://example.com',
                },
              },
            ],
          },
        ],
      },
    ]);

    const editor = createEditorWithContent(content);
    const result = await composeReactEmail({
      editor,
      preview: '',
    });

    expect(result.html).toContain('<a');
    expect(result.html).toContain('href="https://example.com"');
    expect(result.html).not.toMatch(/color:\s*red/);
    expect(result.html).not.toMatch(/font-size:\s*16px/);
  });
});

describe('Repeated spaces', () => {
  it('keeps the spaces the canvas shows, since email clients collapse them', async () => {
    const content = docWithGlobalContent([
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'TOTAL   $14.99 and one space' }],
      },
    ]);

    const editor = createEditorWithContent(content);
    const result = await composeReactEmail({ editor, preview: '' });

    expect(result.html).toContain('TOTAL&nbsp;&nbsp; $14.99 and one space');
    expect(result.unformattedHtml).toContain(
      'TOTAL&nbsp;&nbsp; $14.99 and one space',
    );
  });

  it('leaves the plain text and other non-breaking spaces as they were', async () => {
    const content = docWithGlobalContent([
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'TOTAL   $14.99 10\u00A0kg' }],
      },
    ]);

    const editor = createEditorWithContent(content);
    const result = await composeReactEmail({ editor, preview: 'Receipt' });

    expect(result.text).toBe('TOTAL $14.99 10\u00A0kg');
    expect(result.unformattedHtml).toContain(
      'TOTAL&nbsp;&nbsp; $14.99 10\u00A0kg',
    );
    expect(result.unformattedHtml.match(/&nbsp;/g)).toHaveLength(2);
  });

  it('does not rewrite non-breaking spaces in custom CSS', async () => {
    const css = '.x::before{content:"\u00A0→\u00A0"}';
    const editor = createEditorWithContent(
      {
        type: 'doc',
        content: [
          {
            type: 'globalContent',
            attrs: { data: { styles: basicTheme, theme: 'basic', css } },
          },
          { type: 'paragraph', content: [{ type: 'text', text: 'Hello' }] },
        ],
      },
      [EmailTheming],
    );
    const result = await composeReactEmail({ editor, preview: '' });

    expect(result.unformattedHtml).toContain('content:"\u00A0→\u00A0"');
  });
});

describe('StarterKit node wrappers', () => {
  it('renders bullet lists using the extension renderer', async () => {
    const content = docWithGlobalContent([
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [
              {
                type: 'paragraph',
                content: [
                  {
                    type: 'text',
                    text: 'List item',
                  },
                ],
              },
            ],
          },
        ],
      },
    ]);

    const editor = createEditorWithContent(content);
    const result = await composeReactEmail({
      editor,
      preview: '',
    });

    expect(result.html).toContain('<ul');
    expect(result.html).toContain('<li');
    expect(result.html).toContain('List item');
  });

  it('injects dark-mode CSS into the email head', async () => {
    const content = docWithGlobalContent([
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Hello world' }],
      },
    ]);

    const editor = createEditorWithContent(content);
    const result = await composeReactEmail({ editor, preview: '' });

    expect(result.html).toContain('@media (prefers-color-scheme: dark)');
    expect(result.html).toContain('li::marker');
  });

  it('omits dark-mode CSS when previewMode is set', async () => {
    const content = docWithGlobalContent([
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Hello world' }],
      },
    ]);

    const editor = createEditorWithContent(content);
    const result = await composeReactEmail({
      editor,
      preview: '',
      previewMode: true,
    });

    expect(result.html).not.toContain('prefers-color-scheme');
    expect(result.html).not.toContain('li::marker');
  });

  it('renders hard breaks using the extension renderer', async () => {
    const content = docWithGlobalContent([
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Hello',
          },
          {
            type: 'hardBreak',
          },
          {
            type: 'text',
            text: 'World',
          },
        ],
      },
    ]);

    const editor = createEditorWithContent(content);
    const result = await composeReactEmail({
      editor,
      preview: '',
    });

    expect(result.html).toContain('<br');
    expect(result.html).toContain('Hello');
    expect(result.html).toContain('World');
  });
});

describe('Button and image reset styles', () => {
  it('includes display:inline-block on buttons with the basic theme', async () => {
    const content = docWithGlobalContent(
      [
        {
          type: 'button',
          attrs: { href: 'https://example.com', class: 'button' },
          content: [{ type: 'text', text: 'Click me' }],
        },
      ],
      basicTheme,
      'basic',
    );

    const ed = createEditorWithContent(content, [EmailTheming]);
    const result = await composeReactEmail({ editor: ed, preview: '' });

    expect(result.html).toMatch(/display:\s*inline-block/);
    expect(result.html).toContain('Click me');
  });

  it('includes display:inline-block on buttons with the minimal theme', async () => {
    const content = docWithGlobalContent(
      [
        {
          type: 'button',
          attrs: { href: 'https://example.com', class: 'button' },
          content: [{ type: 'text', text: 'Click me' }],
        },
      ],
      basicTheme,
      'minimal',
    );

    const ed = createEditorWithContent(content, [EmailTheming]);
    const result = await composeReactEmail({ editor: ed, preview: '' });

    expect(result.html).toMatch(/display:\s*inline-block/);
    expect(result.html).toContain('Click me');
  });

  it('includes box-sizing:border-box on a full-width padded button with the basic theme', async () => {
    const content = docWithGlobalContent(
      [
        {
          type: 'button',
          attrs: {
            href: 'https://example.com',
            class: 'button',
            style:
              'width:100%;padding-top:12px;padding-right:20px;padding-bottom:12px;padding-left:20px',
          },
          content: [{ type: 'text', text: 'Click me' }],
        },
      ],
      basicTheme,
      'basic',
    );

    const ed = createEditorWithContent(content, [EmailTheming]);
    const result = await composeReactEmail({ editor: ed, preview: '' });

    const anchor = result.html.match(/<a[^>]*class="button"[^>]*>/)?.[0] ?? '';
    expect(anchor).toMatch(/box-sizing:\s*border-box/);
    expect(anchor).toMatch(/[;"]width:\s*100%/);
  });

  it('includes box-sizing:border-box on buttons with the minimal theme', async () => {
    const content = docWithGlobalContent(
      [
        {
          type: 'button',
          attrs: { href: 'https://example.com', class: 'button' },
          content: [{ type: 'text', text: 'Click me' }],
        },
      ],
      basicTheme,
      'minimal',
    );

    const ed = createEditorWithContent(content, [EmailTheming]);
    const result = await composeReactEmail({ editor: ed, preview: '' });

    const anchor = result.html.match(/<a[^>]*class="button"[^>]*>/)?.[0] ?? '';
    expect(anchor).toMatch(/box-sizing:\s*border-box/);
  });

  it('includes line-height:100% on buttons with the minimal theme', async () => {
    const content = docWithGlobalContent(
      [
        {
          type: 'button',
          attrs: { href: 'https://example.com', class: 'button' },
          content: [{ type: 'text', text: 'Click me' }],
        },
      ],
      basicTheme,
      'minimal',
    );

    const ed = createEditorWithContent(content, [EmailTheming]);
    const result = await composeReactEmail({ editor: ed, preview: '' });

    expect(result.html).toMatch(/line-height:\s*100%/);
  });

  it('includes max-width:100% on images with the basic theme', async () => {
    const ImageNode = EmailNode.create({
      name: 'image',
      group: 'block',
      atom: true,
      addAttributes() {
        return {
          src: { default: '' },
          alt: { default: '' },
        };
      },
      renderHTML({ HTMLAttributes }) {
        return ['img', HTMLAttributes];
      },
      renderToReactEmail({ style, node }) {
        return (
          <img alt={node.attrs?.alt} src={node.attrs?.src} style={style} />
        );
      },
    });

    const content = docWithGlobalContent(
      [
        {
          type: 'image',
          attrs: { src: 'https://example.com/img.png', alt: 'test image' },
        },
      ],
      basicTheme,
      'basic',
    );

    const ed = createEditorWithContent(content, [ImageNode, EmailTheming]);
    const result = await composeReactEmail({ editor: ed, preview: '' });

    expect(result.html).toMatch(/max-width:\s*100%/);
    expect(result.html).toContain('test image');
  });

  it('includes max-width:100% on images with the minimal theme', async () => {
    const ImageNode = EmailNode.create({
      name: 'image',
      group: 'block',
      atom: true,
      addAttributes() {
        return {
          src: { default: '' },
          alt: { default: '' },
        };
      },
      renderHTML({ HTMLAttributes }) {
        return ['img', HTMLAttributes];
      },
      renderToReactEmail({ style, node }) {
        return (
          <img alt={node.attrs?.alt} src={node.attrs?.src} style={style} />
        );
      },
    });

    const content = docWithGlobalContent(
      [
        {
          type: 'image',
          attrs: { src: 'https://example.com/img.png', alt: 'test image' },
        },
      ],
      basicTheme,
      'minimal',
    );

    const ed = createEditorWithContent(content, [ImageNode, EmailTheming]);
    const result = await composeReactEmail({ editor: ed, preview: '' });

    expect(result.html).toMatch(/max-width:\s*100%/);
    expect(result.html).toContain('test image');
  });
});

it('exposes unformattedHtml alongside the prettified html and text', async () => {
  const content = docWithGlobalContent([
    {
      type: 'paragraph',
      content: [{ type: 'text', text: 'Hello world' }],
    },
  ]);

  const ed = createEditorWithContent(content, [EmailTheming]);
  const result = await composeReactEmail({ editor: ed });

  // Field is present and non-empty.
  expect(typeof result.unformattedHtml).toBe('string');
  expect(result.unformattedHtml.length).toBeGreaterThan(0);

  // Same body content as the pretty version (both contain the text).
  expect(result.unformattedHtml).toContain('Hello world');

  // No Prettier indentation artifacts: no inter-tag whitespace runs.
  expect(result.unformattedHtml).not.toMatch(/>\s+</);

  // The pretty version, by contrast, does indent between tags.
  expect(result.html).toMatch(/>\s+</);

  // And the unformatted version is shorter precisely because indentation
  // is the only difference.
  expect(result.unformattedHtml.length).toBeLessThan(result.html.length);
});

describe('pretty option', () => {
  it('returns the unformatted HTML as html when pretty is false', async () => {
    const content = docWithGlobalContent([
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Hello world' }],
      },
    ]);

    const ed = createEditorWithContent(content, [EmailTheming]);
    const result = await composeReactEmail({ editor: ed, pretty: false });

    expect(result.html).toBe(result.unformattedHtml);
    expect(result.html).toContain('Hello world');
    expect(result.html).not.toMatch(/>\s+</);
    expect(result.text).toContain('Hello world');
  });

  it('skips Prettier and otherwise matches the default output when pretty is false', async () => {
    const content = docWithGlobalContent([
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Hello ' },
          { type: 'text', text: 'world', marks: [{ type: 'bold' }] },
        ],
      },
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: 'List item' }],
              },
            ],
          },
        ],
      },
    ]);

    const ed = createEditorWithContent(content, [EmailTheming]);

    vi.mocked(pretty).mockClear();
    const unprettified = await composeReactEmail({ editor: ed, pretty: false });
    expect(pretty).not.toHaveBeenCalled();

    const prettified = await composeReactEmail({ editor: ed, pretty: true });
    expect(pretty).toHaveBeenCalledTimes(1);

    expect(unprettified.unformattedHtml).toBe(prettified.unformattedHtml);
    expect(unprettified.text).toBe(prettified.text);
    expect(unprettified.html).toBe(prettified.unformattedHtml);
    expect(unprettified.html).not.toBe(prettified.html);
  });

  it('composes layouts too deeply nested for Prettier when pretty is false', async () => {
    let block: JSONContent = {
      type: 'paragraph',
      content: [{ type: 'text', text: 'Deepest paragraph' }],
    };
    for (let level = 0; level < 500; level++) {
      block = { type: 'blockquote', content: [block] };
    }

    const ed = createEditorWithContent({ type: 'doc', content: [block] });

    await expect(composeReactEmail({ editor: ed })).rejects.toThrow(
      'Maximum call stack size exceeded',
    );

    const result = await composeReactEmail({ editor: ed, pretty: false });
    expect(result.unformattedHtml).toContain('Deepest paragraph');
    expect(result.html).toBe(result.unformattedHtml);
  }, 60_000);
});

describe('Blank lines the canvas shows', () => {
  async function bodyHtml(content: JSONContent['content']) {
    const editor = createEditorWithContent(docWithGlobalContent(content));
    const { unformattedHtml } = await composeReactEmail({
      editor,
      pretty: false,
    });
    return unformattedHtml;
  }

  it('keeps the extra line after a hard break that ends a paragraph', async () => {
    const html = await bodyHtml([
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Hello' }, { type: 'hardBreak' }],
      },
    ]);

    expect(html).toMatch(/Hello<br\/><br\/><\/p>/);
  });

  it('keeps the line of an empty heading', async () => {
    const html = await bodyHtml([
      { type: 'heading', attrs: { level: 2 } },
      { type: 'paragraph', content: [{ type: 'text', text: 'After' }] },
    ]);

    expect(html).toMatch(/<h2[^>]*><br\/><\/h2>/);
  });

  it('keeps the line of a paragraph with only spaces', async () => {
    const html = await bodyHtml([
      { type: 'paragraph', content: [{ type: 'text', text: '  ' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'After' }] },
    ]);

    expect(html).toMatch(/<p[^>]*>&nbsp; <br\/><\/p>/);
  });

  it('keeps the empty paragraph of an empty bullet', async () => {
    const html = await bodyHtml([
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: 'One' }] },
            ],
          },
          { type: 'listItem', content: [{ type: 'paragraph' }] },
        ],
      },
    ]);

    expect(html).toMatch(/<li[^>]*><p[^>]*><br\/><\/p><\/li>/);
  });
});

describe('max-width blocks', () => {
  const maxWidthStyle =
    'width:100%;max-width:480px;box-sizing:border-box;margin-left:auto;margin-right:auto;padding-left:16px;padding-right:16px';

  it('wraps a section with a pixel max-width in an Outlook-only fixed-width table', async () => {
    const ed = createEditorWithContent(
      docWithGlobalContent([
        {
          type: 'section',
          attrs: { style: maxWidthStyle },
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Narrow' }] },
          ],
        },
      ]),
    );

    const { unformattedHtml, html } = await composeReactEmail({ editor: ed });

    expect(unformattedHtml).toContain(
      '<!--[if mso]><table role="presentation" align="center" width="480" border="0" cellpadding="0" cellspacing="0"><tr><td><![endif]-->',
    );
    expect(unformattedHtml).toContain(
      '<!--[if mso]></td></tr></table><![endif]-->',
    );
    expect(unformattedHtml).toMatch(
      /<table[^>]*style="[^"]*width:100%;max-width:480px[^"]*margin-left:auto;margin-right:auto/,
    );
    expect(unformattedHtml).not.toContain('re-mso-max-width');
    expect(html).not.toContain('re-mso-max-width');
    expect(unformattedHtml.indexOf('<!--[if mso]><table')).toBeLessThan(
      unformattedHtml.indexOf('Narrow'),
    );
    expect(
      unformattedHtml.indexOf('<!--[if mso]></td></tr></table>'),
    ).toBeGreaterThan(unformattedHtml.indexOf('Narrow'));
  });

  it('aligns the Outlook table with the block when only one margin is auto', async () => {
    const ed = createEditorWithContent(
      docWithGlobalContent([
        {
          type: 'div',
          attrs: {
            style: 'width:100%;max-width:320px;margin-left:0;margin-right:auto',
          },
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Left' }] },
          ],
        },
      ]),
    );

    const { unformattedHtml } = await composeReactEmail({ editor: ed });

    expect(unformattedHtml).toContain(
      '<!--[if mso]><table role="presentation" align="left" width="320"',
    );
    expect(unformattedHtml).toMatch(/<div[^>]*max-width:320px/);
  });

  it('leaves sections without a pixel max-width unchanged', async () => {
    const ed = createEditorWithContent(
      docWithGlobalContent([
        {
          type: 'section',
          attrs: { style: 'max-width:80%;padding-left:40px' },
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Wide' }] },
          ],
        },
      ]),
    );

    const { unformattedHtml } = await composeReactEmail({ editor: ed });

    expect(unformattedHtml).not.toContain('[if mso]><table');
    expect(unformattedHtml).not.toContain('re-mso-max-width');
  });
});
