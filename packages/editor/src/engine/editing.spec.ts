import { Editor, Extension } from '@tiptap/core';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { ySyncPlugin } from 'y-prosemirror';
import { applyUpdate, Doc, encodeStateAsUpdate } from 'yjs';
import { setTextAlignment } from '../utils/set-text-alignment';
import { renderTemplate } from './baseline';
import { EmailEngine } from './extensions';
import { htmlToJson, jsonToHtml } from './html';
import { slashCommands } from './slash-commands';

const editors: Editor[] = [];
afterEach(() => {
  for (const instance of editors.splice(0)) instance.destroy();
});

const edit = (content: string, editable = true) => {
  const instance = new Editor({
    extensions: [EmailEngine],
    editable,
    content: htmlToJson(content),
  });
  editors.push(instance);
  return instance;
};
const output = (instance: Editor) => jsonToHtml(instance.getJSON());
const at = (instance: Editor, text: string) => {
  let found = -1;
  instance.state.doc.descendants((node, position) => {
    const index = node.text?.indexOf(text) ?? -1;
    if (index >= 0) found = position + index;
  });
  return found;
};
const select = (instance: Editor, text: string) => {
  const from = at(instance, text);
  instance.commands.setTextSelection({ from, to: from + text.length });
};
const press = (
  instance: Editor,
  key: string,
  ctrlKey = false,
  shiftKey = false,
) =>
  instance.view.someProp('handleKeyDown', (handle) =>
    handle(
      instance.view,
      new KeyboardEvent('keydown', { key, ctrlKey, shiftKey }),
    ),
  );
const DIVIDER =
  '<hr style="width:100%;border:none;border-color:transparent;border-top:1px solid #eaeaea"/>';

describe('untrusted json', () => {
  const mount = (content: object) => {
    const instance = new Editor({ extensions: [EmailEngine], content });
    editors.push(instance);
    return instance;
  };

  it('never renders an inert tag on the canvas, whatever its case', () => {
    for (const tag of ['meta', 'META', 'Base']) {
      const instance = mount({
        type: 'doc',
        content: [
          {
            type: 'voidElement',
            attrs: {
              tag,
              attributes: {
                'http-equiv': 'refresh',
                content: '0;url=https://evil.example',
                href: 'https://evil.example',
              },
            },
          },
          {
            type: 'paragraph',
            attrs: { tag: 'p', attributes: {} },
            content: [{ type: 'text', text: 'x' }],
          },
        ],
      });
      expect(instance.view.dom.querySelector('meta, base'), tag).toBeNull();
      expect(instance.view.dom.innerHTML, tag).not.toContain('evil.example');
    }
  });

  it('mounts and copies a comment holding a lone surrogate', () => {
    const html = '<p>a<!--\ud800 <b>-->b <img src="a.png"/></p>';
    const instance = edit(html);
    expect(output(instance)).toBe(jsonToHtml(htmlToJson(html)));
    instance.commands.selectAll();
    const copied = instance.view.serializeForClipboard(
      instance.state.selection.content(),
    ).dom.innerHTML;
    expect(copied).not.toContain('<b>');
    const target = edit('<p>xy</p>');
    target.commands.setTextSelection(2);
    target.view.pasteHTML(copied);
    expect(output(target)).toBe(
      jsonToHtml(
        htmlToJson(html.replace('<p>a', '<p>xa').replace('</p>', 'y</p>')),
      ),
    );
  });
});

describe('untrusted forms', () => {
  it('never submits a form in the canvas', () => {
    const html =
      '<form action="https://evil.example/"><input name="p"/><button>x</button></form>';
    for (const editable of [true, false]) {
      const instance = edit(html, editable);
      const event = new Event('submit', { bubbles: true, cancelable: true });
      instance.view.dom.querySelector('form')?.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      expect(output(instance)).toBe(html);
    }
  });
});

