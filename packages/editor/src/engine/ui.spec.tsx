import { fireEvent, render as mount, screen } from '@testing-library/react';
import { Editor } from '@tiptap/core';
import { render } from 'react-email';
import { BubbleMenuBold } from '../ui/bubble-menu/bold';
import { BubbleMenuContext } from '../ui/bubble-menu/context';
import { BubbleMenuLinkUnlink } from '../ui/bubble-menu/link-unlink';
import { setLinkHref } from '../ui/bubble-menu/utils';
import { BUTTON, DIVIDER, H1, H2, H3, TEXT } from '../ui/slash-command';
import { EmailEngine } from './extensions';
import { htmlToJson, jsonToHtml } from './html';
import { slashCommands } from './slash-commands';

const edit = (html: string) =>
  new Editor({ extensions: [EmailEngine], content: htmlToJson(html) });
const output = (editor: Editor) => jsonToHtml(editor.getJSON());

describe('the existing menus drive the new engine', () => {
  it('answers for the mark names they ask about', () => {
    const editor = edit(
      '<p>a <b>bold</b> <a href="/x"><img src="/a.png"/></a> <a href="/y">link</a></p>',
    );
    editor.commands.setTextSelection(5);
    expect(editor.isActive('bold')).toBe(true);
    expect(editor.isActive('italic')).toBe(false);
    expect(editor.isActive('paragraph')).toBe(true);
    editor.commands.setNodeSelection(9);
    expect(editor.getAttributes('link')).toEqual({ href: '/x' });
    editor.commands.setTextSelection(14);
    expect(editor.isActive('link')).toBe(true);
    expect(editor.getAttributes('link').href).toBe('/y');
  });

  it('toggles bold from the bubble menu button', () => {
    const editor = edit('<p>hello</p>');
    editor.commands.setTextSelection({ from: 1, to: 6 });
    mount(
      <BubbleMenuContext.Provider
        value={{ editor, isEditing: false, setIsEditing: () => {} }}
      >
        <BubbleMenuBold />
        <BubbleMenuLinkUnlink />
      </BubbleMenuContext.Provider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'bold' }));
    expect(output(editor)).toBe('<p><strong>hello</strong></p>');
    expect(
      screen.getByRole('button', { name: 'bold' }).getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('edits and removes a link the way the link menu does', () => {
    const editor = edit('<p>a <a href="/x">li<em>nk</em></a> b</p>');
    editor.commands.setTextSelection(5);
    setLinkHref(editor, '/y');
    expect(output(editor)).toBe('<p>a <a href="/y">li<em>nk</em></a> b</p>');
    expect(editor.state.selection.empty).toBe(true);
    editor.chain().extendMarkRange('link').unsetLink().run();
    expect(output(editor)).toBe('<p>a li<em>nk</em> b</p>');
  });

  it('inserts from the slash menu what each component renders', async () => {
    expect(slashCommands.map((item) => item.title)).toEqual(
      [TEXT, H1, H2, H3, BUTTON, DIVIDER].map((item) => item.title),
    );
    for (const item of slashCommands) {
      const editor = edit('<p>/</p>');
      item.command({ editor, range: { from: 1, to: 2 } });
      const [, markup] = output(editor).match(/^(.*?)(<p><\/p>)?$/s) ?? [];
      expect(markup, item.title).toMatch(/^<(p|h[1-3]|a|hr)[ >]/);
      const email = await render(
        <div dangerouslySetInnerHTML={{ __html: markup }} />,
      );
      expect(email, item.title).toContain(markup);
    }
  });
});
