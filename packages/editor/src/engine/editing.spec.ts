import { Editor, Extension } from '@tiptap/core';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { ySyncPlugin, yUndoPlugin, yUndoPluginKey } from 'y-prosemirror';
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

describe('untrusted names', () => {
  it('keeps clobbering attributes off the canvas', () => {
    const html =
      '<p>hello <img name="getSelection" id="pic" alt="x"/><a name="top" id="top">a</a></p><form name="createElement" id="f"><p id="keep">inside</p><input name="parentNode" id="childNodes"/></form>';
    const instance = edit(html);
    const tags = (selector: string) =>
      Array.from(
        instance.view.dom.querySelectorAll(selector),
        (element) => element.localName,
      );
    expect(output(instance)).toBe(html);
    expect(tags('[name]')).toEqual([]);
    expect(tags('[id]')).toEqual(['a', 'form', 'p']);
  });

  it('keeps them off whatever the case of a supplied tag or attribute', () => {
    const instance = new Editor({
      extensions: [EmailEngine],
      content: {
        type: 'doc',
        content: [
          {
            type: 'element',
            attrs: { tag: 'FORM', attributes: { NAME: 'head' } },
            content: [
              {
                type: 'voidElement',
                attrs: { tag: 'INPUT', attributes: { ID: 'nodeType' } },
              },
            ],
          },
        ],
      },
    });
    editors.push(instance);
    expect(instance.view.dom.querySelectorAll('[name], [id]')).toHaveLength(0);
    expect(output(instance)).toBe(
      '<FORM NAME="head"><INPUT ID="nodeType"></INPUT></FORM>',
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

  it('keeps the other attributes of a text link when its href changes', () => {
    const html =
      '<p><a href="/x" style="color:red" target="_blank" class="k">a<b>b</b></a> c</p>';
    const instance = edit(html);
    instance.commands.setTextSelection(2);
    instance.chain().extendMarkRange('link').setLink({ href: '/y' }).run();
    expect(output(instance)).toBe(html.replace('/x', '/y'));
    instance.commands.undo();
    expect(output(instance)).toBe(html);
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

  it('applies to the whole range when it runs from one <a> container into another', () => {
    const html =
      '<p>aa <a href="one" class="k"><img src="i.png"/>in1</a> mid <a href="two" style="s">t2</a> <a href="three"><img src="j.png"/>in3</a> zz</p>';
    const range = (instance: Editor) =>
      instance.commands.setTextSelection({
        from: at(instance, 'in1'),
        to: at(instance, 'in3') + 3,
      });
    const linked = edit(html);
    range(linked);
    expect(linked.commands.setLink({ href: 'N' })).toBe(true);
    const result = output(linked);
    expect(result).toBe(
      '<p>aa <a href="N" class="k"><img src="i.png"/>in1</a><a href="N"> mid </a><a href="N" style="s">t2</a><a href="N"> </a><a href="N"><img src="j.png"/>in3</a> zz</p>',
    );
    expect(jsonToHtml(htmlToJson(result))).toBe(result);
    linked.commands.undo();
    expect(output(linked)).toBe(html);

    const unlinked = edit(html);
    range(unlinked);
    expect(unlinked.can().unsetLink()).toBe(true);
    expect(output(unlinked)).toBe(html);
    expect(unlinked.commands.unsetLink()).toBe(true);
    expect(output(unlinked)).toBe(
      '<p>aa <img src="i.png"/>in1 mid t2 <img src="j.png"/>in3 zz</p>',
    );
    unlinked.commands.undo();
    expect(output(unlinked)).toBe(html);
  });
});

describe('block commands', () => {
  it('keeps attributes and structure when the node selector sets text over several blocks', () => {
    const html =
      '<p style="font-size:14px;color:red" class="a">one</p><p style="font-size:16px">two</p><ul><li class="k">i1</li><li style="x:y">i2</li></ul><h2 id="h">head</h2><div style="d:e">dv</div>';
    const text = (from: string, to: string, quote = false) => {
      const instance = edit(html);
      instance.view.dispatch(
        instance.state.tr.setSelection(
          TextSelection.create(
            instance.state.doc,
            at(instance, from) + 1,
            at(instance, to) + 1,
          ),
        ),
      );
      const chain = instance
        .chain()
        .focus()
        .clearNodes()
        .toggleNode('paragraph', 'paragraph');
      if (quote) chain.toggleBlockquote();
      chain.run();
      return output(instance);
    };
    expect(text('one', 'two')).toBe(html);
    expect(text('i1', 'i2')).toBe(html);
    expect(text('head', 'dv')).toBe(
      html.replace('<h2 id="h">head</h2>', '<p id="h">head</p>'),
    );
    expect(text('one', 'two', true)).toBe(
      html.replace(
        /^<p[^>]*>one<\/p>/,
        (first) => `<blockquote>${first}</blockquote>`,
      ),
    );

    const heading = edit(html);
    heading.commands.selectAll();
    expect(heading.commands.setNode('heading', { level: 3 })).toBe(true);
    expect(output(heading)).toBe(
      '<h3 style="font-size:14px;color:red" class="a">one</h3><h3 style="font-size:16px">two</h3><ul><li class="k">i1</li><li style="x:y">i2</li></ul><h3 id="h">head</h3><div style="d:e">dv</div>',
    );
    expect(heading.commands.setNode('codeBlock')).toBe(false);
  });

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

  it('keeps the divider when typing after inserting it', () => {
    for (const [html, expected] of [
      ['<p>hello /</p><p>next</p>', `<p>hello </p>${DIVIDER}<p>anext</p>`],
      ['<p>hello /</p>', `<p>hello </p>${DIVIDER}<p>a</p>`],
      [
        '<table><tbody><tr><td>hello /</td></tr></tbody></table>',
        `<table><tbody><tr><td>hello ${DIVIDER}<p>a</p></td></tr></tbody></table>`,
      ],
      [
        '<ul><li>hello /</li></ul>',
        `<ul><li>hello ${DIVIDER}<p>a</p></li></ul>`,
      ],
    ]) {
      const instance = edit(html);
      const from = at(instance, '/');
      instance.commands.setTextSelection(from + 1);
      slashCommands
        .find((item) => item.title === 'Divider')
        ?.command({ editor: instance, range: { from, to: from + 1 } });
      expect(instance.state.selection instanceof NodeSelection).toBe(false);
      instance.view.dispatch(instance.state.tr.insertText('a'));
      expect(output(instance)).toBe(expected);
    }
  });

  it('toggles a heading over several blocks without touching cells, items or attributes', () => {
    const html =
      '<p style="color:red">one</p><table><tbody><tr><td style="padding:8px">c</td></tr></tbody></table><ul><li>i</li></ul><div>d</div><p class="k">two</p>';
    const instance = edit(html);
    instance.commands.setTextSelection({
      from: at(instance, 'one'),
      to: at(instance, 'two') + 3,
    });
    expect(instance.commands.toggleHeading({ level: 2 })).toBe(true);
    const heading = output(instance);
    expect(heading).toBe(
      '<h2 style="color:red">one</h2><table><tbody><tr><td style="padding:8px">c</td></tr></tbody></table><ul><li>i</li></ul><div>d</div><h2 class="k">two</h2>',
    );
    expect(jsonToHtml(htmlToJson(heading))).toBe(heading);
    instance.commands.toggleHeading({ level: 2 });
    expect(output(instance)).toBe(html);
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

describe('selection stays out of the head', () => {
  const html =
    '<!DOCTYPE html><html><head><title>T</title><style>p{color:red}</style></head><body><p>hi</p></body></html>';
  const inHead = (instance: Editor) => {
    const { doc, selection } = instance.state;
    let found = false;
    doc.nodesBetween(selection.from, selection.to, (node) => {
      found ||= node.type.name === 'head';
      return false;
    });
    return found;
  };

  it('starts in the body and inserts there', () => {
    const instance = edit(html);
    expect(inHead(instance)).toBe(false);
    instance.commands.insertContent('x');
    expect(output(instance)).toBe(html.replace('<p>hi', '<p>xhi'));
  });

  it('keeps focus and select all in the body', () => {
    const instance = edit(html);
    for (const position of ['start', 'all'] as const) {
      instance.commands.focus(position);
      expect(inHead(instance)).toBe(false);
    }
    instance.commands.selectAll();
    instance.commands.insertContent('x');
    expect(output(instance)).toBe(html.replace('<p>hi', '<p>x'));
  });

  it('does not move into the head when the body loses its last textblock', () => {
    const instance = edit(html.replace('<p>hi</p>', '<div><p>hi</p></div>'));
    select(instance, 'hi');
    press(instance, 'Delete');
    press(instance, 'Delete');
    expect(inHead(instance)).toBe(false);
    instance.commands.insertContent('x');
    expect(output(instance)).toContain(
      '<head><title>T</title><style>p{color:red}</style></head>',
    );
  });

  it('leaves a template head alone on a fresh editor', async () => {
    const source = await renderTemplate(
      '01-Barebone/subscription-confirmation.tsx',
    );
    const head = source.slice(0, source.indexOf('</head>'));
    const instance = edit(source);
    expect(inHead(instance)).toBe(false);
    instance.commands.insertContent({
      type: 'voidElement',
      attrs: { tag: 'hr' },
    });
    expect(output(instance).startsWith(head)).toBe(true);
    press(instance, 'a', true);
    expect(inHead(instance)).toBe(false);
  });
});

describe('selection', () => {
  it('keeps a button when its label is replaced after Mod-a', () => {
    const html =
      '<table><tbody><tr><td><a href="https://example.com/" style="display:inline-block;padding:14px 20px" target="_blank"><span><!--[if mso]><i style="mso-font-width:500%;mso-text-raise:21px" hidden>&#8202;&#8202;</i><![endif]--></span><span style="max-width:100%;display:inline-block;line-height:120%;mso-padding-alt:0px;mso-text-raise:10.5px">Confirm Email</span><span><!--[if mso]><i style="mso-font-width:500%" hidden>&#8202;&#8202;&#8203;</i><![endif]--></span></a></td></tr></tbody></table>';
    const instance = edit(html);
    instance.commands.setTextSelection(at(instance, 'Confirm') + 3);
    press(instance, 'a', true);
    instance.view.dispatch(instance.state.tr.insertText('Go'));
    expect(output(instance)).toBe(html.replace('Confirm Email', 'Go'));
    instance.commands.undo();
    expect(output(instance)).toBe(html);

    instance.commands.setTextSelection(at(instance, 'Confirm') + 3);
    press(instance, 'a', true);
    press(instance, 'a', true);
    expect(instance.state.selection.from).toBe(4);
    expect(instance.state.selection.to).toBe(25);
  });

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

  it('keeps a text-only cell and its neighbours on Backspace and Delete', () => {
    const row = (cells: string) =>
      `<table><tbody><tr>${cells}</tr></tbody></table>`;
    for (const key of ['Backspace', 'Delete']) {
      for (const [before, after] of [
        ['<td><p>x</p></td>', '<td><p>y</p></td>'],
        ['<td>aa</td>', '<td>cc</td>'],
        ['', ''],
      ]) {
        const cleared = edit(row(`${before}<td>bb</td>${after}`));
        const end = at(cleared, 'bb') + 2;
        cleared.commands.setTextSelection(end);
        cleared.view.dispatch(cleared.state.tr.delete(end - 2, end));
        press(cleared, key);
        expect(output(cleared)).toBe(row(`${before}<td></td>${after}`));
        cleared.view.dispatch(cleared.state.tr.insertText('z'));
        expect(output(cleared)).toBe(row(`${before}<td>z</td>${after}`));
      }

      for (const tag of ['td', 'th']) {
        const html = row(
          `<${tag}><p>x</p></${tag}><${tag}>bb</${tag}><${tag}><p>y</p></${tag}>`,
        );
        const intact = edit(html);
        const edge = at(intact, 'bb') + (key === 'Backspace' ? 0 : 2);
        intact.commands.setTextSelection(edge);
        press(intact, key);
        expect(intact.state.selection.toJSON()).toEqual({
          type: 'text',
          anchor: edge,
          head: edge,
        });
        press(intact, key);
        expect(output(intact)).toBe(html);
      }
    }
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
  it('keeps a hidden conditional span on Backspace and Delete at a button label edge', () => {
    const html =
      '<div>before <a href="https://b/" style="display:inline-block"><span><!--[if mso]><i hidden>&#8202;</i><![endif]--></span><span style="display:inline-block">Click me</span><span><!--[if mso]><i hidden>&#8203;</i><![endif]--></span></a> after</div>';
    const instance = edit(html);
    expect(output(instance)).toBe(html);
    for (const [key, offset] of [
      ['Backspace', 0],
      ['Delete', 'Click me'.length],
    ] as const) {
      const position = at(instance, 'Click me') + offset;
      instance.commands.setTextSelection(position);
      for (let count = 0; count < 3; count++) {
        expect(press(instance, key)).toBe(true);
        expect(instance.state.selection.empty).toBe(true);
        expect(instance.state.selection.from).toBe(position);
        expect(output(instance)).toBe(html);
      }
    }

    const image = edit(
      '<p>a <a href="https://b/"><img src="x.png"/>text</a></p>',
    );
    image.commands.setTextSelection(at(image, 'text'));
    press(image, 'Backspace');
    expect(image.state.selection).toBeInstanceOf(NodeSelection);
  });
});

describe('delete keys at the inner edge of an inline container', () => {
  const caret = (instance: Editor, text: string, end = false) =>
    instance.commands.setTextSelection(
      at(instance, text) + (end ? text.length : 0),
    );

  it.each([
    [
      '<p>Hello and welcome, <strong>@<!-- -->alanturing</strong>, a token was created.</p>',
      '@',
      'alanturing',
    ],
    ['<p>aa <a href="#">first<br/>label</a> zz</p>', 'first', 'label'],
    [
      '<p>x<img src="a.png"/><a href="#">first<br/>label</a> zz</p>',
      'first',
      'label',
    ],
  ])('leaves the siblings of %s alone', (html, first, last) => {
    const backward = edit(html);
    caret(backward, first);
    expect(press(backward, 'Backspace')).toBeFalsy();
    expect(output(backward)).toBe(html);

    const forward = edit(html);
    caret(forward, last, true);
    expect(press(forward, 'Delete')).toBeFalsy();
    expect(output(forward)).toBe(html);
  });

  it('never merges two adjacent links', () => {
    const html = '<p><a href="#">one<br/>1</a><a href="#b">two<br/>2</a></p>';
    const forward = edit(html);
    caret(forward, '1', true);
    press(forward, 'Delete');
    expect(output(forward)).toBe(html);

    const backward = edit(html);
    caret(backward, 'two');
    press(backward, 'Backspace');
    expect(output(backward)).toBe(html);
  });

  it('still joins at the edge of the enclosing textblock', () => {
    const html =
      '<p>before</p><p><strong>@<!-- -->alan</strong></p><p>after</p>';
    const backward = edit(html);
    caret(backward, '@');
    press(backward, 'Backspace');
    expect(output(backward)).toBe(
      '<p>before<strong>@<!-- -->alan</strong></p><p>after</p>',
    );

    const forward = edit(html);
    caret(forward, 'alan', true);
    press(forward, 'Delete');
    expect(output(forward)).toBe(
      '<p>before</p><p><strong>@<!-- -->alan</strong>after</p>',
    );
  });
});

describe('document comments', () => {
  it('keeps comments outside head and body through the editor', () => {
    const html =
      '<!DOCTYPE html><html><!--[if mso]><xml>x</xml><![endif]--><head></head><!--mid--><body><p>x</p></body><!--after--></html><!--end-->';
    expect(output(edit(html))).toBe(html);
  });
});

describe('empty textblocks', () => {
  it('reloads an empty line the editor wrote as a paragraph', () => {
    const first = edit('<p>a</p><p>b</p>');
    first.commands.setTextSelection(2);
    press(first, 'Enter');
    const html = output(first);
    expect(html).toBe('<p>a</p><p></p><p>b</p>');

    const instance = edit(html);
    const types: string[] = [];
    instance.state.doc.forEach((node) => {
      types.push(node.type.name);
    });
    expect(types).toEqual(['paragraph', 'paragraph', 'paragraph']);
    instance.commands.setTextSelection(4);
    instance.view.dispatch(instance.state.tr.insertText('x'));
    expect(output(instance)).toBe('<p>a</p><p>x</p><p>b</p>');
    expect(jsonToHtml(htmlToJson(output(instance)))).toBe(output(instance));
    instance.commands.undo();
    expect(output(instance)).toBe(html);
  });

  it.each([
    '<p>a</p><p> </p><p>b</p>',
    '<p>a</p><p><!--c--></p><p>b</p>',
    '<h1></h1><p>b</p>',
  ])('keeps %s a textblock and byte exact', (html) => {
    const instance = edit(html);
    expect(output(instance)).toBe(html);
    let elements = 0;
    instance.state.doc.descendants((node) => {
      if (node.type.name === 'element') elements++;
    });
    expect(elements).toBe(0);
  });
});

describe('inline nesting order', () => {
  it('joins a new element with its twin left behind by a removed ancestor', () => {
    const instance = edit('<p><i><u><b>a</b></u>c</i></p>');
    select(instance, 'a');
    instance.commands.unsetInline('u');
    expect(output(instance)).toBe('<p><i><b>a</b>c</i></p>');
    select(instance, 'c');
    instance.commands.toggleInline('b');
    expect(output(instance)).toBe('<p><i><b>ac</b></i></p>');
    instance.commands.undo();
    instance.commands.undo();
    expect(output(instance)).toBe('<p><i><u><b>a</b></u>c</i></p>');
  });
});

describe('alias tags', () => {
  it('turns off bold, italic and strike written with their alias tags', () => {
    const part = edit('<p><b>bold</b> x</p>');
    select(part, 'bo');
    expect(part.isActive('bold')).toBe(true);
    part.commands.toggleBold();
    expect(output(part)).toBe('<p>bo<b>ld</b> x</p>');
    expect(part.isActive('bold')).toBe(false);
    part.commands.undo();
    expect(output(part)).toBe('<p><b>bold</b> x</p>');

    for (const [html, text, command, plain] of [
      ['<p><b>bold</b> x</p>', 'bold', 'toggleBold', '<p>bold x</p>'],
      ['<p><i>it</i> x</p>', 'it', 'toggleItalic', '<p>it x</p>'],
      ['<p><del>gone</del> x</p>', 'gone', 'toggleStrike', '<p>gone x</p>'],
      [
        '<p><strike>gone</strike> x</p>',
        'gone',
        'toggleStrike',
        '<p>gone x</p>',
      ],
    ] as const) {
      const instance = edit(html);
      select(instance, text);
      instance.commands[command]();
      expect(output(instance)).toBe(plain);
    }

    const mixed = edit('<p>x <b>bold</b></p>');
    mixed.commands.setTextSelection({ from: 1, to: 7 });
    mixed.commands.toggleBold();
    expect(output(mixed)).toBe('<p><strong>x </strong><b>bold</b></p>');
    mixed.commands.toggleBold();
    expect(output(mixed)).toBe('<p>x bold</p>');

    const keyed = edit('<p><b>bold</b> x</p>');
    select(keyed, 'bold');
    press(keyed, 'b', true);
    expect(output(keyed)).toBe('<p>bold x</p>');

    const container = '<p><strong><img src="a.png"/>bold</strong> x</p>';
    const inside = edit(container);
    select(inside, 'bo');
    inside.commands.toggleBold();
    expect(output(inside)).toBe(container);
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

  it('pastes copied list items as items of a list', () => {
    const source = edit('<ul><li>one</li><li>two</li><li>three</li></ul>');
    const copied = copy(source, at(source, 'ne'), at(source, 'tw') + 2);
    const paste = (html: string, clipboard = copied) => {
      const target = edit(html);
      target.commands.setTextSelection(at(target, 'xy') + 1);
      target.view.pasteHTML(clipboard);
      const pasted = output(target);
      expect(jsonToHtml(htmlToJson(pasted)), html).toBe(pasted);
      return pasted;
    };
    expect(paste('<ul><li>q</li><li>xy</li></ul>')).toBe(
      '<ul><li>q</li><li>xne</li><li>twy</li></ul>',
    );
    expect(paste('<p>xy</p>')).toBe(
      '<p>x</p><ul><li>ne</li><li>tw</li></ul><p>y</p>',
    );
    expect(paste('<ol><li><p>xy</p></li></ol>')).toBe(
      '<ol><li><p>x</p><ul><li>ne</li><li>tw</li></ul><p>y</p></li></ol>',
    );
    expect(paste('<table><tbody><tr><td>xy</td></tr></tbody></table>')).toBe(
      '<table><tbody><tr><td>x<ul><li>ne</li><li>tw</li></ul>y</td></tr></tbody></table>',
    );

    const divs = edit('<div>one</div><div>two</div>');
    const copiedDivs = copy(divs, at(divs, 'ne'), at(divs, 'tw') + 2);
    expect(paste('<div>xy</div>', copiedDivs)).toBe(
      '<div>xne</div><div>twy</div>',
    );
  });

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

  it('pastes text copied inside a td, li or div as inline text', () => {
    const html =
      '<table><tbody><tr><td style="color:red">cell text</td></tr></tbody></table><ul><li>item one</li></ul><div>div text</div><p>dest</p>';
    for (const text of ['cell', 'item', 'div ']) {
      const instance = edit(html);
      const from = at(instance, text);
      const copied = copy(instance, from, from + text.length);
      expect(copied).not.toMatch(/<(td|li|div)/);
      instance.view.pasteHTML(copied);
      expect(output(instance), text).toBe(html);
    }

    const middle = edit(html);
    const el = at(middle, 'cell') + 1;
    const copiedEl = copy(middle, el, el + 2);
    middle.commands.setTextSelection(at(middle, 'dest') + 2);
    middle.view.pasteHTML(copiedEl);
    expect(output(middle)).toBe(html.replace('<p>dest</p>', '<p>deelst</p>'));

    const end = edit(html);
    const cell = at(end, 'cell');
    const copiedCell = copy(end, cell, cell + 4);
    end.commands.setTextSelection(cell + 9);
    end.view.pasteHTML(copiedCell);
    expect(output(end)).toBe(html.replace('cell text', 'cell textcell'));
  });

  it('still copies a whole cell or several blocks as blocks', () => {
    const instance = edit(
      '<table><tbody><tr><td>cell</td></tr></tbody></table><p>one</p><p>two</p>',
    );
    instance.commands.setNodeSelection(at(instance, 'cell') - 1);
    expect(
      instance.view.serializeForClipboard(instance.state.selection.content())
        .dom.innerHTML,
    ).toContain('<td');
    expect(
      copy(instance, at(instance, 'one') + 1, at(instance, 'two') + 1),
    ).toMatch(/<p[^>]*>ne<\/p><p>t<\/p>/);
  });

  it('never keeps data-pm-slice from a multi-block paste', () => {
    const instance = edit('<div>aa</div><div>bb</div><p>dest</p>');
    const copied = copy(
      instance,
      at(instance, 'aa') + 1,
      at(instance, 'bb') + 1,
    );
    expect(copied).toContain('data-pm-slice');
    instance.commands.setTextSelection(at(instance, 'dest') + 2);
    instance.view.pasteHTML(copied);
    expect(output(instance)).not.toContain('data-pm-slice');
  });

  it('copies and pastes a comment not written as <!-- -->', () => {
    const html = '<p>a<![if !vml]><img src="a.png"/><![endif]>b</p><p>x</p>';
    const instance = edit(html);
    const copied = copy(instance, 1, instance.state.doc.child(0).nodeSize - 1);
    instance.commands.setTextSelection(at(instance, 'x') + 1);
    instance.view.pasteHTML(copied);
    expect(output(instance)).toBe(
      html.replace(
        '<p>x</p>',
        `<p>x${html.slice(3, html.indexOf('</p>'))}</p>`,
      ),
    );
  });
  it('keeps the cell or item when blocks are pasted at its start', () => {
    for (const source of [
      '<table><tbody><tr><td><p>one</p><p>two</p></td></tr></tbody></table>',
      '<div><hr/><p>one</p><p>two</p></div>',
    ]) {
      const from = edit(source);
      from.commands.setTextSelection(at(from, 'one') + 1);
      press(from, 'a', true);
      const copied = from.view.serializeForClipboard(
        from.state.selection.content(),
      ).dom.innerHTML;
      for (const html of [
        '<table><tbody><tr><td>q</td><td>xy</td><td>r</td></tr></tbody></table>',
        '<ul><li>q</li><li>xy</li></ul>',
      ]) {
        for (const offset of [0, 1, 2]) {
          const target = edit(html);
          target.commands.setTextSelection(at(target, 'xy') + offset);
          target.view.pasteHTML(copied);
          const pasted = output(target);
          expect(pasted, `${html} ${offset}`).not.toMatch(
            /<\/(td|li)><(table|div|hr|p)/,
          );
          expect(pasted, `${html} ${offset}`).toMatch(
            /<td>q<\/td><td>.*<\/td><td>r<\/td>|<li>q<\/li><li>.*<\/li><\/ul>/,
          );
          expect(jsonToHtml(htmlToJson(pasted)), html).toBe(pasted);
        }
      }
    }
  });

  it('pastes text cut inside an inline container back without nesting it', () => {
    for (const [html, text] of [
      ['<p>See <a href="https://o/">docs<br/>and guides</a> now</p>', 'and'],
      ['<p>See <a href="https://o/">docs<br/>and guides</a> now</p>', 'guides'],
      ['<p><strong>y<br/>label</strong></p>', 'lab'],
      ['<p><span style="color:red" class="c">y<br/>label</span></p>', 'lab'],
      ['<p><a href="#"><b class="x">y<br/>label</b> z</a></p>', 'lab'],
    ]) {
      const instance = edit(html);
      const from = at(instance, text);
      instance.commands.setTextSelection({ from, to: from + text.length });
      const cut = instance.view.serializeForClipboard(
        instance.state.selection.content(),
      ).dom.innerHTML;
      instance.commands.deleteSelection();
      instance.view.pasteHTML(cut);
      expect(output(instance), html).toBe(html);
      instance.commands.undo();
      instance.commands.undo();
      expect(output(instance), html).toBe(html);
    }
  });

  it('never pastes a link inside a link', () => {
    const html = '<p>See <a href="https://o/">docs<br/>and guides</a> now</p>';
    for (const [clipboard, expected] of [
      ['<a href="https://b/">ext</a>', 'aextnd'],
      ['<p>t <a href="https://b/">e<br>xt</a> u</p>', 'at e<br/>xt und'],
      ['<p>t <b><a href="https://b/">ext</a></b> u</p>', 'at <b>ext</b> und'],
    ]) {
      const instance = edit(html);
      instance.commands.setTextSelection(at(instance, 'and') + 1);
      instance.view.pasteHTML(clipboard);
      const pasted = output(instance);
      expect(pasted).toBe(html.replace('and', expected));
      expect(jsonToHtml(htmlToJson(pasted))).toBe(pasted);
    }
    const button =
      '<p>x</p><a href="#" style="display:inline-block"><span><!--[if mso]><i hidden>&#8202;</i><![endif]--></span><span style="display:inline-block">Click me</span><span><!--[if mso]><i hidden>&#8203;</i><![endif]--></span></a>';
    const instance = edit(button);
    const from = at(instance, 'Cli');
    instance.commands.setTextSelection({ from, to: from + 3 });
    const cut = instance.view.serializeForClipboard(
      instance.state.selection.content(),
    ).dom.innerHTML;
    instance.commands.deleteSelection();
    instance.view.pasteHTML(cut);
    expect(output(instance).match(/<a /g)).toHaveLength(1);
  });
});

describe('positioned inserts', () => {
  it('keeps a block inserted at a position inside its text-only cell or list item', () => {
    const cases: [string, string, number, string][] = [
      [
        '<table><tbody><tr><td>q</td><td>xy</td><td>r</td></tr></tbody></table>',
        'xy',
        1,
        '<table><tbody><tr><td>q</td><td>x<p>new</p>y</td><td>r</td></tr></tbody></table>',
      ],
      [
        '<table><tbody><tr><td>hello</td><td>n</td></tr></tbody></table>',
        'hello',
        0,
        '<table><tbody><tr><td><p>new</p>hello</td><td>n</td></tr></tbody></table>',
      ],
      [
        '<table><tbody><tr><td>hello</td><td>n</td></tr></tbody></table>',
        'hello',
        5,
        '<table><tbody><tr><td>hello<p>new</p></td><td>n</td></tr></tbody></table>',
      ],
      [
        '<ul><li>hello</li><li>n</li></ul>',
        'hello',
        5,
        '<ul><li>hello<p>new</p></li><li>n</li></ul>',
      ],
    ];
    for (const [html, text, offset, expected] of cases) {
      const instance = edit(html);
      instance.commands.insertContentAt(
        at(instance, text) + offset,
        '<p>new</p>',
      );
      expect(output(instance)).toBe(expected);
      expect(jsonToHtml(htmlToJson(expected))).toBe(expected);
      instance.commands.undo();
      expect(output(instance)).toBe(html);
    }
  });
});

describe('text-only blocks', () => {
  const page = (body: string) =>
    `<!DOCTYPE html><html lang="en"><head></head><body>${body}</body></html>`;
  const blocks = [
    '<style>.c>d{color:blue}</style>',
    '<textarea>t</textarea><select><option>a</option></select>',
    '<svg width="10" height="10"><title>logo</title><text>hi</text></svg>',
  ];

  it('never receive inline marks from a selection crossing them', () => {
    for (const block of blocks) {
      const html = page(`<p>hello</p>${block}<p>world</p>`);
      const bold = edit(html);
      bold.commands.setTextSelection(at(bold, 'hello') + 1);
      bold.commands.selectAll();
      bold.commands.toggleBold();
      expect(output(bold)).toBe(
        page(
          `<p><strong>hello</strong></p>${block}<p><strong>world</strong></p>`,
        ),
      );
      bold.commands.toggleBold();
      expect(output(bold)).toBe(html);

      const link = edit(html);
      link.commands.setTextSelection(at(link, 'hello') + 1);
      link.commands.selectAll();
      link.commands.setLink({ href: 'https://x.test' });
      expect(output(link)).toBe(
        page(
          `<p><a href="https://x.test">hello</a></p>${block}<p><a href="https://x.test">world</a></p>`,
        ),
      );
    }
  });

  it('never receive a hard break or a stored mark', () => {
    for (const [block, text] of [
      ['<style>.c{}</style>', '.c{}'],
      ['<textarea>t</textarea>', 't'],
      ['<select><option>a</option></select>', 'a'],
      ['<svg><text>hi</text></svg>', 'hi'],
    ]) {
      for (const key of ['Enter', 'Shift-Enter']) {
        const html = page(`<p>x</p>${block}`);
        const instance = edit(html);
        instance.commands.setTextSelection(at(instance, text));
        instance.commands.keyboardShortcut(key);
        expect(output(instance)).toBe(html);
        expect(instance.commands.toggleBold()).toBe(false);
      }
    }
  });
});

describe('pasted blocks', () => {
  const cell =
    '<table><tbody><tr><td class="c">xy</td><td>z</td></tr></tbody></table><p>keep</p>';

  it('keeps pasted blocks inside a text-only cell or list item and undoes them', () => {
    for (const [html, clipboard, expected] of [
      [
        cell,
        '<p>one</p><p>two</p>',
        '<table><tbody><tr><td class="c">xone<p>twoy</p></td><td>z</td></tr></tbody></table><p>keep!</p>',
      ],
      [
        cell,
        '<hr>',
        '<table><tbody><tr><td class="c">x<hr/>y</td><td>z</td></tr></tbody></table><p>keep!</p>',
      ],
      [
        '<ul><li>xy</li><li>z</li></ul><p>keep</p>',
        '<p>one</p><p>two</p>',
        '<ul><li>xone<p>twoy</p></li><li>z</li></ul><p>keep!</p>',
      ],
    ]) {
      const instance = edit(html);
      instance.view.dispatch(
        instance.state.tr.insertText('!', at(instance, 'keep') + 4),
      );
      const typed = output(instance);
      instance.commands.setTextSelection(at(instance, 'xy') + 1);
      instance.view.pasteHTML(clipboard);
      expect(output(instance)).toBe(expected);
      expect(jsonToHtml(htmlToJson(expected))).toBe(expected);
      instance.commands.undo();
      expect(output(instance)).toBe(typed);
      instance.commands.undo();
      expect(output(instance)).toBe(html);
    }
  });

  it('leaves a paste that stays inside the textblock alone', () => {
    const instance = edit(cell);
    instance.commands.setTextSelection(at(instance, 'xy') + 1);
    instance.view.pasteHTML('<p>one</p>');
    expect(output(instance)).toBe(cell.replace('xy', 'xoney'));
  });

  it('undoes a change whose inverse spans two cells', () => {
    const instance = edit(cell);
    instance.view.dispatch(
      instance.state.tr.insertText('!', at(instance, 'keep') + 4),
    );
    instance.view.dispatch(instance.state.tr.split(at(instance, 'xy') + 1));
    expect(output(instance)).not.toBe(cell.replace('keep', 'keep!'));
    instance.commands.undo();
    expect(output(instance)).toBe(cell.replace('keep', 'keep!'));
    instance.commands.undo();
    expect(output(instance)).toBe(cell);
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
  const undoable = () => {
    const doc = new Doc();
    const sync = Extension.create({
      name: 'collaboration',
      addProseMirrorPlugins: () => [
        ySyncPlugin(doc.getXmlFragment('default')),
        yUndoPlugin(),
      ],
    });
    const instance = new Editor({
      extensions: [EmailEngine.configure({ undoRedo: false }), sync],
    });
    editors.push(instance);
    return { doc, instance };
  };
  const pair = () => {
    const one = undoable();
    const two = undoable();
    one.doc.on('update', (update, origin) => {
      if (origin !== two) applyUpdate(two.doc, update, one);
    });
    two.doc.on('update', (update, origin) => {
      if (origin !== one) applyUpdate(one.doc, update, two);
    });
    return { one, two };
  };
  const manager = (side: Side) =>
    yUndoPluginKey.getState(side.instance.state as never)?.undoManager;
  const undoLast = (side: Side) => manager(side)?.undo();
  const settle = (side: Side) => manager(side)?.stopCapturing();

  it('undoes a mark that crosses another one after the other client typed', () => {
    const cases: [string, 'toggleBold' | 'toggleUnderline', number, number][] =
      [
        [
          '<p>one <a href="https://x.test">link</a> two</p>',
          'toggleBold',
          2,
          12,
        ],
        ['<p>bch<b>e p</b></p>', 'toggleUnderline', 2, 7],
      ];
    for (const [source, command, from, to] of cases) {
      const { one, two } = pair();
      one.instance.commands.setContent(htmlToJson(source));
      settle(one);
      one.instance.chain().setTextSelection({ from, to })[command]().run();
      settle(one);
      two.instance.chain().setTextSelection(1).insertContent('Q').run();
      undoLast(one);
      expect(html(one)).toBe(source.replace('<p>', '<p>Q'));
      expect(html(two)).toBe(html(one));
    }
  });

  it('keeps the depth of the marks an edit does not touch', () => {
    const { one, two } = pair();
    one.instance.commands.setContent(
      htmlToJson('<p><i><u><b>abc</b></u></i> x</p>'),
    );
    settle(one);
    one.instance
      .chain()
      .setTextSelection({ from: 1, to: 4 })
      .unsetInline('u')
      .run();
    settle(one);
    expect(html(two)).toBe('<p><i><b>abc</b></i> x</p>');
    two.instance
      .chain()
      .setTextSelection(two.instance.state.doc.content.size - 1)
      .insertContent('Q')
      .run();
    undoLast(one);
    expect(html(one)).not.toContain('<b> xQ');
    expect(html(two)).toBe(html(one));

    one.instance.commands.setContent(
      htmlToJson('<p>aa <strong>bold</strong> zz</p>'),
    );
    settle(one);
    one.instance
      .chain()
      .setTextSelection({ from: 2, to: 10 })
      .setLink({ href: 'https://x.y' })
      .run();
    settle(one);
    expect(html(one)).toBe(
      '<p>a<a href="https://x.y">a <strong>bold</strong> z</a>z</p>',
    );
    two.instance.chain().setTextSelection(7).insertContent('Q').run();
    undoLast(one);
    expect(html(one)).not.toContain('<strong><strong>');
    expect(html(two)).toBe(html(one));
  });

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
