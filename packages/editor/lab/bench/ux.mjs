import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const base = process.env.LAB_URL ?? 'http://localhost:5180';
const out = resolve(process.argv[2] ?? 'lab/bench/results/ux');
mkdirSync(out, { recursive: true });

const paragraphs = (...texts) => ({
  type: 'doc',
  content: [
    {
      type: 'container',
      content: texts.map((text) => ({
        type: 'paragraph',
        content: text ? [{ type: 'text', text }] : [],
      })),
    },
  ],
});

const twoColumns = {
  type: 'doc',
  content: [
    {
      type: 'container',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Intro' }] },
        {
          type: 'twoColumns',
          content: [
            {
              type: 'columnsColumn',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'Left' }],
                },
              ],
            },
            {
              type: 'columnsColumn',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'Right' }],
                },
              ],
            },
          ],
        },
        { type: 'paragraph', content: [{ type: 'text', text: 'Outro' }] },
      ],
    },
  ],
};

const helpers = `
window.__ux = {
  editor: () => window.__lab.editor,
  find(text, at = 'end') {
    const { doc } = window.__lab.editor.state;
    let found = null;
    doc.descendants((node, pos) => {
      if (found !== null) return false;
      if (node.isText && node.text.includes(text)) {
        const offset = node.text.indexOf(text);
        found = pos + offset + (at === 'end' ? text.length : 0);
      }
    });
    return found;
  },
  place(text, at) {
    const pos = this.find(text, at);
    const editor = window.__lab.editor;
    editor.commands.focus();
    editor.commands.setTextSelection(pos);
    return pos;
  },
  outline() {
    const lines = [];
    window.__lab.editor.state.doc.descendants((node, pos, parent) => {
      if (!node.isTextblock) return true;
      const $pos = window.__lab.editor.state.doc.resolve(pos);
      let depth = 0;
      const lists = [];
      for (let d = $pos.depth; d > 0; d--) {
        const name = $pos.node(d).type.name;
        if (name === 'listItem') depth++;
        if (name === 'bulletList' || name === 'orderedList') lists.push(name === 'bulletList' ? 'ul' : 'ol');
      }
      const marks = new Set();
      node.descendants((child) => child.marks.forEach((m) => marks.add(m.type.name)));
      const type = node.type.name === 'heading' ? 'h' + node.attrs.level : node.type.name === 'paragraph' ? 'p' : node.type.name;
      lines.push({ type, depth, list: lists[0] ?? null, text: node.textContent, marks: [...marks] });
      return false;
    });
    const last = lines.at(-1);
    if (lines.length > 1 && last.type === 'p' && !last.text && !last.list) lines.pop();
    return lines;
  },
  texts() {
    return this.outline().map((l) => l.text);
  },
  count(name) {
    let n = 0;
    window.__lab.editor.state.doc.descendants((node) => {
      if (node.type.name === name) n++;
    });
    return n;
  },
  valid() {
    try {
      window.__lab.editor.state.doc.check();
      return true;
    } catch (error) {
      return String(error);
    }
  },
  paste(html, text) {
    const view = window.__lab.editor.view;
    const data = new DataTransfer();
    if (html) data.setData('text/html', html);
    data.setData('text/plain', text ?? '');
    const event = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true });
    view.dom.dispatchEvent(event);
  },
};
`;

const browser = await chromium.launch(
  process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH }
    : {},
);

async function open(model, doc) {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 1000 },
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  if (doc) {
    await page.addInitScript((value) => {
      window.__labLoad = value;
    }, doc);
  }
  await page.goto(`${base}/?model=${model}&preview=0`);
  await page.waitForFunction(() => window.__lab, null, { timeout: 60000 });
  await page.addScriptTag({ content: helpers });
  await page.waitForTimeout(200);
  return { page, errors };
}

const mod = 'Control';
const ev = (page, fn, arg) => page.evaluate(fn, arg);

