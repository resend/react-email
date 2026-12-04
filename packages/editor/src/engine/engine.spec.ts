import { Editor, Extension, getSchema } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { createElement } from 'react';
import { Button, render } from 'react-email';
import {
  prosemirrorJSONToYDoc,
  yDocToProsemirrorJSON,
  ySyncPlugin,
} from 'y-prosemirror';
import { applyUpdate, Doc, encodeStateAsUpdate } from 'yjs';
import { composeReactEmail } from '../core/serializer/compose-react-email';
import { StarterKit } from '../extensions';
import { renderTemplate, templateNames } from './baseline';
import { EmailEngine } from './extensions';
import { htmlToJson, jsonToHtml } from './html';

const parse = (html: string) => {
  const dom = new DOMParser().parseFromString(html, 'text/html');
  dom.normalize();
  return dom;
};

let editor: Editor | undefined;
afterEach(() => editor?.destroy());

const edit = (content: string) => {
  editor = new Editor({
    extensions: [EmailEngine],
    content: htmlToJson(content),
  });
  return editor;
};

describe('baseline: react-email templates', () => {
  it('covers the demo templates', () => {
    expect(templateNames.length).toBeGreaterThan(50);
  });

  it.each(templateNames)('%s survives the editor unchanged', async (name) => {
    const html = await renderTemplate(name);
    const json = htmlToJson(html);
    const output = jsonToHtml(edit(html).getJSON());

    expect(output).toBe(jsonToHtml(json));
    expect(jsonToHtml(htmlToJson(output))).toBe(output);
    expect(output).toBe(html);
    expect(
      parse(output).documentElement.isEqualNode(parse(html).documentElement),
    ).toBe(true);
  });
});

describe('collaboration: yjs document, as synced by Liveblocks', () => {
  const schema = getSchema([EmailEngine.configure({ undoRedo: false })]);

  it.each(
    templateNames,
  )('%s survives a sync to another client', async (name) => {
    const json = htmlToJson(await renderTemplate(name));
    const local = prosemirrorJSONToYDoc(schema, json, 'default');
    const remote = new Doc();
    applyUpdate(remote, encodeStateAsUpdate(local));

    expect(jsonToHtml(yDocToProsemirrorJSON(remote, 'default'))).toBe(
      jsonToHtml(json),
    );
  });
});

describe('collaboration: two live editors', () => {
  const connect = () => {
    const doc = new Doc();
    const sync = Extension.create({
      name: 'collaboration',
      addProseMirrorPlugins: () => [ySyncPlugin(doc.getXmlFragment('default'))],
    });
    const instance = new Editor({
      extensions: [EmailEngine.configure({ undoRedo: false }), sync],
    });
    return { doc, instance };
  };

  it('converge on the same email after edits from both sides', async () => {
    const one = connect();
    const two = connect();
    one.doc.on('update', (update, origin) => {
      if (origin !== two) applyUpdate(two.doc, update, one);
    });
    two.doc.on('update', (update, origin) => {
      if (origin !== one) applyUpdate(one.doc, update, two);
    });
    const html = await renderTemplate('01-Barebone/welcome.tsx');
    const output = (side: { instance: Editor }) =>
      jsonToHtml(side.instance.getJSON());

    one.instance.commands.setContent(htmlToJson(html));
    expect(output(two)).toBe(html);

    let heading = 0;
    let image = 0;
    two.instance.state.doc.descendants((node, position) => {
      if (!heading && node.type.name === 'heading') heading = position;
      if (!image && node.attrs.tag === 'img') image = position;
    });
    two.instance
      .chain()
      .setTextSelection({ from: heading + 1, to: heading + 4 })
      .toggleBold()
      .run();
    one.instance
      .chain()
      .setNodeSelection(image)
      .setLink({ href: 'https://react.email' })
      .run();

    expect(output(one)).not.toBe(html);
    expect(output(one)).toContain('<a href="https://react.email"><img');
    expect(output(one)).toMatch(/<h1[^>]*><strong>/);
    expect(output(two)).toBe(output(one));
    one.instance.destroy();
    two.instance.destroy();
  });
});