describe('inline elements', () => {
  it('removes every element of the tag in one toggle', () => {
    const bold = edit(
      '<p><strong class="a"><strong>bold</strong></strong></p>',
    );
    bold.commands.selectAll();
    bold.commands.toggleInline('strong');
    expect(output(bold)).toBe('<p>bold</p>');
    expect(bold.isActive('bold')).toBe(false);

    const span = edit(
      '<p><span style="color:red"><span style="font-size:12px">text</span></span></p>',
    );
    span.commands.selectAll();
    span.commands.unsetInline('span');
    expect(output(span)).toBe('<p>text</p>');
  });

  it('extends a tag over partly formatted text without nesting it twice', () => {
    const instance = edit('<p><i>ab</i></p>');
    select(instance, 'b');
    instance.commands.toggleInline('strong');
    expect(output(instance)).toBe('<p><i>a<strong>b</strong></i></p>');
    instance.commands.selectAll();
    instance.commands.toggleInline('strong');
    expect(output(instance)).toBe('<p><i><strong>ab</strong></i></p>');
  });

  it('keeps the attributes of an existing element when the tag is extended', () => {
    const instance = edit('<p><strong style="color:red">a</strong>b</p>');
    instance.commands.selectAll();
    instance.commands.toggleInline('strong');
    expect(output(instance)).toBe(
      '<p><strong style="color:red">a</strong><strong>b</strong></p>',
    );
    instance.commands.selectAll();
    instance.commands.toggleInline('strong');
    expect(output(instance)).toBe('<p>ab</p>');
  });

  it('writes the nesting order by depth, whatever order the marks arrive in', () => {
    const json = htmlToJson('<p><a href="/x"><b>bold</b></a></p>');
    const text = json.content?.[0].content?.[0];
    expect(text?.marks?.map((mark) => mark.attrs?.depth)).toEqual([0, 1]);
    text?.marks?.reverse();
    expect(jsonToHtml(json)).toBe('<p><a href="/x"><b>bold</b></a></p>');
  });

  it('returns the original email on undo', async () => {
    const nested = '<p>hello <a href="/x"><b>bold</b> link</a></p><p>other</p>';
    const template = await renderTemplate(
      'Community/newsletters/codepen-challengers.tsx',
    );
    for (const html of [nested, template]) {
      const instance = edit(html);
      const before = instance.state.doc;
      expect(output(instance)).toBe(html);
      instance.commands.insertContentAt(at(instance, 'o') + 1, 'q');
      expect(instance.state.doc.eq(before)).toBe(false);
      instance.commands.undo();
      expect(output(instance)).toBe(html);
    }

    const stored = new Editor({
      extensions: [EmailEngine],
      content: JSON.parse(
        JSON.stringify(htmlToJson(nested), (key, value) =>
          key === 'depth' ? undefined : value,
        ),
      ),
    });
    editors.push(stored);
    stored.commands.insertContentAt(at(stored, 'o') + 1, 'q');
    stored.commands.undo();
    expect(output(stored)).toBe(nested);

    const middle = edit('<p><i><u><b>abc</b></u></i></p>');
    middle.commands.selectAll();
    middle.commands.unsetInline('u');
    expect(output(middle)).toBe('<p><i><b>abc</b></i></p>');
    middle.commands.undo();
    expect(output(middle)).toBe('<p><i><u><b>abc</b></u></i></p>');
  });

  it('edits the enclosing link when the selection is inside an <a> container', () => {
    const html = '<p><a href="/x"><img src="/a.png"/>label</a></p>';
    const linked = edit(html);
    select(linked, 'label');
    expect(linked.isActive('link')).toBe(true);
    expect(linked.commands.setLink({ href: '/y' })).toBe(true);
    expect(output(linked)).toBe(
      '<p><a href="/y"><img src="/a.png"/>label</a></p>',
    );

    const unlinked = edit(html);
    select(unlinked, 'label');
    expect(unlinked.commands.unsetLink()).toBe(true);
    expect(output(unlinked)).toBe('<p><img src="/a.png"/>label</p>');
    expect(unlinked.isActive('link')).toBe(false);
  });

  it('never nests a link in an <a> container the selection only touches', () => {
    const html =
      '<p>before <a href="/x"><img src="/a.png"/>label</a> after</p>';
    const into = edit(html);
    into.commands.setTextSelection({
      from: at(into, 'before'),
      to: at(into, 'label') + 3,
    });
    into.commands.setLink({ href: '/y' });
    expect(output(into)).toBe(html.replace('/x', '/y'));
    into.commands.unsetLink();
    expect(output(into)).toBe('<p>before <img src="/a.png"/>label after</p>');

    const around = edit(html);
    around.commands.setTextSelection({
      from: at(around, 'before'),
      to: at(around, 'after') + 3,
    });
    around.commands.setLink({ href: '/y' });
    const linked = output(around);
    expect(linked).toBe(
      '<p><a href="/y">before </a><a href="/y"><img src="/a.png"/>label</a><a href="/y"> aft</a>er</p>',
    );
    expect(jsonToHtml(htmlToJson(linked))).toBe(linked);
  });
});

