import { promises as fs } from 'node:fs';
import path from 'node:path';
import { render } from '../../../node';
import { pretty } from '../pretty';
import { Preview } from '../testing/preview';
import { Template } from '../testing/template';
import { formatHtml } from './index';

const prettyWithPrettier = (html: string) => pretty(html, { printWidth: 80 });

const longText = 'The quick brown fox jumps over the lazy dog. '.repeat(4);

const supported: Record<string, string> = {
  'a paragraph that wraps': `<p>${longText}</p>`,
  'inline elements that wrap': `<p>${longText}<a href="https://example.com/a/long/path">${longText}</a>, <b>bold</b>${longText}</p>`,
  'inline elements without spaces around them': `<div><span>${longText}</span><span>${longText}</span><a href="#"><b>x</b></a></div>`,
  'attributes that wrap': `<table align="center" width="100%" border="0" cellPadding="0" cellSpacing="0" role="presentation"><tbody><tr><td>x</td></tr></tbody></table>`,
  'quotes in attributes':
    '<p style="font-family:&quot;Inter&quot;" title="it\'s" data-x=\'a"b\'>x</p>',
  'class names with extra spaces': '<p class="  a   b\n c ">x</p>',
  'line breaks and blank lines in the source':
    '<div>\n<p>a</p>\n\n\n<p>b</p>\n text\n\n more</div>',
  'void elements': '<p>a<br/>b<br>c<img src="a.png" alt=""/></p><hr/>',
  lists: '<ul><li>a</li><li>b <ol><li>c</li></ol></li></ul>',
  'preformatted text': '<pre>\n  a\n    b  <b>c</b>\n</pre><pre>x\ny</pre>',
  'style elements':
    '<head><style>\n  a{color:red}\n    b{color:blue}\n</style><style></style><title>a  b</title></head>',
  'svg elements':
    '<svg viewBox="0 0 1 1"><linearGradient id="a"/><g><path d="M0 0"/></g></svg>',
  'react comments': '<!--$--><p>Hello<!-- --> <!-- -->world</p><!--/$-->',
  'multi-line comments': '<div><!-- a\n    b\n --><p>x</p></div>',
  'doctype and html':
    '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><!--$--><html lang="en"><head></head><body><p>x</p></body></html><!--/$-->',
  'outlook conditional comments':
    '<a href="#"><span><!--[if mso]><i style="mso-font-width:500%" hidden>&#8202;</i><![endif]--></span><span>Go</span></a>',
  'outlook conditional comments with unbalanced tags':
    '<div><!--[if mso]><table><tr><td><![endif]--><p>x</p><!--[if mso]></td></tr></table><![endif]--></div>',
  'unbalanced outlook conditional comments next to inline elements':
    '<s>1<!--[if mso]></td></tr></table><![endif]--></s><u>x</u>',
  'content hidden from outlook':
    '<div><!--[if !mso]><!--><a href="#">Go</a><!--<![endif]--></div>',
  'vml elements':
    '<!--[if mso]><v:roundrect href="#" strokeColor="red"><w:anchorlock/><center>Go</center></v:roundrect><![endif]-->',
  'cjk text': `<p>${'これは長い日本語の文章です。'.repeat(8)} 한국어 中文 ${longText}</p>`,
  'emoji text': `<p>${'👋 👋🏽 ❤️ 👩‍💻 🇪🇸 ✔ ©️ 1️⃣ '.repeat(8)}</p>`,
  'zero-width characters': `<p>${'\u00a0\u200c\u200b\u200d\u200e\u200f\ufeff'.repeat(40)} ${longText}</p>`,
  'template placeholders': `<p>Hi {{ name }}, ${longText}{{{ url }}}</p>`,
};

const unsupported: Record<string, string> = {
  'blank input': ' \n ',
  'carriage returns': '<p>a\r\nb</p>',
  'front matter': '---\na: b\n---\n<p>x</p>',
  scripts: '<script>a()</script>',
  textareas: '<textarea>\n a</textarea>',
  'responsive images': '<img srcset="a.png 1x, b.png 2x"/>',
  'elements prettier rejects by name':
    '<div><constructor>x</constructor></div>',
  'unquoted attributes': '<p id=a>x</p>',
  'unclosed elements': '<div><p>a</div>',
  'implicitly closed elements': '<p>a<p>b</p>',
  'unknown entities': '<p>&notit;</p>',
  'character references that are out of range':
    '<p><!--[if mso]><i>&#8208202;</i><![endif]--></p>',
  'prettier directives': '<!-- prettier-ignore --><p>x</p>',
  'a doctype after other content': '<br/><!DOCTYPE html><p>x</p>',
};

describe('formatHtml', () => {
  it.each(
    Object.entries(supported),
  )('formats %s like prettier', async (_, html) => {
    expect(formatHtml(html)).toBeDefined();
    expect(await pretty(html)).toBe(await prettyWithPrettier(html));
  });

  it.each(
    Object.entries(unsupported),
  )('leaves %s to prettier', async (_, html) => {
    expect(formatHtml(html)).toBeUndefined();
    expect(await pretty(html).catch((error) => error.message)).toBe(
      await prettyWithPrettier(html).catch((error) => error.message),
    );
  });

  it('formats rendered emails like prettier', async () => {
    const emails = [
      await render(<Template firstName="Jim" />),
      await render(<Preview />),
      await fs.readFile(
        path.resolve(__dirname, '../testing/stripe-email.html'),
        'utf8',
      ),
    ];
    for (const html of emails) {
      expect(formatHtml(html)).toBeDefined();
      expect(await pretty(html)).toBe(await prettyWithPrettier(html));
    }
  });

  it('formats already formatted emails like prettier', async () => {
    const html = await prettyWithPrettier(
      await render(<Template firstName="Jim" />),
    );

    expect(formatHtml(html)).toBeDefined();
    expect(await pretty(html)).toBe(await prettyWithPrettier(html));
  });

  it.each([
    ['a doctype', (spaces: string) => `<!DOCTYPE html${spaces}x><p>x</p>`],
    ['an unclosed doctype', (spaces: string) => `<!DOCTYPE ${spaces}<p>x</p>`],
    ['a style', (spaces: string) => `<style>a${spaces}b</style>`],
    ['an attribute', (spaces: string) => `<p class="a${spaces}b">x</p>`],
    [
      'a conditional comment',
      (spaces: string) => `<!--[if mso]>a<!${spaces}[endif]-->`,
    ],
  ])('handles very long whitespace in %s without slowing down', async (_, create) => {
    const html = create(' '.repeat(200_000));

    expect(await pretty(html).catch((error) => error.message)).toBe(
      await prettyWithPrettier(html).catch((error) => error.message),
    );
  });

  it('keeps matching prettier wherever the text around an element wraps', async () => {
    for (let length = 40; length < 90; length++) {
      const html = `<div><p>${'a'.repeat(length)}<a href="#">b</a>, <i>c d</i></p><span>${'e '.repeat(length / 2)}</span></div>`;

      expect(await pretty(html)).toBe(await prettyWithPrettier(html));
    }
  });
});