describe('what exists today', () => {
  it('opens a document from the current engine and writes the same email', async () => {
    const current = new Editor({
      extensions: [StarterKit],
      content: {
        type: 'doc',
        content: [
          {
            type: 'heading',
            attrs: { level: 1 },
            content: [{ type: 'text', text: 'Hello' }],
          },
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'Some ' },
              { type: 'text', text: 'bold', marks: [{ type: 'bold' }] },
              { type: 'text', text: ' and a ' },
              {
                type: 'text',
                text: 'link',
                marks: [
                  { type: 'link', attrs: { href: 'https://react.email' } },
                ],
              },
            ],
          },
          {
            type: 'button',
            attrs: { href: 'https://react.email' },
            content: [{ type: 'text', text: 'Click' }],
          },
          {
            type: 'bulletList',
            content: [
              {
                type: 'listItem',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'One' }],
                  },
                ],
              },
            ],
          },
          { type: 'horizontalRule' },
        ],
      },
    });
    const { unformattedHtml } = await composeReactEmail({
      editor: current,
      pretty: false,
    });
    current.destroy();

    expect(unformattedHtml).toContain('Click');
    expect(jsonToHtml(edit(unformattedHtml).getJSON())).toBe(unformattedHtml);
  });

  it('inserts any React Email component as the markup it renders', async () => {
    const rendered = await render(
      createElement(Button, { href: 'https://react.email' }, 'Go'),
    );
    const markup = rendered.replace(/^<!DOCTYPE[^>]*>|<!--\/?\$-->/g, '');
    const instance = edit('<p>before</p>');
    instance.commands.insertContentAt(
      instance.state.doc.content.size,
      htmlToJson(markup).content ?? [],
    );

    expect(markup).toMatch(/^<a /);
    expect(jsonToHtml(instance.getJSON())).toBe(`<p>before</p>${markup}`);
  });
});

describe('lossless html', () => {
  const same = (html: string) =>
    expect(jsonToHtml(edit(html).getJSON())).toBe(html);

  it('keeps the nesting order of inline elements', () => {
    same(
      '<p><a href="/a"><strong>one</strong> two</a><strong><a href="/b">three</a></strong></p>',
    );
  });

  it('keeps adjacent identical inline elements apart', () => {
    same('<p><span class="a">one</span><span class="a">two</span></p>');
  });

  it('keeps comments, conditional comments and react text separators', () => {
    same(
      '<div><!--[if mso]><table><tr><td><![endif]--><p>Hi<!-- --> <!-- -->there</p><!--[if mso]></td></tr></table><![endif]--></div>',
    );
  });

  it('keeps inline content next to blocks without wrapping it', () => {
    same(
      '<div>before<img src="/a.png"/><table><tbody><tr><td>cell</td><td></td></tr></tbody></table>after<br/></div>',
    );
  });

  it('keeps attribute spelling, order and escaping', () => {
    same(
      '<table cellPadding="0" align="center" style="font-family:&quot;Inter&quot;"><tbody><tr><td>a &amp; b &lt; c &#x27;d&#x27;</td></tr></tbody></table>',
    );
  });

  it('keeps empty inline elements and head content', () => {
    same(
      '<!DOCTYPE html><html lang="en"><head><meta charSet="utf-8"/><title>T &amp; t</title><style>a > b{color:red}</style></head><body style="margin:0"><p><span class="spacer"></span>x</p></body></html>',
    );
  });

  it('shows whitespace collapsed but writes untouched blocks back as they were', () => {
    const html =
      '<p>  Hello\n   <b>world </b> <br/> again\u00a0 </p><div> </div>';
    const instance = edit(html);
    expect(instance.state.doc.firstChild?.textContent).toBe(
      'Hello worldagain\u00a0',
    );
    expect(jsonToHtml(instance.getJSON())).toBe(html);
    instance.commands.insertContentAt(1, 'Oh ');
    expect(jsonToHtml(instance.getJSON())).toBe(
      '<p>Oh Hello <b>world</b><br/>again\u00a0</p><div> </div>',
    );
  });

  it('collapses whitespace per line inside inline-block elements', () => {
    const html =
      '<p>See <a style="display:inline-block"> docs<!-- --> </a> <a>more </a></p>';
    const instance = edit(html);
    expect(instance.state.doc.firstChild?.textContent).toBe('See docs more');
    expect(jsonToHtml(instance.getJSON())).toBe(html);
  });

  it('leaves preformatted text alone', () => {
    same('<pre>  a\n  b  </pre><p style="white-space:pre-wrap">  a  b  </p>');
  });

  it('drops formatting whitespace between blocks', () => {
    expect(
      jsonToHtml(htmlToJson('<div>\n  <p>a</p>\n  <p>b</p>\n</div>')),
    ).toBe('<div><p>a</p><p>b</p></div>');
  });
});

