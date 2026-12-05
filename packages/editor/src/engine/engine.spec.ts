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
              attributes: '{"style":"white-space:pre"}',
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

  it('keeps the content of an element whose name cannot be serialized', () => {
    for (const [html, expected] of [
      [
        '<div>On Mon, Jane <jane.doe@mail.example.co.uk> wrote:</div><p>x</p>',
        '<div>On Mon, Jane  wrote:</div><p>x</p>',
      ],
      ['<div><john@example.com><p>block</p></div>', '<div><p>block</p></div>'],
      ['<p>a <b>x <j@e.com> y</b> z</p>', '<p>a <b>x  y</b> z</p>'],
      ['<p>a <j@e.com><script>alert(1)</script> y</p>', '<p>a  y</p>'],
    ]) {
      expect(jsonToHtml(htmlToJson(html))).toBe(expected);
    }
  });

  it('ignores tag names inside comments, raw text and attribute values when detecting document tags', () => {
    for (const html of [
      '<html><body><!-- <head> --><p>a</p></body></html>',
      '<html><head><style>/* <body> */</style></head><p>a</p></html>',
      '<div><!-- <html> template --><p>a</p></div>',
      '<p>a</p><!-- wrapped in <html> later -->',
      '<p title="a <head> b">a</p>',
    ]) {
      expect(jsonToHtml(htmlToJson(html))).toBe(
        html.replace('<head> b', '&lt;head&gt; b'),
      );
    }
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
    ).toBe(`<!-- <!doctype a> --><!DOCTYPE html>${page}`);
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

  it('keeps comments that precede the doctype before it', () => {
    const page = '<html><head></head><body><p>x</p></body></html>';
    for (const lead of ['<!--[if IE]><![endif]-->', '<!-- saved -->']) {
      const html = `${lead}<!DOCTYPE html>${page}`;
      expect(jsonToHtml(htmlToJson(html))).toBe(html);
      expect(jsonToHtml(edit(html).getJSON())).toBe(html);
    }
    const json = htmlToJson(`<!--a--><!DOCTYPE html>${page}`);
    expect(jsonToHtml(htmlToJson(jsonToHtml(json)))).toBe(
      `<!--a--><!DOCTYPE html>${page}`,
    );
  });

  it('keeps a comment that a spec parser hoists above <html> in a fragment', () => {
    const html =
      '<!--[if mso]><table><tr><td><![endif]--><div>Hi</div><!--[if mso]></td></tr></table><![endif]-->';
    const parse = () => {
      const dom = new DOMParser().parseFromString('<div>Hi</div>', 'text/html');
      dom.insertBefore(
        dom.createComment('[if mso]><table><tr><td><![endif]'),
        dom.documentElement,
      );
      dom.body.appendChild(
        dom.createComment('[if mso]></td></tr></table><![endif]'),
      );
      return dom;
    };
    const json = htmlToJson(html, parse);
    expect(jsonToHtml(json)).toBe(html);
    editor = new Editor({ extensions: [EmailEngine], content: json });
    expect(jsonToHtml(editor.getJSON())).toBe(html);
  });

  it.each([
    '<table cellPadding="0"><tbody><tr><td><table cellpadding="0" cellspacing="0"><tbody><tr><td>x</td></tr></tbody></table></td></tr></tbody></table>',
    '<table cellpadding="0"><tbody><tr><td><table cellPadding="0" cellSpacing="0"><tbody><tr><td>x</td></tr></tbody></table></td></tr></tbody></table>',
  ])('keeps the attribute name case of each element: %s', (html) => {
    expect(jsonToHtml(htmlToJson(html))).toBe(html);
  });

  it.each([
    '<img alt="Banner Width=600" src="a.png" width="600"/>',
    '<p title="x CellPadding=1">t</p><table cellpadding="4"><tbody><tr><td>b</td></tr></tbody></table>',
    '<style>a>b{} <i Width="1"></style><img src="a.png" width="600"/>',
  ])('reads attribute spellings only from the attribute names of real tags: %s', (html) => {
    expect(jsonToHtml(htmlToJson(html))).toBe(html);
  });

  it('ignores tags inside comments when pairing attribute spellings', () => {
    const html =
      '<table cellPadding="0" cellSpacing="0"><tbody><tr><td>a</td></tr></tbody></table><!--[if mso]><table cellpadding="0"><tr><td><![endif]--><table cellpadding="4"><tbody><tr><td>b</td></tr></tbody></table><!--[if mso]></td></tr></table><![endif]-->';
    const output = jsonToHtml(htmlToJson(html));
    expect(output).toContain('<table cellPadding="0" cellSpacing="0">');
    expect(output).toContain('<table cellpadding="4">');
  });

  it('shares one attribute spelling when the source and the elements disagree', () => {
    const html =
      '<table cellPadding="0" title="<a cellpadding=">"><tbody><tr><td><table cellPadding="0"><tbody><tr><td>x</td></tr></tbody></table></td></tr></tbody></table>';
    expect(jsonToHtml(htmlToJson(html))).toContain(
      '<td><table cellPadding="0">',
    );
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

  it.each([
    `<svg><use href="data:image/svg+xml,&lt;svg id='x' xmlns='http://www.w3.org/2000/svg'&gt;&lt;image href='1' onerror='alert(1)' /&gt;&lt;/svg&gt;#x"/></svg>`,
    '<svg><use xlink:href="data:image/svg+xml;base64,PHN2Zy#x"></use></svg>',
    '<svg><use href=" da&#9;ta:image/svg+xml,x#x"></use></svg>',
  ])('drops a use element that references a data url: %s', (html) => {
    expect(jsonToHtml(htmlToJson(html))).toBe('<svg></svg>');
  });

  it('drops a use element with a data url from a hostile document', () => {
    expect(
      jsonToHtml({
        type: 'doc',
        content: [
          {
            type: 'element',
            attrs: { tag: 'svg', attributes: {} },
            content: [
              {
                type: 'element',
                attrs: {
                  tag: 'use',
                  attributes: { HREF: ' Data:image/svg+xml,x#x' },
                },
                content: [],
              },
            ],
          },
        ],
      }),
    ).toBe('<svg></svg>');
  });

  it('keeps use elements that reference a fragment or a file', () => {
    const html =
      '<svg><use href="#a"></use><use xlink:href="/sprite.svg#a"></use><image href="data:image/png;base64,AA"></image></svg>';
    expect(jsonToHtml(htmlToJson(html))).toBe(html);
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
      '<svg><div><svg><title><style>&lt;img src=x onerror=alert(1)></style></title></svg></div></svg>',
    );
  });

  it('filters the attributes of a mark, whichever shape they are supplied in', () => {
    const bag = { href: 'javascript:alert(1)', onclick: 'alert(1)', id: 'k' };
    for (const [attributes, expected] of [
      [bag, '<p><a id="k">x</a></p>'],
      [JSON.stringify(bag), '<p><a id="k">x</a></p>'],
      ['"onclick"', '<p><a>x</a></p>'],
      ['{"onclick"', '<p><a>x</a></p>'],
    ] as const) {
      const json = {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            attrs: { tag: 'p', attributes: {} },
            content: [
              {
                type: 'text',
                text: 'x',
                marks: [{ type: 'inline', attrs: { tag: 'a', attributes } }],
              },
            ],
          },
        ],
      };
      expect(jsonToHtml(json)).toBe(expected);
      editor?.destroy();
      editor = new Editor({ extensions: [EmailEngine], content: json });
      expect(editor.view.dom.innerHTML).not.toMatch(/onclick|javascript/);
      expect(jsonToHtml(editor.getJSON())).toBe(expected);
    }
  });

  it('escapes style text below an svg even past desc, title or foreignObject', () => {
    const el = (tag: string, content: JSONContent[]): JSONContent => ({
      type: 'element',
      attrs: { tag, attributes: {} },
      content,
    });
    const style: JSONContent = {
      type: 'paragraph',
      attrs: { tag: 'style', attributes: {} },
      content: [{ type: 'text', text: payload }],
    };
    for (const exit of ['desc', 'title', 'foreignObject']) {
      for (const node of [
        el('svg', [el('tr', [el(exit, [el('tr', []), style])])]),
        el('svg', [el('form', [el(exit, [el('form', []), style])])]),
        el('svg', [el('p', [el(exit, [el('p', [el('div', [])]), style])])]),
        el('svg', [el(exit, [el('p', [el(exit, [el('p', [])])]), style])]),
      ]) {
        expect(jsonToHtml({ type: 'doc', content: [node] })).not.toContain(
          '<img',
        );
      }
    }
    expect(
      jsonToHtml({
        type: 'doc',
        content: [el('svg', [el('tr', [el('desc', [el('tr', []), style])])])],
      }),
    ).toBe(
      '<svg><tr><desc><tr></tr><style>&lt;img src=x onerror=alert(1)></style></desc></tr></svg>',
    );
  });

  it('keeps the end tags of elements nested in a same-named element under svg or math', () => {
    const el = (tag: string, content: JSONContent[]): JSONContent => ({
      type: 'element',
      attrs: { tag, attributes: {} },
      content,
    });
    const text = (value: string): JSONContent => ({
      type: 'paragraph',
      attrs: { tag: '', attributes: {} },
      content: [{ type: 'text', text: value }],
    });
    const style: JSONContent = {
      type: 'paragraph',
      attrs: { tag: 'style', attributes: {} },
      content: [{ type: 'text', text: payload }],
    };
    const html = (...content: JSONContent[]) =>
      jsonToHtml({ type: 'doc', content });
    expect(
      html(el('svg', [el('title', [el('svg', [el('title', [text('a')])])])])),
    ).toBe('<svg><title><svg><title>a</title></svg></title></svg>');
    expect(
      html(el('svg', [el('xmp', [el('xmp', [text('a')]), text('b')])])),
    ).toBe('<svg><xmp><xmp>a</xmp>b</xmp></svg>');
    for (const outer of ['g', 'select']) {
      const inner = el('desc', [el('title', [text('x')])]);
      const nested = el('mtext', [el('div', [el('svg', [el('g', [inner])])])]);
      expect(
        html(el('math', [el(outer, [el('title', [nested])])]), style),
      ).toBe(
        `<math><${outer}><title><mtext><div><svg><g><desc><title>x</title></desc></g></svg></div></mtext></title></${outer}></math><style>${payload}</style>`,
      );
    }
    const evil = `</title></TITLE>${payload}`;
    const comment: JSONContent = {
      type: 'commentBlock',
      attrs: { data: evil },
    };
    const guarded = `<!--<\\/title><\\/TITLE>${payload}-->`;
    expect(html(el('title', [comment, el('b', [])]))).toBe(
      `<title>${guarded}<b></b></title>`,
    );
    expect(
      html(el('svg', [el('foreignObject', [el('title', [comment])])])),
    ).toBe(
      `<svg><foreignObject><title>${guarded}</title></foreignObject></svg>`,
    );
    expect(
      html(
        el('svg', [
          {
            type: 'paragraph',
            attrs: { tag: 'title', attributes: {} },
            content: [{ type: 'comment', attrs: { data: evil } }],
          },
        ]),
      ),
    ).toBe(`<svg><title>${guarded}</title></svg>`);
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
      `<svg><foreignObject><style>${escaped}</style></foreignObject></svg>`,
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

describe('large documents', () => {
  it('imports and writes a long-styled inline element around many text nodes', () => {
    const style = `${'color:red;'.repeat(6000)}display:inline-block`;
    const html = `<p><span style="${style}">${'a<b>b</b>'.repeat(6000)}</span></p>`;
    expect(jsonToHtml(htmlToJson(html))).toBe(html);
  });

  it('writes marks whose attributes are shared between text nodes once each', () => {
    const attributes = { style: 'color:red;'.repeat(2000) };
    const content = Array.from({ length: 2000 }, (_, index) => ({
      type: 'text',
      text: 'a',
      marks: [
        {
          type: 'inline',
          attrs: { tag: 'span', attributes, key: 0, depth: 0 },
        },
        ...(index % 2
          ? [{ type: 'inline', attrs: { tag: 'b', attributes: {}, depth: 1 } }]
          : []),
      ],
    }));
    const stringify = vi.spyOn(JSON, 'stringify');
    const html = jsonToHtml({
      type: 'doc',
      content: [
        { type: 'paragraph', attrs: { tag: 'p', attributes: {} }, content },
      ],
    });
    const written = stringify.mock.calls.filter(
      ([value]) => value === attributes,
    ).length;
    vi.restoreAllMocks();
    expect(html).toBe(
      `<p><span style="${attributes.style}">${'a<b>a</b>'.repeat(1000)}</span></p>`,
    );
    expect(written).toBe(1);
  });

  it('imports deeply nested inline elements in linear time', () => {
    const depth = 400;
    const html = `<p>${'<b>'.repeat(depth)}x${'</b>'.repeat(depth)}</p>`;
    const dom = new DOMParser().parseFromString(html, 'text/html');
    const childNodes = vi.spyOn(Node.prototype, 'childNodes', 'get');
    const stringify = vi.spyOn(JSON, 'stringify');
    const json = htmlToJson(html, () => dom);
    const walked = childNodes.mock.calls.length;
    const stringified = stringify.mock.calls.length;
    vi.restoreAllMocks();
    expect(jsonToHtml(json)).toBe(html);
    expect(walked).toBeLessThan(depth * 20);
    expect(stringified).toBeLessThan(depth * 20);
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

describe('ISO-2022-JP escape sequences', () => {
  const E = '\u001b';

  it('drops U+001B from imported markup', () => {
    const input = `<html><head><meta charset="ISO-2022-JP"></head><body><!--${E}$B--><p>hi</p><img src="x" ${E}(Bonerror="alert(1)"><a href="java${E}(Bscript:alert(1)">y</a><style>${E}(B--><img src=x onerror=alert(1)></style></body></html>`;
    const out = jsonToHtml(htmlToJson(input));
    expect(out).not.toContain(E);
    expect(out).not.toContain('javascript:');
    expect(out).toContain('<!--$B--><p>hi</p>');
    expect(parse(out).querySelector('[onerror]')).toBeNull();
  });

  it('drops U+001B from a JSON document without re-forming markup', () => {
    const out = jsonToHtml({
      type: 'doc',
      content: [
        {
          type: 'head',
          attrs: { doctype: `<!doctype html${E}$B>` },
          content: [
            {
              type: 'voidElement',
              attrs: {
                tag: 'meta',
                attributes: {
                  'http-equiv': `ref${E}resh`,
                  content: '0;url=//x',
                },
              },
            },
          ],
        },
        { type: 'commentBlock', attrs: { data: `a-${E}-><img src=x>` } },
        {
          type: 'commentBlock',
          attrs: { data: `[if x${E}]`, bogus: true },
        },
        {
          type: 'paragraph',
          attrs: { tag: 'style' },
          content: [{ type: 'text', text: `<${E}/style><img src=x>` }],
        },
        {
          type: 'paragraph',
          attrs: { tag: 'p', attributes: { title: `a${E}(B"b` } },
          content: [{ type: 'text', text: `t${E}$Bext` }],
        },
        {
          type: 'voidElement',
          attrs: {
            tag: 'img',
            attributes: {
              src: 'x',
              [`${E}(Bonerror`]: 'alert(1)',
              [`${E}onclick`]: '1',
            },
          },
        },
      ],
    });
    expect(out).not.toContain(E);
    expect(out).not.toMatch(/onerror|onclick|http-equiv|<!doctype/i);
    expect(out).toContain('<!--a-- ><img src=x>-->');
    expect(out).toContain('<![if x]>');
    expect(out).toContain('<style><\\/style><img src=x></style>');
    expect(out).toContain('<p title="a(B&quot;b">t$Bext</p>');
  });
});

describe('attribute names the DOM refuses', () => {
  it.each([
    '<p -x="1">x</p>',
    '<p><span -x="1">x</span><br -y="2"/></p>',
    '<html><head></head><body -x="1"><p>x</p></body></html>',
    '<h1 -x="1">x</h1>',
    '<div -x="1"><p>x</p><hr -y="2"/></div>',
    '<p><a -x="1" href="/a"><img -y="2" src="a.png"/></a></p>',
  ])('mounts %s', (html) => {
    const json = htmlToJson(html);
    const mounted = new Editor({ extensions: [EmailEngine], content: json });
    editor = mounted;
    expect(mounted.view.dom.outerHTML).not.toMatch(/-[xy]=/);
    expect(jsonToHtml(mounted.getJSON())).toBe(html);
  });

  it('mounts a JSON document whose attribute names setAttribute rejects', () => {
    const attributes = {
      '-x': '1',
      '\u001b(Bonerror': 'alert(1)',
      '1': 'a',
      '@click': 'b',
      '{{unsub}}': '',
    };
    editor = new Editor({
      extensions: [EmailEngine],
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            attrs: { tag: 'p', attributes },
            content: [{ type: 'text', text: 'x' }],
          },
        ],
      },
    });
    expect(editor.view.dom.querySelector('p')?.attributes.length).toBe(0);
    expect(jsonToHtml(editor.getJSON())).toBe(
      '<p 1="a" -x="1" @click="b" {{unsub}}="">x</p>',
    );
  });
});

describe('comments not written as <!-- -->', () => {
  const sources = [
    '<div><![if !vml]><img src="a.png"/><![endif]></div>',
    '<p class="MsoListParagraph"><![if !supportLists]><span style="mso-list:Ignore">·</span><![endif]>Item</p>',
    '<![if !mso]><p>x</p><![endif]>',
    '<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title></head><body><p>a</p></body></html>',
    '<!DOCTYPE html><html><head><![if !mso]><style>a{}</style><![endif]></head><body><p>x</p></body></html>',
    '<div><!--[endif]--><p>x</p></div>',
    '<div><!--[if mso]><i>x</i><![endif]--><p>x</p><!--[if !mso]><!--><b>y</b><!--<![endif]--></div>',
  ];

  it.each(sources)('keeps %s as written', (html) => {
    expect(jsonToHtml(htmlToJson(html))).toBe(html);
  });

  it.each(sources)('keeps %s through the editor', (html) => {
    expect(jsonToHtml(edit(html).getJSON())).toBe(html);
  });

  it('keeps them through Yjs', () => {
    const schema = getSchema([EmailEngine]);
    for (const html of sources) {
      const doc = prosemirrorJSONToYDoc(schema, htmlToJson(html), 'default');
      expect(jsonToHtml(yDocToProsemirrorJSON(doc, 'default'))).toBe(html);
    }
  });

  it('writes one supplied as JSON as a plain comment unless it is inert', () => {
    const html = (data: string) =>
      jsonToHtml({
        type: 'doc',
        content: [
          { type: 'commentBlock', attrs: { data, bogus: true, space: '' } },
          {
            type: 'paragraph',
            attrs: { tag: 'p', attributes: {} },
            content: [{ type: 'comment', attrs: { data, bogus: true } }],
          },
        ],
      });
    const plain = (data: string) => `<!--${data}--><p><!--${data}--></p>`;
    expect(html('[if !vml]')).toBe('<![if !vml]><p><![if !vml]></p>');
    for (const data of [
      '[CDATA[x]',
      '[if x]><script>alert(1)</script',
      '?><img>',
      'DOCTYPE html',
      '[if x]<img src=x>]',
    ]) {
      expect(html(data)).toBe(plain(data));
    }
    expect(html('--><img src onerror=1>')).toBe(
      plain('-- ><img src onerror=1>'),
    );
  });
});

describe('fragments starting with head-bound markup', () => {
  it.each([
    ['<style>.a{b:c}</style>', '<div class="a">x</div>'],
    ['<meta charset="utf-8"/>', '<div class="a">x</div>'],
    ['<title>Hi</title>', '<div class="a">x</div>'],
    ['<link rel="icon" href="a.png"/>', '<div class="a">x</div>'],
  ])('keeps %s%s a fragment', (head, body) => {
    const source = `${head}${body}`;
    const compliant = () =>
      new DOMParser().parseFromString(
        `<html><head>${head}</head><body>${body}</body></html>`,
        'text/html',
      );
    expect(jsonToHtml(htmlToJson(source, compliant))).toBe(source);
    expect(jsonToHtml(htmlToJson(source))).toBe(source);
  });

  it('keeps a comment the parser hoists along with them in place', () => {
    const source =
      '<!--a--><style>.a{b:c}</style><!--b--><div class="a">x</div><!--c-->';
    const compliant = () =>
      new DOMParser().parseFromString(
        '<!--a--><html><head><style>.a{b:c}</style><!--b--></head><body><div class="a">x</div><!--c--></body></html>',
        'text/html',
      );
    expect(jsonToHtml(htmlToJson(source, compliant))).toBe(source);
  });

  it('never keeps a hijacking element hoisted into the head', () => {
    const source =
      '<meta http-equiv="refresh" content="0;url=//x"/><base href="//x"/><script>x</script><div>x</div>';
    const compliant = () =>
      new DOMParser().parseFromString(
        '<html><head><meta http-equiv="refresh" content="0;url=//x"/><base href="//x"/><script>x</script></head><body><div>x</div></body></html>',
        'text/html',
      );
    expect(jsonToHtml(htmlToJson(source, compliant))).toBe('<div>x</div>');
  });

  it('still writes the document tags the source has', () => {
    for (const html of [
      '<html><head><style>.a{b:c}</style></head><body><div>x</div></body></html>',
      '<html><head></head><body><div>x</div></body></html>',
    ]) {
      expect(jsonToHtml(htmlToJson(html))).toBe(html);
    }
  });
});

describe('hostile input size', () => {
  it.each([
    ['unterminated comments', '<!--'.repeat(40000)],
    ['comment openers closed by >', '<!--a>'.repeat(40000)],
    ['unterminated declarations', `<p>x</p>${'<!a'.repeat(32000)}`],
    ['unterminated processing instructions', `<p>x</p>${'<?a'.repeat(32000)}`],
  ])('imports %s in linear time', (_name, html) => {
    const dom = new DOMParser().parseFromString(html, 'text/html');
    const start = performance.now();
    htmlToJson(html, () => dom);
    expect(performance.now() - start).toBeLessThan(500);
  });

  it('still tells written comments from bogus ones', () => {
    const html =
      '<p>a<!--[if mso]>b<![endif]-->c<!-- > -->d</p><p><!--x--><!-- y --></p>';
    expect(jsonToHtml(htmlToJson(html))).toBe(html);
    const json = htmlToJson('<div><![if !mso]><p>a</p><![endif]></div>');
    expect(JSON.stringify(json)).toContain('"bogus":true');
  });
});

describe('forms whose controls shadow DOM properties', () => {
  it.each([
    'name="childNodes"',
    'name="nodeType"',
    'id="localName"',
  ])('imports a form whose control has %s', (attribute) => {
    const html = `<p>hello</p><form><p>inside</p><input ${attribute}/></form>`;
    const clobbered = (source: string) => {
      const dom = new DOMParser().parseFromString(source, 'text/html');
      for (const form of Array.from(dom.querySelectorAll('form'))) {
        for (const control of Array.from(form.querySelectorAll('input'))) {
          for (const key of [
            control.getAttribute('name'),
            control.getAttribute('id'),
          ]) {
            if (key) Object.defineProperty(form, key, { get: () => control });
          }
        }
      }
      return dom;
    };
    expect(jsonToHtml(htmlToJson(html, clobbered))).toBe(html);
  });
});

describe('optional document tags', () => {
  it('keeps the doctype of a source without html and head tags', async () => {
    const xhtml =
      '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">';
    for (const html of [
      '<!DOCTYPE html><div>a</div>',
      '<!DOCTYPE html><title>t</title><p>a</p>',
      `${xhtml}<div>x</div>`,
    ]) {
      expect(jsonToHtml(htmlToJson(html))).toBe(html);
      expect(jsonToHtml(edit(html).getJSON())).toBe(html);
    }
    const rendered = (await render(createElement('div', null, 'x'))).replace(
      /<!--\/?\$-->/g,
      '',
    );
    expect(rendered).toBe(`${xhtml}<div>x</div>`);
    expect(jsonToHtml(htmlToJson(rendered))).toBe(rendered);
    expect(htmlToJson('<div>a</div>').content?.[0].type).toBe('paragraph');
  });

  it('writes nothing but the doctype for the head of a fragment', () => {
    const json = htmlToJson('<!DOCTYPE html><div>a</div>');
    const head = json.content?.[0];
    expect(head?.type).toBe('head');
    Object.assign(head ?? {}, {
      attrs: { ...head?.attrs, doctype: '<!DOCTYPE html><script>' },
      content: [
        {
          type: 'paragraph',
          attrs: { tag: 'script', attributes: {} },
          content: [{ type: 'text', text: 'alert(1)' }],
        },
      ],
    });
    expect(jsonToHtml(json)).toBe('<div>a</div>');
  });

  it.each([
    '<html><body><p>a</p></body></html>',
    '<html><head><title>t</title></head><p>a</p></html>',
    '<html><p>a</p></html>',
    '<html><title>t</title><p>a</p></html>',
    '<!DOCTYPE html><html lang="en"><body style="margin:0"><p>a</p></body></html>',
  ])('writes back only the head and body tags the source wrote: %s', (html) => {
    expect(jsonToHtml(htmlToJson(html))).toBe(html);
    expect(jsonToHtml(edit(html).getJSON())).toBe(html);
  });

  it('writes an omitted tag that carries attributes, and no tag it is not told about', () => {
    const json = htmlToJson('<html><body><p>a</p></body></html>');
    const head = json.content?.[0];
    Object.assign(head?.attrs ?? {}, {
      omit: ['head', '/head', 'body', '/body', '<script>'],
      body: { bgcolor: '#eee' },
    });
    expect(jsonToHtml(json)).toBe('<html><body bgcolor="#eee"><p>a</p></html>');
    Object.assign(head?.attrs ?? {}, { omit: 'head' });
    expect(jsonToHtml(json)).toBe(
      '<html><head></head><body bgcolor="#eee"><p>a</p></body></html>',
    );
  });
});

describe('leading newline of pre and textarea', () => {
  const html =
    '<div><pre>\n\nfirst\nsecond</pre><textarea>\n\nx</textarea></div>';

  it('survives a parser that drops the first newline', () => {
    const compliant = (source: string) =>
      new DOMParser().parseFromString(
        source.replace(/(<(?:pre|textarea|listing)\b[^>]*>)\n/gi, '$1'),
        'text/html',
      );
    const output = jsonToHtml(htmlToJson(html, compliant));
    expect(output).toBe(html);
    expect(jsonToHtml(htmlToJson(output, compliant))).toBe(html);
  });

  it('survives a parser that keeps the first newline', () => {
    const output = jsonToHtml(htmlToJson(html));
    expect(output).toBe(html);
    expect(jsonToHtml(edit(output).getJSON())).toBe(html);
    expect(jsonToHtml(htmlToJson('<pre>a\nb</pre>'))).toBe('<pre>a\nb</pre>');
  });
});
