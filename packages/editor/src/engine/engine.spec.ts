import { Editor, Extension, getSchema, type JSONContent } from '@tiptap/core';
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
import { htmlToJson, jsonToHtml, safeAttributes } from './html';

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
    expect(templateNames.length).toBeGreaterThanOrEqual(62);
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

describe('collaboration: nested identical inline elements', () => {
  const schema = getSchema([EmailEngine.configure({ undoRedo: false })]);

  it.each([
    '<p><b><b>a</b></b></p>',
    '<p><span style="color:red"><span style="color:red">a</span>b</span></p>',
    '<p><b>a<b>b</b>c</b></p>',
    '<p><b><i><b>a</b></i></b></p>',
    '<p><b><b>a</b><b>c</b></b></p>',
    '<p><b>x</b><b><b>a</b><b>b</b></b></p>',
  ])('%s survives a sync to another client', (html) => {
    const local = prosemirrorJSONToYDoc(schema, htmlToJson(html), 'default');
    const remote = new Doc();
    applyUpdate(remote, encodeStateAsUpdate(local));
    expect(jsonToHtml(yDocToProsemirrorJSON(remote, 'default'))).toBe(html);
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

  it('collapses around a preformatted inline element, not inside it', () => {
    const html =
      '<p>\n  Hello   <span style="white-space:pre">a  b</span>   world\n</p>';
    const json = htmlToJson(html);
    expect(json.content?.[0].content).toEqual([
      { type: 'text', text: 'Hello ' },
      {
        type: 'text',
        text: 'a  b',
        marks: [
          {
            type: 'inline',
            attrs: {
              tag: 'span',
              attributes: { style: 'white-space:pre' },
              key: 0,
              depth: 0,
            },
          },
        ],
      },
      { type: 'text', text: ' world' },
    ]);
    expect(jsonToHtml(json)).toBe(html);

    const image =
      '<p>  a  <span style="white-space:pre">  <img src="/a.png"/>  </span>  b  </p>';
    expect(htmlToJson(image).content?.[0].content).toMatchObject([
      { text: 'a ' },
      { content: [{ text: '  ' }, { type: 'inlineElement' }, { text: '  ' }] },
      { text: ' b' },
    ]);
    same(image);

    const mention = '<p>\n  Set white-space: pre   on it\n</p>';
    expect(htmlToJson(mention).content?.[0].content).toEqual([
      { type: 'text', text: 'Set white-space: pre on it' },
    ]);
    same(mention);
  });

  it('keeps the spaces around inline-level elements', () => {
    for (const [html, text] of [
      ['<p>Click <button>here</button> now</p>', 'Click here now'],
      [
        '<p>Call <acronym title="t">ASAP</acronym> please</p>',
        'Call ASAP please',
      ],
      ['<div>Hello <div>block</div> world</div>', 'Helloblockworld'],
    ]) {
      const instance = edit(html);
      expect(instance.view.dom.textContent).toBe(text);
      expect(jsonToHtml(instance.getJSON())).toBe(html);
      instance.destroy();
    }
  });

  it('keeps whitespace between inline-block siblings', () => {
    const html =
      '<div><div style="display:inline-block">A</div>\n<div style="display:inline-block">B</div> <div style="display:inline-block">C</div></div>';
    expect(jsonToHtml(htmlToJson(html))).toBe(html);
    const instance = edit(html);
    expect(instance.view.dom.textContent).toBe('A B C');
    expect(jsonToHtml(instance.getJSON())).toBe(html);
  });

  it('keeps elements whose tag has a colon, underscore or dot', () => {
    const html = '<div><my_tag>text</my_tag></div>';
    expect(jsonToHtml(htmlToJson(html))).toBe(html);
    const instance = edit(html);
    expect(instance.view.dom.innerHTML).toContain('<my_tag>text</my_tag>');
    expect(jsonToHtml(instance.getJSON())).toBe(html);

    const element = (tag: string) =>
      jsonToHtml({
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            attrs: { tag, attributes: {} },
            content: [{ type: 'text', text: 'inside' }],
          },
        ],
      });
    expect(element('o:p')).toBe('<o:p>inside</o:p>');
    expect(element('st1:PersonName')).toBe(
      '<st1:PersonName>inside</st1:PersonName>',
    );
    expect(element('x.y')).toBe('<x.y>inside</x.y>');
    expect(element('o:script')).toBe('');
    expect(element('o:p onclick=x')).toBe('');
  });

  it('keeps head content and body attributes when the source has no <html> tag', () => {
    expect(
      jsonToHtml(
        htmlToJson(
          '<head><title>T</title><style>p{color:red}</style></head><body bgcolor="#eeeeee"><p>hi</p></body>',
        ),
      ),
    ).toBe(
      '<html><head><title>T</title><style>p{color:red}</style></head><body bgcolor="#eeeeee"><p>hi</p></body></html>',
    );
    expect(htmlToJson('<p>hi</p>')).toEqual({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { tag: 'p', attributes: {} },
          content: [{ type: 'text', text: 'hi' }],
        },
      ],
    });
  });

  it('keeps a doctype that is not first and comments outside head and body', () => {
    const xhtml =
      '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">';
    const page = '<html><head></head><body><p>x</p></body></html>';
    const prolog = htmlToJson(
      `<?xml version="1.0" encoding="UTF-8"?>${xhtml}${page}`,
    );
    expect(prolog.content?.[0].attrs?.doctype).toBe(xhtml);
    expect(jsonToHtml(prolog)).toContain(xhtml);

    expect(
      jsonToHtml(htmlToJson(`<!-- <!doctype a> --><!DOCTYPE html>${page}`)),
    ).toBe(`<!DOCTYPE html><!-- <!doctype a> -->${page}`);
    expect(jsonToHtml(htmlToJson(`<!-- <!doctype a> -->${page}`))).toBe(
      `<!-- <!doctype a> -->${page}`,
    );

    const outer =
      '<!DOCTYPE html><html><!--[if mso]><xml>x</xml><![endif]--><head></head><!--mid--><body><p>x</p></body><!--after--></html><!--end-->';
    expect(jsonToHtml(htmlToJson(outer))).toBe(outer);

    const hostile = htmlToJson(page);
    hostile.content![0].attrs!.comments = [['--><img onerror=x>'], 'x', null];
    expect(jsonToHtml(hostile)).toBe(`<!---- ><img onerror=x>-->${page}`);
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
      /<script|onclick|onerror|onmouseover|javascript:/i,
    );
  });

  const payload = '<img src=x onerror=alert(1)>';

  it.each([
    'java\tscript:alert(1)',
    'java\nscript:alert(1)',
    'jav\rascript:alert(1)',
    '\x01javascript:alert(1)',
    '\x1fjavascript:alert(1)',
    ' \njavascript:alert(1)',
    'javascript\t:alert(1)',
  ])('drops the javascript url %j in every sink', (url) => {
    expect(safeAttributes({ href: url })).toEqual({});
    const encoded = Array.from(url, (character) =>
      character < ' ' ? `&#${character.charCodeAt(0)};` : character,
    ).join('');
    const json = htmlToJson(`<p><a href="${encoded}">x</a></p>`);
    expect(JSON.stringify(json)).toContain('script');
    expect(jsonToHtml(json)).toBe('<p><a>x</a></p>');
    const instance = edit(`<p><a href="${encoded}">x</a></p>`);
    expect(instance.view.dom.querySelector('a')?.hasAttribute('href')).toBe(
      false,
    );
    expect(jsonToHtml(instance.getJSON())).toBe('<p><a>x</a></p>');
  });

  it('keeps ordinary urls holding spaces', () => {
    const attributes = { href: 'https://example.com/a b?javascript:x' };
    expect(safeAttributes(attributes)).toEqual(attributes);
  });

  it('drops svg animation elements that can set a javascript url', () => {
    const html =
      '<div><svg><a><animate attributeName="href" values="javascript:alert(1)"></animate><set attributeName="xlink:href" to="javascript:alert(1)"></set><text y="20">click</text></a></svg></div>';
    expect(jsonToHtml(htmlToJson(html))).toBe(
      '<div><svg><a><text y="20">click</text></a></svg></div>',
    );
    const instance = edit(html);
    expect(instance.view.dom.innerHTML).not.toMatch(
      /<animate|<set|javascript:/i,
    );
    expect(
      jsonToHtml({
        type: 'doc',
        content: [
          {
            type: 'element',
            attrs: { tag: 'svg:SET', attributes: { to: 'javascript:x' } },
          },
          { type: 'element', attrs: { tag: 'animate', attributes: {} } },
        ],
      }),
    ).toBe('');
  });

  it('drops meta refresh and base on import and serialization', () => {
    const html =
      '<html><head><meta content="text/html; charset=UTF-8" http-equiv="Content-Type"/><meta http-equiv=" Refresh" content="0;url=https://evil.example/"><base href="https://evil.example/"></head><body><p>x</p><meta http-equiv="refresh" content="0;url=https://evil.example/"><base href="https://evil.example/"></body></html>';
    const json = htmlToJson(html);
    expect(JSON.stringify(json)).not.toMatch(/refresh|evil\.example/i);
    expect(jsonToHtml(json)).toBe(
      '<html><head><meta content="text/html; charset=UTF-8" http-equiv="Content-Type"/></head><body><p>x</p></body></html>',
    );
    const refresh = {
      tag: 'meta',
      attributes: {
        'HTTP-equiv': ' Refresh ',
        content: '0;url=https://evil.example/',
      },
    };
    expect(
      jsonToHtml({
        type: 'doc',
        content: [
          { type: 'voidElement', attrs: refresh },
          {
            type: 'voidElement',
            attrs: { tag: 'base', attributes: { href: '/x' } },
          },
          {
            type: 'paragraph',
            attrs: { tag: 'p', attributes: {} },
            content: [
              {
                type: 'text',
                text: 'x',
                marks: [{ type: 'inline', attrs: refresh }],
              },
            ],
          },
        ],
      }),
    ).toBe('<p>x</p>');
  });

  it('keeps a base without href and svg animation of non-url attributes', () => {
    for (const html of [
      '<html><head><link rel="preload" as="image" href="/a.png"/><base target="_blank"/></head><body><p>x</p></body></html>',
      '<div><svg width="24" height="24"><animate attributeName="opacity" values="0;1" dur="1s"></animate><set attributeName="fill" to="red"></set><rect width="24" height="24"></rect></svg></div>',
    ]) {
      expect(jsonToHtml(htmlToJson(html))).toBe(html);
    }
    expect(
      jsonToHtml(
        htmlToJson(
          '<div><svg><a><set attributeName=" XLINK:HREF " to="javascript:alert(1)"></set><animate values="x"></animate><text y="20">click</text></a></svg></div>',
        ),
      ),
    ).toBe('<div><svg><a><text y="20">click</text></a></svg></div>');
    expect(
      jsonToHtml({
        type: 'doc',
        content: [
          {
            type: 'element',
            attrs: {
              tag: 'animate',
              attributes: { attributeName: 'opacity', ATTRIBUTENAME: 'href' },
            },
          },
        ],
      }),
    ).toBe('');
    const html =
      '<div><svg><animate attributeName="opacity" values="0;1"></animate><rect></rect></svg></div>';
    const instance = edit(html);
    expect(instance.view.dom.innerHTML).not.toMatch(/<animate/i);
    expect(jsonToHtml(instance.getJSON())).toBe(html);
  });

  it('drops frames like iframes', () => {
    const frames = (frameset: string, frame: string) => ({
      type: 'doc',
      content: [
        {
          type: 'element',
          attrs: { tag: frameset, attributes: {} },
          content: [
            {
              type: 'element',
              attrs: {
                tag: frame,
                attributes: { src: 'https://evil.example/' },
              },
            },
          ],
        },
        {
          type: 'paragraph',
          attrs: { tag: 'p', attributes: {} },
          content: [{ type: 'text', text: 'ok' }],
        },
      ],
    });
    const imported = htmlToJson(
      '<div><frameset><frame src="https://evil.example/"></frameset><p>ok</p></div>',
    );
    expect(JSON.stringify(imported)).not.toMatch(/frame/);
    expect(jsonToHtml(imported)).toBe('<div><p>ok</p></div>');
    expect(jsonToHtml(frames('frameset', 'frame'))).toBe('<p>ok</p>');
    expect(jsonToHtml(frames('div', 'x:FRAME'))).toBe('<div></div><p>ok</p>');
    editor = new Editor({
      extensions: [EmailEngine],
      content: frames('FrameSet', 'frame'),
    });
    expect(editor.view.dom.querySelector('frame, frameset')).toBeNull();
    expect(editor.view.dom.innerHTML).not.toContain('evil.example');
    expect(jsonToHtml(editor.getJSON())).toBe('<p>ok</p>');
  });

  it('escapes style text under math or select reached through an svg breakout', () => {
    const el = (tag: string, content: JSONContent[]): JSONContent => ({
      type: 'element',
      attrs: { tag, attributes: {} },
      content,
    });
    const style = (text = payload): JSONContent => ({
      type: 'paragraph',
      attrs: { tag: 'style', attributes: {} },
      content: [{ type: 'text', text }],
    });
    const hello = { ...style('hello'), attrs: { tag: 'p', attributes: {} } };
    for (const node of [
      el('svg', [el('div', [el('math', [el('title', [style()])])])]),
      el('div', [
        hello,
        el('svg', [el('p', [el('math', [el('desc', [style()])])])]),
      ]),
      el('svg', [
        el('table', [
          el('tr', [el('td', [el('math', [el('foreignObject', [style()])])])]),
        ]),
      ]),
      el('svg', [
        el('p', [el('select', [el('title', [style(`</select>${payload}`)])])]),
      ]),
    ]) {
      expect(jsonToHtml({ type: 'doc', content: [node] })).not.toContain(
        '<img',
      );
    }
    expect(
      jsonToHtml({
        type: 'doc',
        content: [
          el('svg', [el('div', [el('svg', [el('title', [style()])])])]),
        ],
      }),
    ).toBe(
      `<svg><div><svg><title><style>${payload}</style></title></svg></div></svg>`,
    );
  });

  it.each([
    `>${payload}`,
    `->${payload}`,
    `>->${payload}`,
    `-->${payload}`,
    `a---->>${payload}`,
    `a--!--!>>${payload}`,
    `-->!>${payload}`,
  ])('comment data %s cannot close the comment', (data) => {
    const block = jsonToHtml({
      type: 'doc',
      content: [{ type: 'commentBlock', attrs: { data, space: '' } }],
    });
    const inline = jsonToHtml({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { tag: 'p', attributes: {} },
          content: [{ type: 'comment', attrs: { data } }],
        },
      ],
    });
    expect(inline).toBe(`<p>${block}</p>`);
    expect(block.startsWith('<!--') && block.endsWith('-->')).toBe(true);
    const inner = block.slice(4, -3);
    expect(inner).not.toMatch(/^-?>|--!?>/);
    expect(inner.replace(/ >/g, '>')).toBe(data);
  });

  it('writes parsed comments back unchanged', () => {
    const html =
      '<div><!--[if mso]><table><tr><td><![endif]--><p>Hi<!-- --> there<!--a->b--!c--></p></div>';
    expect(jsonToHtml(htmlToJson(html))).toBe(html);
  });

  it.each([
    'style',
    'xmp',
    'textarea',
    'title',
    'noscript',
    'noembed',
    'noframes',
  ])('a comment cannot end the raw text of <%s>', (tag) => {
    const data = `</${tag}>${payload}`;
    const safe = `<${tag}><!--<\\/${tag}>${payload}--></${tag}>`;
    expect(
      jsonToHtml({
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            attrs: { tag, attributes: {} },
            content: [{ type: 'comment', attrs: { data } }],
          },
        ],
      }),
    ).toBe(safe);
    expect(
      jsonToHtml({
        type: 'doc',
        content: [
          {
            type: 'element',
            attrs: { tag, attributes: {} },
            content: [{ type: 'commentBlock', attrs: { data, space: '' } }],
          },
        ],
      }),
    ).toBe(safe);
  });

  it('never lets noscript content end the noscript early', () => {
    expect(
      jsonToHtml(
        htmlToJson(`<noscript><!--</noscript>${payload}--></noscript>`),
      ),
    ).toBe(`<noscript><!--<\\/noscript>${payload}--></noscript>`);
    expect(
      jsonToHtml(
        htmlToJson(
          `<div><noscript><style></noscript>${payload}</style></noscript></div>`,
        ),
      ),
    ).toBe(
      `<div><noscript><style><\\/noscript>${payload}</style></noscript></div>`,
    );
    const head = jsonToHtml(
      htmlToJson(
        '<html><head><noscript><style></noscript><script>alert(1)</script></style></noscript></head><body><p>x</p></body></html>',
      ),
    );
    expect(head.match(/<\/noscript/g)).toHaveLength(1);
    const benign = '<div><noscript><img src="x" alt="y"/></noscript></div>';
    expect(jsonToHtml(htmlToJson(benign))).toBe(benign);
  });

  const styleIn = (text: string, ...tags: string[]) =>
    jsonToHtml({
      type: 'doc',
      content: [
        tags.reduceRight<JSONContent>(
          (child, tag) => ({
            type: 'element',
            attrs: { tag, attributes: {} },
            content: [child],
          }),
          {
            type: 'paragraph',
            attrs: { tag: 'style', attributes: {} },
            content: [{ type: 'text', text }],
          },
        ),
      ],
    });

  it('escapes style text inside svg and math, where it is markup', () => {
    const text = `${payload}a>b{}`;
    const escaped = '&lt;img src=x onerror=alert(1)>a>b{}';
    expect(styleIn(text, 'svg')).toBe(`<svg><style>${escaped}</style></svg>`);
    expect(styleIn(text, 'math')).toBe(
      `<math><style>${escaped}</style></math>`,
    );
    expect(styleIn(text, 'SVG', 'g')).toContain(escaped);
    expect(styleIn(text, 'math', 'foreignObject')).toContain(escaped);
    expect(styleIn(text, 'svg', 'foreignObject')).toBe(
      `<svg><foreignObject><style>${text}</style></foreignObject></svg>`,
    );
    expect(styleIn(text, 'div')).toBe(`<div><style>${text}</style></div>`);
  });

  it('keeps the bytes of a style inside svg', () => {
    for (const css of ['.a > .b{font-family:"X"}', ".a>.b{fill:url('#g')}"]) {
      expect(styleIn(css, 'div', 'svg')).toBe(
        `<div><svg><style>${css}</style></svg></div>`,
      );
    }
    expect(styleIn('a{content:"&lt;"}', 'svg')).toBe(
      '<svg><style>a{content:"&amp;lt;"}</style></svg>',
    );
  });

  it('escapes style text under math elements that stay foreign in a text integration point', () => {
    for (const tags of [
      ['math', 'mi', 'mglyph'],
      ['math', 'mtext', 'malignmark'],
      ['svg', 'title', 'math', 'mi', 'mglyph'],
      ['math', 'svg', 'foreignObject'],
    ]) {
      expect(styleIn(payload, ...tags), tags.join()).not.toContain('<img');
    }
  });

  it('escapes style text inside a select, where the style tag is ignored', () => {
    const text = `</select>${payload}`;
    expect(styleIn(text, 'select')).toBe(
      '<select><style>&lt;/select>&lt;img src=x onerror=alert(1)></style></select>',
    );
    for (const tags of [
      ['select', 'option'],
      ['select', 'optgroup'],
      ['svg', 'foreignObject', 'select', 'option'],
    ]) {
      expect(styleIn(text, ...tags), tags.join()).not.toContain('<img');
    }
  });

  it('reads a very long attribute name in linear time', () => {
    const start = performance.now();
    htmlToJson(`<p ${'A'.repeat(200_000)}>x</p>`);
    expect(performance.now() - start).toBeLessThan(1000);
    const html =
      '<table cellPadding="0" data-X="1" aB-cD="2"><tbody><tr><td>x</td></tr></tbody></table>';
    expect(jsonToHtml(htmlToJson(html))).toBe(html);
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