const flows = [
  {
    name: 'Type a sentence at the end of a paragraph',
    doc: paragraphs('Alpha one', 'Beta two'),
    async run(page) {
      await ev(page, () => window.__ux.place('Alpha one'));
      const text = ' and a longer sentence typed key by key';
      const start = Date.now();
      await page.keyboard.type(text);
      const msPerKey = (Date.now() - start) / text.length;
      const texts = await ev(page, () => window.__ux.texts());
      return {
        pass: texts[0] === `Alpha one${text}`,
        detail: `${msPerKey.toFixed(1)} ms per key`,
      };
    },
  },
  {
    name: 'Enter splits a paragraph, Backspace joins it back',
    doc: paragraphs('Alpha one', 'Beta two'),
    async run(page) {
      await ev(page, () => window.__ux.place('Alpha'));
      await page.keyboard.press('Enter');
      const split = await ev(page, () => window.__ux.texts());
      await page.keyboard.press('Backspace');
      const joined = await ev(page, () => window.__ux.texts());
      return {
        pass:
          split.join('|') === 'Alpha| one|Beta two' &&
          joined.join('|') === 'Alpha one|Beta two',
        detail: `${split.join(' / ')} then ${joined.join(' / ')}`,
      };
    },
  },
  {
    name: 'Backspace at the start of a paragraph merges into the one above',
    doc: paragraphs('Alpha one', 'Beta two'),
    async run(page) {
      await ev(page, () => window.__ux.place('Beta', 'start'));
      await page.keyboard.press('Backspace');
      const texts = await ev(page, () => window.__ux.texts());
      return {
        pass: texts.join('|') === 'Alpha oneBeta two',
        detail: texts.join(' / '),
      };
    },
  },
  {
    name: 'Type "- " to start a bullet list, Tab to nest, Shift+Tab to lift, Enter twice to leave',
    doc: paragraphs('Alpha one'),
    async run(page) {
      await ev(page, () => window.__ux.place('Alpha one'));
      await page.keyboard.press('Enter');
      await page.keyboard.type('- item 1');
      await page.keyboard.press('Enter');
      await page.keyboard.type('item 2');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Tab');
      await page.keyboard.type('nested');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.type('back');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
      await page.keyboard.type('after');
      const outline = await ev(page, () => window.__ux.outline());
      const shape = outline
        .map((l) => `${l.list ?? 'p'}${l.depth}:${l.text}`)
        .join('|');
      return {
        pass:
          shape ===
          'p0:Alpha one|ul1:item 1|ul1:item 2|ul2:nested|ul1:back|p0:after',
        detail: shape,
      };
    },
  },
  {
    name: 'Type "1. " to start a numbered list',
    doc: paragraphs('Alpha one'),
    async run(page) {
      await ev(page, () => window.__ux.place('Alpha one'));
      await page.keyboard.press('Enter');
      await page.keyboard.type('1. first');
      await page.keyboard.press('Enter');
      await page.keyboard.type('second');
      const outline = await ev(page, () => window.__ux.outline());
      const shape = outline
        .map((l) => `${l.list ?? 'p'}${l.depth}:${l.text}`)
        .join('|');
      return {
        pass: shape === 'p0:Alpha one|ol1:first|ol1:second',
        detail: shape,
      };
    },
  },
  {
    name: 'Type "# " to make a heading',
    doc: paragraphs('Alpha one'),
    async run(page) {
      await ev(page, () => window.__ux.place('Alpha one'));
      await page.keyboard.press('Enter');
      await page.keyboard.type('# Title');
      const outline = await ev(page, () => window.__ux.outline());
      return {
        pass: outline[1]?.type === 'h1' && outline[1]?.text === 'Title',
        detail: outline.map((l) => `${l.type}:${l.text}`).join(' / '),
      };
    },
  },
  {
    name: 'Bold with the shortcut, then undo and redo',
    doc: paragraphs('Alpha one'),
    async run(page) {
      await ev(page, () => {
        const pos = window.__ux.find('Alpha', 'start');
        window.__lab.editor.commands.focus();
        window.__lab.editor.commands.setTextSelection({
          from: pos,
          to: pos + 5,
        });
      });
      await page.keyboard.press(`${mod}+b`);
      const bold = await ev(page, () => window.__ux.outline()[0].marks);
      await page.keyboard.press(`${mod}+z`);
      const undone = await ev(page, () => window.__ux.outline()[0].marks);
      await page.keyboard.press(`${mod}+Shift+z`);
      const redone = await ev(page, () => window.__ux.outline()[0].marks);
      return {
        pass:
          bold.includes('bold') &&
          !undone.includes('bold') &&
          redone.includes('bold'),
        detail: `marks ${bold} then ${undone.length ? undone : 'none'} then ${redone}`,
      };
    },
  },
  {
    name: 'Paste from Google Docs (bold, nested bullets, link)',
    doc: paragraphs('Alpha one'),
    async run(page) {
      await ev(page, () => window.__ux.place('Alpha one'));
      await page.keyboard.press('Enter');
      await ev(page, () =>
        window.__ux.paste(
          '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr" style="line-height:1.38;margin-top:0pt;margin-bottom:0pt;"><span style="font-size:11pt;font-family:Arial,sans-serif;color:#000000;font-weight:700;">Bold title</span></p><ul style="margin-top:0;margin-bottom:0;padding-inline-start:48px;"><li dir="ltr" style="list-style-type:disc;font-size:11pt;"><p dir="ltr" role="presentation"><span style="font-size:11pt;">First point</span></p></li><li dir="ltr"><p dir="ltr"><span style="font-size:11pt;">Second point</span></p><ul><li><p><span>Nested point</span></p></li></ul></li></ul><p dir="ltr"><a href="https://example.com/doc"><span style="color:#1155cc;text-decoration:underline;">A link</span></a></p></b>',
          'Bold title\nFirst point\nSecond point\nNested point\nA link',
        ),
      );
      const outline = await ev(page, () => window.__ux.outline());
      const shape = outline
        .map((l) => `${l.list ?? l.type}${l.depth}:${l.text}`)
        .join('|');
      const title = outline.find((l) => l.text === 'Bold title');
      const link = outline.find((l) => l.text === 'A link');
      return {
        pass:
          shape.includes('ul1:First point|ul1:Second point|ul2:Nested point') &&
          Boolean(title?.marks.includes('bold')) &&
          Boolean(link?.marks.includes('link')),
        detail: `${shape}; title marks ${title?.marks}; link marks ${link?.marks}`,
      };
    },
  },
  {
    name: 'Paste from a web page (heading, emphasis, table, image)',
    doc: paragraphs('Alpha one'),
    async run(page) {
      await ev(page, () => window.__ux.place('Alpha one'));
      await page.keyboard.press('Enter');
      await ev(page, () =>
        window.__ux.paste(
          '<h2>Web heading</h2><p>Para with <em>emphasis</em> and <strong>strong</strong></p><table><tr><td>Cell A</td><td>Cell B</td></tr></table><img src="https://example.com/a.png" alt="pic">',
          'Web heading',
        ),
      );
      const outline = await ev(page, () => window.__ux.outline());
      const texts = outline.map((l) => l.text).join('|');
      const images = await ev(
        page,
        () => window.__ux.count('image') + window.__ux.count('emailImage'),
      );
      const heading = outline.find((l) => l.text === 'Web heading');
      return {
        pass:
          heading?.type === 'h2' &&
          texts.includes('Para with emphasis and strong') &&
          texts.includes('Cell A') &&
          images > 0,
        detail: `${outline.map((l) => `${l.type}:${l.text}`).join(' / ')}; images ${images}`,
      };
    },
  },
  {
    name: 'Paste plain text with blank lines',
    doc: paragraphs('Alpha one'),
    async run(page) {
      await ev(page, () => window.__ux.place('Alpha one'));
      await page.keyboard.press('Enter');
      await ev(page, () => window.__ux.paste(null, 'line 1\nline 2\n\nline 4'));
      const texts = await ev(page, () => window.__ux.texts());
      return {
        pass: ['line 1', 'line 2', 'line 4'].every((line) =>
          texts.some((text) => text.includes(line)),
        ),
        detail: texts.join(' / '),
      };
    },
  },
  {
    name: 'Undo a paste in one step',
    doc: paragraphs('Alpha one'),
    async run(page) {
      await ev(page, () => window.__ux.place('Alpha one'));
      await ev(page, () =>
        window.__ux.paste('<p>pasted <b>bit</b></p>', 'pasted bit'),
      );
      const after = await ev(page, () => window.__ux.texts());
      await page.keyboard.press(`${mod}+z`);
      const undone = await ev(page, () => window.__ux.texts());
      return {
        pass:
          after.join('|').includes('pasted') &&
          undone.join('|') === 'Alpha one',
        detail: `${after.join(' / ')} then ${undone.join(' / ')}`,
      };
    },
  },
  {
    name: 'Select all, delete, and keep typing',
    doc: twoColumns,
    async run(page) {
      await ev(page, () => window.__ux.place('Intro'));
      await page.keyboard.press(`${mod}+a`);
      await page.keyboard.press('Backspace');
      await page.keyboard.type('fresh');
      const texts = await ev(page, () => window.__ux.texts());
      const valid = await ev(page, () => window.__ux.valid());
      const html = await ev(
        page,
        async () => (await window.__lab.autosave()).html,
      );
      return {
        pass:
          valid === true &&
          texts.join('').includes('fresh') &&
          html.includes('fresh'),
        detail: `${texts.filter(Boolean).join(' / ')}; valid ${valid}`,
      };
    },
  },
  {
    name: 'Shift+Down selects across a column layout and typing replaces it',
    doc: twoColumns,
    async run(page) {
      await ev(page, () => window.__ux.place('Intro', 'start'));
      for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowDown');
      await page.keyboard.press('Shift+End');
      await page.keyboard.type('Z');
      const texts = await ev(page, () => window.__ux.texts());
      const valid = await ev(page, () => window.__ux.valid());
      return {
        pass:
          valid === true &&
          texts.some((text) => text.includes('Z')) &&
          !texts.includes('Intro'),
        detail: `${texts.join(' / ')}; valid ${valid}`,
      };
    },
  },
  {
    name: 'Arrow keys move from one column into the next',
    doc: twoColumns,
    async run(page) {
      await ev(page, () => window.__ux.place('Left'));
      await page.keyboard.press('ArrowRight');
      await page.keyboard.type('|');
      const texts = await ev(page, () => window.__ux.texts());
      return {
        pass: texts.some((text) => text.startsWith('|Right')),
        detail: texts.join(' / '),
      };
    },
  },
  {
    name: 'Backspace in an empty column keeps the layout',
    doc: twoColumns,
    async run(page) {
      await ev(page, () => {
        const pos = window.__ux.find('Right', 'start');
        window.__lab.editor.commands.focus();
        window.__lab.editor.commands.setTextSelection({
          from: pos,
          to: pos + 5,
        });
      });
      for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace');
      const columns = await ev(
        page,
        () =>
          window.__ux.count('columnsColumn') + window.__ux.count('emailColumn'),
      );
      const texts = await ev(page, () => window.__ux.texts());
      return {
        pass: columns === 2 && texts.includes('Left'),
        detail: `${columns} columns; ${texts.join(' / ')}`,
      };
    },
  },
  {
    name: 'Insert a 3-column layout from a command and type in it',
    doc: paragraphs('Alpha one'),
    async run(page) {
      await ev(page, () => window.__ux.place('Alpha one'));
      const inserted = await ev(page, () => {
        const editor = window.__lab.editor;
        if (editor.commands.insertEmailRow)
          return editor.commands.insertEmailRow(3);
        if (editor.commands.insertColumns)
          return editor.commands.insertColumns(3);
        return false;
      });
      await page.keyboard.type('in column');
      const columns = await ev(
        page,
        () =>
          window.__ux.count('columnsColumn') + window.__ux.count('emailColumn'),
      );
      const html = await ev(
        page,
        async () => (await window.__lab.autosave()).html,
      );
      return {
        pass: inserted && columns === 3 && html.includes('in column'),
        detail: `inserted ${inserted}; ${columns} columns`,
      };
    },
  },
  {
    name: 'Three-level numbered list keeps even spacing on the canvas',
    doc: paragraphs('Alpha one'),
    async run(page) {
      await ev(page, () => window.__ux.place('Alpha one'));
      await page.keyboard.press('Enter');
      await page.keyboard.type('1. one');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Tab');
      await page.keyboard.type('one a');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Tab');
      await page.keyboard.type('one a i');
      await page.keyboard.press('Enter');
      await page.keyboard.type('one a ii');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.type('two');
      await page.waitForTimeout(100);
      const tops = await ev(page, () =>
        Array.from(window.__lab.editor.view.dom.querySelectorAll('li > p')).map(
          (p) => ({
            text: p.textContent,
            top: p.getBoundingClientRect().top,
            bottom: p.getBoundingClientRect().bottom,
          }),
        ),
      );
      const gaps = tops
        .slice(1)
        .map((item, i) => +(item.top - tops[i].bottom).toFixed(1));
      const spread = Math.max(...gaps) - Math.min(...gaps);
      return {
        pass: tops.length === 5 && spread <= 2,
        detail: `gaps between items ${gaps.join(', ')} px`,
      };
    },
  },
];

const results = [];
for (const flow of flows) {
  const row = { name: flow.name };
  for (const model of ['legacy', 'email']) {
    const { page, errors } = await open(model, flow.doc);
    try {
      const result = await flow.run(page);
      row[model] = { ...result, errors };
      if (errors.length) row[model].pass = false;
    } catch (error) {
      row[model] = { pass: false, detail: String(error).slice(0, 200), errors };
    }
    await page.close();
  }
  results.push(row);
  const mark = (r) => (r.pass ? 'pass' : 'FAIL');
  console.log(
    `${mark(row.legacy).padEnd(5)} ${mark(row.email).padEnd(5)} ${flow.name}`,
  );
}
writeFileSync(resolve(out, 'ux.json'), JSON.stringify(results, null, 2));
await browser.close();