describe('untrusted content', () => {
  const unsafe =
    '<div onclick="alert(1)"><script>alert(1)</script><a href="javascript:alert(1)" title="ok">x</a><object data="/x"></object></div>';

  it('never serializes scripts, handlers or javascript urls', () => {
    expect(jsonToHtml(htmlToJson(unsafe))).toBe(
      '<div><a title="ok">x</a></div>',
    );
  });

  it('never renders them from a hostile document', () => {
    editor = new Editor({
      extensions: [EmailEngine],
      content: {
        type: 'doc',
        content: [
          { type: 'element', attrs: { tag: 'script', attributes: {} } },
          {
            type: 'paragraph',
            attrs: {
              tag: 'img src=x onerror=alert(1)',
              attributes: { onclick: 'alert(1)' },
            },
            content: [
              {
                type: 'text',
                text: 'x',
                marks: [
                  {
                    type: 'inline',
                    attrs: {
                      tag: 'a',
                      attributes: {
                        href: ' JavaScript:alert(1)',
                        onmouseover: 'x',
                      },
                    },
                  },
                ],
              },
              {
                type: 'comment',
                attrs: { data: '--><script>alert(1)</script>' },
              },
            ],
          },
        ],
      },
    });
    const dom = editor.view.dom.innerHTML;
    expect(dom).not.toMatch(/<script|onclick|onerror|onmouseover|javascript:/i);
    expect(jsonToHtml(editor.getJSON())).not.toMatch(
      /<script|onclick|onmouseover|javascript:/i,
    );
  });
});

