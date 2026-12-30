import { Editor } from '@tiptap/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { composeReactEmail } from '../../core/serializer/compose-react-email';
import { StarterKit } from '../../extensions';
import { EmailTheming, setCurrentTheme, setGlobalStyles } from './extension';
import * as normalization from './normalization';
import { EDITOR_THEMES } from './themes';

describe('theme styles of a document', () => {
  let editor: Editor;

  afterEach(() => {
    vi.restoreAllMocks();
    editor.destroy();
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
