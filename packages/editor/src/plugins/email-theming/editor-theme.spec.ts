import { Editor, type JSONContent } from '@tiptap/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { composeReactEmail } from '../../core/serializer/compose-react-email';
import { StarterKit } from '../../extensions';
import { EmailTheming, setCurrentTheme, setGlobalStyles } from './extension';
import * as normalization from './normalization';
import { extendTheme } from './theme-config';
import { EDITOR_THEMES } from './themes';
import type { EditorThemeInput } from './types';

describe('theme styles of a document', () => {
  let editor: Editor;
  const otherEditors: Editor[] = [];

  afterEach(() => {
    vi.restoreAllMocks();
    editor.destroy();
    for (const other of otherEditors.splice(0)) {
      other.destroy();
    }
  });

  function createEditor(paragraphs: number) {
    editor = new Editor({
      extensions: [StarterKit, EmailTheming],
      content: {
        type: 'doc',
        content: Array.from({ length: paragraphs }, (_, index) => ({
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: `link ${index}`,
              marks: [{ type: 'link', attrs: { href: 'https://resend.com' } }],
            },
          ],
        })),
      },
    });
  }

  function linkColor(color: string) {
    return EDITOR_THEMES.basic.map((group) => ({
      ...group,
      inputs: group.inputs.map((input) =>
        input.classReference === 'link' && input.prop === 'color'
          ? { ...input, value: color }
          : input,
      ),
    }));
  }

  async function exportHtml() {
    const result = await composeReactEmail({ editor, pretty: false });
    return result.html;
  }

  it('exports the current styles after every style, theme and undo change', async () => {
    createEditor(2);
    const original = await exportHtml();

    setGlobalStyles(editor, linkColor('#c2410c'));
    const recolored = await exportHtml();
    expect(recolored).toContain('color:#c2410c');

    setGlobalStyles(editor, linkColor('#15803d'));
    const recoloredAgain = await exportHtml();
    expect(recoloredAgain).toContain('color:#15803d');
    expect(recoloredAgain).not.toContain('color:#c2410c');

    editor.commands.undo();
    expect(await exportHtml()).toBe(recolored);

    editor.commands.undo();
    expect(await exportHtml()).toBe(original);

    setCurrentTheme(editor, 'minimal');
    expect(await exportHtml()).not.toBe(original);
  });

  it('keeps the styles of editors open at the same time apart', async () => {
    const content = '<p><a href="https://resend.com">link</a></p>';
    const open = (theme: 'basic' | 'minimal') =>
      new Editor({
        extensions: [StarterKit, EmailTheming.configure({ theme })],
        content,
      });
    const exportOf = async (target: Editor) =>
      (await composeReactEmail({ editor: target, pretty: false })).html;

    editor = open('basic');
    const sameTheme = open('basic');
    const otherTheme = open('minimal');
    otherEditors.push(sameTheme, otherTheme);

    const basic = await exportOf(editor);
    const minimal = await exportOf(otherTheme);
    expect(minimal).not.toBe(basic);
    expect(await exportOf(sameTheme)).toBe(basic);

    setGlobalStyles(editor, linkColor('#c2410c'));
    setGlobalStyles(sameTheme, linkColor('#15803d'));

    const [first, second, third] = await Promise.all(
      [editor, sameTheme, otherTheme].map(exportOf),
    );
    expect(first).toContain('color:#c2410c');
    expect(first).not.toContain('color:#15803d');
    expect(second).toContain('color:#15803d');
    expect(second).not.toContain('color:#c2410c');
    expect(third).toBe(minimal);
  });

  it('keeps editors with their own custom theme apart', async () => {
    const open = (theme: EditorThemeInput) =>
      new Editor({
        element: document.createElement('div'),
        extensions: [StarterKit, EmailTheming.configure({ theme })],
        content: '<p><a href="https://resend.com">link</a></p>',
      });

    editor = open(extendTheme('basic', { link: { color: '#c2410c' } }));
    const other = open(extendTheme('basic', { link: { color: '#15803d' } }));
    otherEditors.push(other);

    const [first, second] = await Promise.all(
      [editor, other].map((target) =>
        composeReactEmail({ editor: target, pretty: false }),
      ),
    );
    expect(first.html).toContain('color:#c2410c');
    expect(first.html).not.toContain('color:#15803d');
    expect(second.html).toContain('color:#15803d');
    expect(second.html).not.toContain('color:#c2410c');
  });

  it('uses the theme of each editor when they share the same document', async () => {
    const extensionsFor = (theme: 'basic' | 'minimal') => [
      StarterKit,
      EmailTheming.configure({ theme }),
    ];
    const exportOf = async (target: Editor) =>
      (await composeReactEmail({ editor: target, pretty: false })).html;

    editor = new Editor({
      extensions: extensionsFor('basic'),
      content: '<h1>Title</h1><p>Text</p>',
    });
    const sharing = new Editor({
      extensions: extensionsFor('minimal'),
      content: editor.state.doc as unknown as JSONContent,
    });
    const alone = new Editor({
      extensions: extensionsFor('minimal'),
      content: editor.getJSON(),
    });
    otherEditors.push(sharing, alone);

    expect(sharing.state.doc).toBe(editor.state.doc);
    const basic = await exportOf(editor);
    const minimal = await exportOf(sharing);
    expect(minimal).not.toBe(basic);
    expect(minimal).toBe(await exportOf(alone));
    expect(await exportOf(editor)).toBe(basic);
  });

  it('does the same theme work however long the document is', async () => {
    const normalize = vi.spyOn(normalization, 'normalizeThemePanelStyles');

    const countForExport = async (paragraphs: number) => {
      createEditor(paragraphs);
      editor.commands.insertContentAt(1, 'x');
      normalize.mockClear();
      await exportHtml();
      return normalize.mock.calls.length;
    };

    const short = await countForExport(1);
    editor.destroy();
    expect(await countForExport(50)).toBe(short);
  });
});