describe('editing', () => {
  it('toggles bold with the tiptap command and serializes it', () => {
    const instance = edit('<p style="margin:0">hello world</p>');
    instance.chain().setTextSelection({ from: 1, to: 6 }).toggleBold().run();
    expect(jsonToHtml(instance.getJSON())).toBe(
      '<p style="margin:0"><strong>hello</strong> world</p>',
    );
    instance.chain().setTextSelection({ from: 1, to: 6 }).toggleBold().run();
    expect(jsonToHtml(instance.getJSON())).toBe(
      '<p style="margin:0">hello world</p>',
    );
  });

  it('sets and removes links', () => {
    const instance = edit('<p>hello</p>');
    instance.chain().selectAll().setLink({ href: 'https://react.email' }).run();
    expect(jsonToHtml(instance.getJSON())).toBe(
      '<p><a href="https://react.email">hello</a></p>',
    );
    instance.chain().selectAll().unsetLink().run();
    expect(jsonToHtml(instance.getJSON())).toBe('<p>hello</p>');
  });

  it('keeps inline styles on the next paragraph and never splits a cell', () => {
    const instance = edit(
      '<table><tbody><tr><td>cell</td></tr></tbody></table><p style="margin:0">one</p>',
    );
    instance.commands.setTextSelection(instance.state.doc.content.size - 1);
    instance.commands.keyboardShortcut('Enter');
    instance.commands.insertContent('two');
    instance.commands.setTextSelection(7);
    instance.commands.keyboardShortcut('Enter');
    expect(jsonToHtml(instance.getJSON())).toBe(
      '<table><tbody><tr><td>cel<br/>l</td></tr></tbody></table><p style="margin:0">one</p><p style="margin:0">two</p>',
    );
  });

  it('links and unlinks a selected image', () => {
    const instance = edit('<p><img src="/a.png"/></p>');
    instance.chain().setNodeSelection(1).setLink({ href: '/x' }).run();
    expect(jsonToHtml(instance.getJSON())).toBe(
      '<p><a href="/x"><img src="/a.png"/></a></p>',
    );
    instance.chain().setNodeSelection(2).setLink({ href: '/y' }).run();
    expect(jsonToHtml(instance.getJSON())).toBe(
      '<p><a href="/y"><img src="/a.png"/></a></p>',
    );
    expect(instance.state.selection).toBeInstanceOf(NodeSelection);
    instance.chain().setNodeSelection(2).unsetLink().run();
    expect(jsonToHtml(instance.getJSON())).toBe('<p><img src="/a.png"/></p>');
  });

  it('never deletes across table cells', () => {
    const html =
      '<table><tbody><tr><td>one</td><td>two</td></tr></tbody></table>';
    const instance = edit(html);
    const at = (text: string) => {
      let found = 0;
      instance.state.doc.descendants((node, position) => {
        if (node.text === text) found = position;
      });
      return found;
    };
    instance.commands.setTextSelection({
      from: at('one') + 1,
      to: at('two') + 2,
    });
    instance.commands.deleteSelection();
    expect(jsonToHtml(instance.getJSON())).toBe(
      '<table><tbody><tr><td>o</td><td>two</td></tr></tbody></table>',
    );
  });

  it('never deletes across cells holding blocks', () => {
    const instance = edit(
      '<table><tbody><tr><td><p>one</p></td><td><p>two</p></td></tr></tbody></table>',
    );
    instance.commands.setTextSelection({ from: 6, to: 13 });
    instance.commands.deleteSelection();
    expect(jsonToHtml(instance.getJSON())).toBe(
      '<table><tbody><tr><td><p>o</p></td><td><p>two</p></td></tr></tbody></table>',
    );
  });

  it('rejects a single transaction that would merge two cells', () => {
    const html =
      '<table><tbody><tr><td>one</td><td>two</td></tr></tbody></table>';
    const instance = edit(html);
    const { tr } = instance.state;
    instance.view.dispatch(tr.delete(5, 10));
    instance.chain().setTextSelection(9).joinBackward().run();
    expect(jsonToHtml(instance.getJSON())).toBe(html);
  });

  it('selects sibling blocks but not the layout around them', () => {
    const instance = edit('<div><p>one</p><p>two</p></div><p>out</p>');
    instance.commands.setTextSelection(3);
    instance.view.someProp('handleKeyDown', (handle) =>
      handle(
        instance.view,
        new KeyboardEvent('keydown', { key: 'a', ctrlKey: true }),
      ),
    );
    instance.commands.deleteSelection();
    expect(jsonToHtml(instance.getJSON())).toBe('<div><p></p></div><p>out</p>');
  });

  it('edits inline styles in place', () => {
    const instance = edit(
      '<p class="a" style="color:red;margin:0" id="b">x</p>',
    );
    instance.commands.setTextSelection(1);
    instance.commands.mergeStyle({
      color: 'blue',
      margin: null,
      'font-size': '14px',
    });
    expect(jsonToHtml(instance.getJSON())).toBe(
      '<p class="a" style="color:blue;font-size:14px" id="b">x</p>',
    );
  });

  it('keeps a pasted linked image linked', () => {
    const instance = edit('<p>x</p>');
    instance.commands.setContent('<p><a href="/a"><img src="/a.png"></a></p>');
    expect(jsonToHtml(instance.getJSON())).toBe(
      '<p><a href="/a"><img src="/a.png"/></a></p>',
    );
  });

  it('parses pasted html into the same schema', () => {
    const instance = edit('<p>x</p>');
    instance.commands.setContent(
      '<h2 style="color:red">Title</h2><p>a <b>b</b></p><ul><li>one</li></ul>',
    );
    expect(jsonToHtml(instance.getJSON())).toBe(
      '<h2 style="color:red">Title</h2><p>a <b>b</b></p><ul><li><p>one</p></li></ul>',
    );
  });
});
