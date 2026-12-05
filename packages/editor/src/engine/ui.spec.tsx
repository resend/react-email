import { fireEvent, render as mount, screen } from '@testing-library/react';
import { Editor } from '@tiptap/core';
import { render } from 'react-email';
import { BubbleMenuAlignCenter } from '../ui/bubble-menu/align-center';
import { BubbleMenuBold } from '../ui/bubble-menu/bold';
import { BubbleMenuContext } from '../ui/bubble-menu/context';
import { BubbleMenuLinkUnlink } from '../ui/bubble-menu/link-unlink';
import { setLinkHref } from '../ui/bubble-menu/utils';
import { BUTTON, DIVIDER, H1, H2, H3, TEXT } from '../ui/slash-command';
import { EmailEngine } from './extensions';
import { htmlToJson, jsonToHtml } from './html';
import { slashCommands } from './slash-commands';

const editors: Editor[] = [];
// A focus() still waiting for its animation frame would touch the document
// after the environment is gone.
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

const edit = (html: string) => {
  const editor = new Editor({
    extensions: [EmailEngine],
    content: htmlToJson(html),
  });
  editors.push(editor);
  return editor;
};
const output = (editor: Editor) => jsonToHtml(editor.getJSON());

describe('the existing menus drive the new engine', () => {
  it('keeps the cursor in a list item or quote turned back into text', () => {
    const html =
      '<p>before</p><ul><li>item</li></ul><p>after</p><blockquote><p>quote</p></blockquote><p>end</p>';
    const typed = (
      text: string,
      command: 'toggleBulletList' | 'toggleBlockquote',
    ) => {
      const editor = edit(html);
      editor.state.doc.descendants((node, position) => {
        if (node.text === text) editor.commands.setTextSelection(position + 2);
      });
      expect(editor.commands[command]()).toBe(true);
      editor.view.dispatch(editor.state.tr.insertText('X'));
      return output(editor);
    };

    expect(typed('item', 'toggleBulletList')).toBe(
      '<p>before</p><p>itXem</p><p>after</p><blockquote><p>quote</p></blockquote><p>end</p>',
    );
    expect(typed('quote', 'toggleBlockquote')).toBe(
      '<p>before</p><ul><li>item</li></ul><p>after</p><p>quXote</p><p>end</p>',
    );
  });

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

  it('removes the whole text link the cursor is in, as the unlink menus ask', () => {
    const html = '<p>a <a href="/x" style="color:red">link</a> b</p>';
    const editor = edit(html);
    editor.state.doc.descendants((node, position) => {
      if (node.text === 'link') editor.commands.setTextSelection(position + 2);
    });
    expect(editor.isActive('link')).toBe(true);
    expect(editor.can().unsetLink()).toBe(true);
    expect(output(editor)).toBe(html);
    expect(editor.chain().focus().unsetLink().run()).toBe(true);
    expect(output(editor)).toBe('<p>a link b</p>');
    expect(editor.isActive('link')).toBe(false);
    editor.view.dispatch(editor.state.tr.insertText('X'));
    expect(output(editor)).toBe('<p>a liXnk b</p>');
    editor.commands.undo();
    editor.commands.undo();
    expect(output(editor)).toBe(html);

    const nested = edit('<p>a <a href="/x">li<em>nk</em></a> b</p>');
    nested.commands.setTextSelection(5);
    setLinkHref(nested, '');
    expect(output(nested)).toBe('<p>a li<em>nk</em> b</p>');
  });

  it('turns text into headings and lists and back, only where that is safe', () => {
    const html =
      '<table><tbody><tr><td><p style="margin:0">one</p></td><td>two</td></tr></tbody></table>';
    const editor = edit(html);
    const select = (text: string) => {
      editor.state.doc.descendants((node, position) => {
        if (node.text === text) editor.commands.setTextSelection(position + 1);
      });
    };
    const run = (command: 'toggleBulletList' | 'toggleOrderedList') =>
      editor.chain().focus().clearNodes()[command]().run();

    select('one');
    editor.chain().focus().clearNodes().toggleHeading({ level: 2 }).run();
    expect(output(editor)).toContain('<td><h2 style="margin:0">one</h2></td>');
    expect(editor.isActive('heading', { level: 2 })).toBe(true);
    editor.chain().focus().clearNodes().toggleHeading({ level: 2 }).run();
    expect(output(editor)).toBe(html);

    run('toggleBulletList');
    expect(output(editor)).toContain(
      '<td><ul><li style="margin:0">one</li></ul></td>',
    );
    expect(editor.isActive('bulletList')).toBe(true);
    expect(editor.isActive('orderedList')).toBe(false);
    run('toggleBulletList');
    expect(output(editor)).toBe(html);

    select('two');
    expect(run('toggleOrderedList')).toBe(false);
    expect(editor.chain().clearNodes().toggleHeading({ level: 1 }).run()).toBe(
      false,
    );
    expect(output(editor)).toContain('<td>two</td>');
  });

  it('keeps the attributes of a block toggled into a list or quote and back', () => {
    const html = '<p style="margin:0" class="x">one</p>';
    const editor = edit(html);
    editor.commands.setTextSelection(2);
    editor.commands.toggleBulletList();
    expect(output(editor)).toBe(
      '<ul><li style="margin:0" class="x">one</li></ul>',
    );
    editor.commands.toggleBulletList();
    expect(output(editor)).toBe(html);
    editor.commands.setTextSelection(2);
    editor.commands.toggleBlockquote();
    expect(output(editor)).toBe(
      '<blockquote><p style="margin:0" class="x">one</p></blockquote>',
    );
    editor.commands.toggleBlockquote();
    expect(output(editor)).toBe(html);
  });

  it('toggles quote, code block and uppercase', () => {
    const html = '<p>hello world</p>';
    const editor = edit(html);
    editor.commands.setTextSelection({ from: 1, to: 6 });

    editor.chain().clearNodes().toggleBlockquote().run();
    expect(output(editor)).toBe('<blockquote><p>hello world</p></blockquote>');
    expect(editor.isActive('blockquote')).toBe(true);
    editor.commands.toggleBlockquote();
    expect(output(editor)).toBe(html);

    editor.chain().clearNodes().toggleCodeBlock().run();
    expect(output(editor)).toBe('<pre>hello world</pre>');
    expect(editor.isActive('codeBlock')).toBe(true);
    editor.commands.toggleCodeBlock();
    expect(output(editor)).toBe(html);

    editor.commands.setTextSelection({ from: 1, to: 6 });
    editor.commands.toggleUppercase();
    expect(output(editor)).toBe(
      '<p><span style="text-transform:uppercase">hello</span> world</p>',
    );
    expect(editor.isActive('uppercase')).toBe(true);
    editor.commands.toggleUppercase();
    expect(output(editor)).toBe(html);
  });

  it('turns uppercase off without touching other styles, and on at a cursor', () => {
    const styled = edit(
      '<p><span style="color:red;text-transform:uppercase" class="x">hello</span></p>',
    );
    styled.commands.setTextSelection({ from: 1, to: 6 });
    styled.commands.toggleUppercase();
    expect(output(styled)).toBe(
      '<p><span style="color:red;" class="x">hello</span></p>',
    );

    const typed = edit('<p>hello</p>');
    typed.commands.setTextSelection(6);
    expect(typed.commands.toggleUppercase()).toBe(true);
    typed.commands.insertContent('x');
    expect(output(typed)).toBe(
      '<p>hello<span style="text-transform:uppercase">x</span></p>',
    );
  });

  it('aligns text from the bubble menu button', () => {
    const editor = edit('<p style="color:red">hello</p>');
    editor.commands.setTextSelection(2);
    mount(
      <BubbleMenuContext.Provider
        value={{ editor, isEditing: false, setIsEditing: () => {} }}
      >
        <BubbleMenuAlignCenter />
      </BubbleMenuContext.Provider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'align-center' }));
    expect(output(editor)).toBe(
      '<p style="color:red;text-align:center">hello</p>',
    );
    expect(editor.isActive({ alignment: 'center' })).toBe(true);
    expect(editor.isActive({ alignment: 'left' })).toBe(false);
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