describe('block commands', () => {
  it('merges styles into every block of a range selection', () => {
    const html =
      '<table><tbody><tr><td><p>one</p><p>two</p><h2>three</h2></td></tr></tbody></table>';
    const centered =
      '<table><tbody><tr><td><p style="text-align:center">one</p><p style="text-align:center">two</p><h2 style="text-align:center">three</h2></td></tr></tbody></table>';
    const instance = edit(html);
    const range = { from: at(instance, 'one'), to: at(instance, 'three') + 5 };
    instance.commands.setTextSelection(range);
    instance.commands.mergeStyle({ 'text-align': 'center' });
    expect(output(instance)).toBe(centered);

    const menu = edit(html);
    menu.commands.setTextSelection(range);
    setTextAlignment(menu, 'center');
    expect(output(menu)).toBe(centered);
  });

  it('leaves a list or quote alone when unwrapping it would drop blocks', () => {
    for (const [html, command] of [
      ['<ul><li><p>one</p><p>two</p></li></ul>', 'toggleBulletList'],
      ['<ul><li><p>one</p><img src="a.png"/></li></ul>', 'toggleBulletList'],
      [
        '<ol><li><div><p>one</p></div><p>two</p></li></ol>',
        'toggleOrderedList',
      ],
      [
        '<blockquote><div><p>one</p><p>two</p></div></blockquote>',
        'toggleBlockquote',
      ],
    ] as const) {
      const instance = edit(html);
      instance.commands.setTextSelection(at(instance, 'one') + 1);
      expect(instance.commands[command](), html).toBe(false);
      expect(output(instance)).toBe(html);
    }
    const single = edit('<ul><li><p>one</p></li></ul>');
    single.commands.setTextSelection(at(single, 'one') + 1);
    expect(single.commands.toggleBulletList()).toBe(true);
    expect(output(single)).toBe('<p>one</p>');
  });

  it('keeps an inserted block inside its table cell or list item', () => {
    for (const [html, expected] of [
      [
        '<table><tbody><tr><td>hello /</td></tr></tbody></table>',
        `<table><tbody><tr><td>hello ${DIVIDER}</td></tr></tbody></table>`,
      ],
      [
        '<table><tbody><tr><td>hello / world</td><td>b</td></tr></tbody></table>',
        `<table><tbody><tr><td>hello ${DIVIDER} world</td><td>b</td></tr></tbody></table>`,
      ],
      ['<ul><li>hello /</li></ul>', `<ul><li>hello ${DIVIDER}</li></ul>`],
      ['<p>hello /</p>', `<p>hello </p>${DIVIDER}`],
    ]) {
      const instance = edit(html);
      const from = at(instance, '/');
      instance.commands.setTextSelection(from + 1);
      slashCommands
        .find((item) => item.title === 'Divider')
        ?.command({ editor: instance, range: { from, to: from + 1 } });
      expect(output(instance)).toBe(expected);
      expect(jsonToHtml(htmlToJson(output(instance)))).toBe(output(instance));
    }
  });

  it('keeps pasted blocks inside a cell that held a link', () => {
    const instance = edit(
      '<table><tbody><tr><td>one <a href="/x"><img src="/a.png"/>label</a></td></tr></tbody></table>',
    );
    instance.commands.setTextSelection(at(instance, 'label') + 2);
    instance.commands.insertContent(
      '<p>para</p><hr><table><tr><td>q</td></tr></table>',
    );
    const html = output(instance);
    expect(html).toBe(
      '<table><tbody><tr><td>one <a href="/x"><img src="/a.png"/>la</a><p>para</p><hr/><table><tbody><tr><td><p>q</p></td></tr></tbody></table><a href="/x">bel</a></td></tr></tbody></table>',
    );
    expect(jsonToHtml(htmlToJson(html))).toBe(html);
  });
});

