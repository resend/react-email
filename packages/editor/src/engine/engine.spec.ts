import { Editor, getSchema } from '@tiptap/core';
import { prosemirrorJSONToYDoc, yDocToProsemirrorJSON } from 'y-prosemirror';
import { applyUpdate, Doc, encodeStateAsUpdate } from 'yjs';
import { renderTemplate, templateNames } from './baseline';
import { EmailEngine } from './extensions';
import { htmlToJson, jsonToHtml } from './html';

// These templates put content straight into <Row> (<tr><img/></tr>), which
// every HTML parser moves in front of the table, so only the parsed DOM can match.
const INVALID_MARKUP = [
  'Community/newsletters/google-play-policy-update.tsx',
  'Community/notifications/yelp-recent-login.tsx',
  'Community/receipts/nike-receipt.tsx',
  'Community/reset-password/twitch-reset-password.tsx',
  'Community/reviews/airbnb-review.tsx',
  'Community/reviews/amazon-review.tsx',
  'Community/welcome/netlify-welcome.tsx',
];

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
    if (INVALID_MARKUP.includes(name)) {
      expect(output).not.toBe(html);
      expect(
        parse(output).documentElement.isEqualNode(parse(html).documentElement),
      ).toBe(true);
    } else {
      expect(output).toBe(html);
    }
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