describe('selection', () => {
  it('selects the focused cell with Mod-a', () => {
    for (const cell of ['td', 'th']) {
      const instance = edit(
        `<table><tbody><tr><${cell}>one</${cell}><${cell}>two</${cell}><${cell}>three</${cell}></tr></tbody></table>`,
      );
      instance.commands.setTextSelection(at(instance, 'two') + 1);
      press(instance, 'a', true);
      const { from, to } = instance.state.selection;
      expect(instance.state.doc.textBetween(from, to)).toBe('two');
    }
    const control = edit('<div><p>one</p><p>two</p></div>');
    control.commands.setTextSelection(at(control, 'two') + 1);
    press(control, 'a', true);
    const { from, to } = control.state.selection;
    expect(control.state.doc.textBetween(from, to, '|')).toBe('one|two');
  });

  it('selects leading and trailing dividers with Mod-a', () => {
    const instance = edit(
      '<div><hr><p>one</p><hr><p>two</p><hr></div><p>out</p>',
    );
    instance.commands.setTextSelection(4);
    press(instance, 'a', true);
    expect(instance.state.selection.from).toBe(1);
    expect(instance.state.selection.to).toBe(14);
    instance.commands.toggleBold();
    expect(instance.state.selection.from).toBe(1);
    expect(instance.state.selection.to).toBe(14);
    instance.commands.deleteSelection();
    expect(output(instance)).toBe('<div></div><p>out</p>');
  });

  it('keeps the Mod-a selection through formatting when a divider is at either end', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const html of [
      '<hr/><p>one</p><p>two</p>',
      '<p>one</p><p>two</p><hr/>',
      '<div><hr/><p>one</p><p>two</p><hr/></div>',
      '<p>one</p><p>two</p>',
    ]) {
      const instance = edit(html);
      instance.commands.setTextSelection(at(instance, 'one') + 1);
      press(instance, 'a', true);
      const { from, to } = instance.state.selection;
      instance.commands.toggleBold();
      expect(instance.state.selection.from).toBe(from);
      expect(instance.state.selection.to).toBe(to);
      instance.commands.toggleItalic();
      expect(output(instance)).toBe(
        html.replace(/(one|two)/g, '<strong><em>$1</em></strong>'),
      );
    }
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('never selects the head, from a selected divider or from the command', () => {
    const html =
      '<!DOCTYPE html><html lang="en"><head><style>p{color:red}</style></head><body style="margin:0"><table><tbody><tr><td>c</td></tr></tbody></table><hr/><p>hi</p></body></html>';
    const typed = html.replace('<hr/><p>hi</p>', '<p>x</p>');
    const instance = edit(html);
    let divider = -1;
    instance.state.doc.descendants((node, position) => {
      if (node.attrs.tag === 'hr') divider = position;
    });
    instance.view.dispatch(
      instance.state.tr.setSelection(
        NodeSelection.create(instance.state.doc, divider),
      ),
    );
    press(instance, 'a', true);
    instance.view.dispatch(instance.state.tr.insertText('x'));
    expect(output(instance)).toBe(typed);

    const command = edit(html);
    command.commands.setTextSelection(at(command, 'hi'));
    command.commands.selectAll();
    command.commands.keyboardShortcut('Backspace');
    expect(output(command)).toBe(html.replace('<hr/><p>hi</p>', ''));

    const alone = edit(html.replace('<p>hi</p>', ''));
    alone.view.dispatch(
      alone.state.tr.setSelection(
        NodeSelection.create(alone.state.doc, divider),
      ),
    );
    press(alone, 'a', true);
    expect(alone.state.selection).toBeInstanceOf(NodeSelection);
  });

  it('offers no gap cursor between table rows or cells', () => {
    const instance = edit(
      '<table><tbody><tr><td>one</td></tr></tbody></table><p>after</p>',
    );
    instance.commands.setTextSelection(7);
    press(instance, 'ArrowRight');
    expect(instance.state.selection.$from.parent.attrs.tag).not.toBe('tbody');
    instance.view.dispatch(instance.state.tr.insertText('x'));
    const html = output(instance);
    expect(html).toBe(
      '<table><tbody><tr><td>one</td></tr></tbody></table><p>xafter</p>',
    );
    expect(jsonToHtml(htmlToJson(html))).toBe(html);
  });

  it('keeps hidden comments on Backspace and Delete at a block edge', () => {
    const html =
      '<div><!--[if mso]><table><tr><td><![endif]--><p>hi</p><!--[if mso]></td></tr></table><![endif]--></div>';
    const instance = edit(html);
    instance.commands.setTextSelection(3);
    press(instance, 'Backspace');
    expect(output(instance)).toBe(html);
    instance.commands.setTextSelection(5);
    press(instance, 'Delete');
    expect(output(instance)).toBe(html);
    for (const [ctrlKey, shiftKey] of [
      [true, false],
      [false, true],
    ]) {
      instance.commands.setTextSelection(3);
      press(instance, 'Backspace', ctrlKey, shiftKey);
      expect(output(instance)).toBe(html);
      instance.commands.setTextSelection(5);
      press(instance, 'Delete', ctrlKey, shiftKey);
      expect(output(instance)).toBe(html);
    }

    const divider = edit('<div><hr/><p>hi</p></div>');
    divider.commands.setTextSelection(3);
    press(divider, 'Backspace');
    expect(output(divider)).toBe('<div><p>hi</p></div>');
  });

  it('joins paragraphs separated by whitespace on Backspace and Delete', () => {
    for (const html of ['<div><p>a</p> <p>b</p></div>', '<p>a</p> <p>b</p>']) {
      const joined = html.replace('</p> <p>', '');
      const back = edit(html);
      for (let presses = 0; presses < 2; presses++) {
        back.commands.setTextSelection(at(back, 'b'));
        press(back, 'Backspace');
      }
      expect(output(back)).toBe(joined);

      const forward = edit(html);
      for (let presses = 0; presses < 2; presses++) {
        forward.commands.setTextSelection(at(forward, 'a') + 1);
        press(forward, 'Delete');
      }
      expect(output(forward)).toBe(joined);
    }
  });
});

describe('document comments', () => {
  it('keeps comments outside head and body through the editor', () => {
    const html =
      '<!DOCTYPE html><html><!--[if mso]><xml>x</xml><![endif]--><head></head><!--mid--><body><p>x</p></body><!--after--></html><!--end-->';
    expect(output(edit(html))).toBe(html);
  });
});

describe('clipboard', () => {
  const copy = (instance: Editor, from: number, to: number) => {
    instance.view.dispatch(
      instance.state.tr.setSelection(
        TextSelection.create(instance.state.doc, from, to),
      ),
    );
    return instance.view.serializeForClipboard(
      instance.state.selection.content(),
    ).dom.innerHTML;
  };

  it('pastes a copied text run without its canvas wrapper', () => {
    const source = edit(
      '<td>run text<table><tbody><tr><td>x</td></tr></tbody></table></td>',
    );
    const from = at(source, 'run');
    const copied = copy(source, from, from + 3);
    const target = edit('<p>xy</p>');
    target.commands.setTextSelection(2);
    target.view.pasteHTML(copied);
    expect(output(target)).toBe('<p>xruny</p>');
  });

  it('pastes conditional comments along with the element holding them', () => {
    const instance = edit(
      '<p>x</p><a href="#" style="display:inline-block"><span><!--[if mso]><i hidden>&#8202;</i><![endif]--></span><span style="display:inline-block">Button</span><span><!--[if mso]><i hidden>&#8203;</i><![endif]--></span></a>',
    );
    const run = instance.state.doc.child(1);
    const start = instance.state.doc.child(0).nodeSize;
    const copied = copy(instance, start + 1, start + run.nodeSize - 1);
    expect(copied).not.toMatch(/<!--|<i /);
    instance.commands.setTextSelection(2);
    instance.view.pasteHTML(copied);
    const html = output(instance);
    expect(html).not.toContain('data-email');
    expect(html).not.toContain('data-pm-slice');
    expect(
      html.match(/<!--\[if mso\]><i hidden>&#820[23];<\/i><!\[endif\]-->/g),
    ).toHaveLength(4);
  });
});

describe('collaboration', () => {
  const connect = () => {
    const doc = new Doc();
    const sync = Extension.create({
      name: 'collaboration',
      addProseMirrorPlugins: () => [ySyncPlugin(doc.getXmlFragment('default'))],
    });
    const instance = new Editor({
      extensions: [EmailEngine.configure({ undoRedo: false }), sync],
    });
    editors.push(instance);
    return { doc, instance };
  };
  type Side = ReturnType<typeof connect>;
  const live = () => {
    const one = connect();
    const two = connect();
    one.doc.on('update', (update, origin) => {
      if (origin !== two) applyUpdate(two.doc, update, one);
    });
    two.doc.on('update', (update, origin) => {
      if (origin !== one) applyUpdate(one.doc, update, two);
    });
    return { one, two };
  };
  const exchange = (one: Side, two: Side) => {
    const fromOne = encodeStateAsUpdate(one.doc);
    const fromTwo = encodeStateAsUpdate(two.doc);
    applyUpdate(one.doc, fromTwo);
    applyUpdate(two.doc, fromOne);
  };
  const html = (side: Side) => output(side.instance);

  it('keeps inline nesting on the other client', () => {
    const { one, two } = live();
    const end = () => one.instance.state.doc.content.size - 1;

    one.instance.commands.setContent(
      htmlToJson('<p><b>a</b><i><b>b</b></i><b>c</b></p>'),
    );
    one.instance.chain().setTextSelection(end()).insertContent('Q').run();
    expect(html(one)).toBe('<p><b>a</b><i><b>b</b></i><b>cQ</b></p>');
    expect(html(two)).toBe(html(one));

    one.instance.commands.setContent(
      htmlToJson('<p><i><b>a</b></i><b><i>b</i></b><i><b>c</b></i></p>'),
    );
    one.instance.chain().setTextSelection(end()).insertContent('Q').run();
    expect(html(one)).toBe(
      '<p><i><b>a</b></i><b><i>b</i></b><i><b>cQ</b></i></p>',
    );
    expect(html(two)).toBe(html(one));

    one.instance.commands.setContent(
      htmlToJson('<p>aa <strong>bold</strong> zz</p>'),
    );
    one.instance
      .chain()
      .setTextSelection({ from: 2, to: 10 })
      .setLink({ href: 'https://x.y' })
      .run();
    expect(html(one)).toBe(
      '<p>a<a href="https://x.y">a <strong>bold</strong> z</a>z</p>',
    );
    expect(html(two)).toBe(html(one));
    expect(two.instance.view.dom.innerHTML).toBe(
      one.instance.view.dom.innerHTML,
    );
  });

  it('keeps the nesting of the sender when a remote edit arrives', () => {
    const { one, two } = live();
    one.instance.commands.setContent(htmlToJson('<p>ab<em>cd</em> ef</p>'));
    one.instance
      .chain()
      .setTextSelection({ from: 2, to: 4 })
      .toggleBold()
      .run();
    two.instance
      .chain()
      .setTextSelection(two.instance.state.doc.content.size - 1)
      .insertContent('!')
      .run();
    const expected =
      '<p>a<strong>b</strong><em><strong>c</strong>d</em> ef!</p>';
    expect(html(one)).toBe(expected);
    expect(html(two)).toBe(expected);
  });

  it('keeps a single link when two clients link the same text at once', () => {
    const one = connect();
    const two = connect();
    one.instance.commands.setContent(htmlToJson('<p>some words here</p>'));
    applyUpdate(two.doc, encodeStateAsUpdate(one.doc));
    const range = { from: 6, to: 11 };
    one.instance.chain().setTextSelection(range).setLink({ href: 'A' }).run();
    two.instance.chain().setTextSelection(range).setLink({ href: 'B' }).run();
    exchange(one, two);
    exchange(one, two);

    const merged = html(one);
    expect(html(two)).toBe(merged);
    expect(merged).toMatch(/^<p>some <a href="[AB]">words<\/a> here<\/p>$/);
    expect(jsonToHtml(htmlToJson(merged))).toBe(merged);
    one.instance.chain().setTextSelection(range).unsetLink().run();
    exchange(one, two);
    expect(html(one)).toBe('<p>some words here</p>');
    expect(html(two)).toBe('<p>some words here</p>');
  });

  it('converges when both clients seed the same email at once', () => {
    const seed =
      '<html lang="en"><head><title>t</title></head><body style="x"><p>a</p></body></html>';
    const one = connect();
    const two = connect();
    one.instance.commands.setContent(htmlToJson(seed));
    two.instance.commands.setContent(htmlToJson(seed));
    const fromOne = encodeStateAsUpdate(one.doc);
    const fromTwo = encodeStateAsUpdate(two.doc);
    expect(() => applyUpdate(one.doc, fromTwo)).not.toThrow();
    expect(() => applyUpdate(two.doc, fromOne)).not.toThrow();
    const expected = seed.replace('<p>a</p>', '<p>a</p><p>a</p>');
    expect(html(one)).toBe(expected);
    expect(html(two)).toBe(expected);
  });
});
