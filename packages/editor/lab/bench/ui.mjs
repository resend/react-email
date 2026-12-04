import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const base = process.env.LAB_URL ?? 'http://localhost:5180';
const out = resolve('lab/bench/results');
mkdirSync(out, { recursive: true });

const browser = await chromium.launch(
  process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH }
    : {},
);
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

async function open(doc = 'cart') {
  const page = await browser.newPage({
    viewport: { width: 1600, height: 1000 },
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${base}/?model=email&doc=${doc}&preview=0`);
  await page.waitForFunction(() => window.__labReady, null, { timeout: 60000 });
  return { page, errors };
}

const count = (page, type) =>
  page.evaluate((name) => {
    let total = 0;
    window.__lab.editor.state.doc.descendants((node) => {
      if (node.type.name === name) total++;
    });
    return total;
  }, type);

async function caretAtEndOfText(page, text) {
  await page.evaluate((needle) => {
    const { editor } = window.__lab;
    let at = -1;
    editor.state.doc.descendants((node, pos) => {
      if (at < 0 && node.isText && node.text.includes(needle)) {
        at = pos + node.text.indexOf(needle) + needle.length;
      }
    });
    editor.chain().focus().setTextSelection(at).run();
  }, text);
}

async function newParagraph(page) {
  await caretAtEndOfText(page, 'checkout soon');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
}

const flows = {
  async 'slash menu inserts a table'(page) {
    await newParagraph(page);
    await page.keyboard.type('/table');
    await page.waitForSelector('[data-re-slash-command]', { timeout: 3000 });
    await page.keyboard.press('Enter');
    return (await count(page, 'emailTable')) === 1;
  },
  async 'slash menu inserts 3 columns'(page) {
    const before = await count(page, 'emailRow');
    await newParagraph(page);
    await page.keyboard.type('/columns');
    await page.waitForSelector('[data-re-slash-command]', { timeout: 3000 });
    await page.click('[data-re-slash-command] button:has-text("3 columns")');
    return (await count(page, 'emailRow')) === before + 1;
  },
  async 'text bubble menu formats a selection'(page) {
    await caretAtEndOfText(page, 'checkout soon');
    await page.keyboard.press('Shift+Home');
    await page.waitForSelector('[data-re-bubble-menu] [data-item="bold"]', {
      state: 'visible',
      timeout: 3000,
    });
    await page.click('[data-re-bubble-menu] [data-item="bold"]');
    return page.evaluate(() => window.__lab.editor.isActive('bold'));
  },
  async 'bubble menu aligns a paragraph'(page) {
    await caretAtEndOfText(page, 'checkout soon');
    await page.keyboard.press('Shift+Home');
    await page.click('[data-re-bubble-menu] [data-item="align-center"]');
    return page
      .evaluate(
        () => window.__lab.editor.state.selection.$from.parent.attrs.align,
      )
      .then((align) => align === 'center');
  },
  async 'typing {{ suggests variables'(page) {
    await newParagraph(page);
    await page.keyboard.type('Hi {{FIRS');
    await page.waitForSelector('.lab-suggest[aria-label="Variables"]', {
      timeout: 3000,
    });
    await page.keyboard.press('Enter');
    const { html } = await page.evaluate(() => window.__lab.autosave());
    return html.includes('{{{FIRST_NAME|there}}}');
  },
  async 'typing {{{KEY}}} makes a variable'(page) {
    await newParagraph(page);
    await page.keyboard.type('{{{COMPANY}}}');
    return (await count(page, 'variable')) === 1;
  },
  async 'typing :tada suggests emoji'(page) {
    await newParagraph(page);
    await page.keyboard.type('Party :tad');
    await page.waitForSelector('.lab-suggest[aria-label="Emoji"]', {
      timeout: 3000,
    });
    await page.keyboard.press('Enter');
    return page.evaluate(() =>
      window.__lab.editor.state.selection.$from.parent.textContent.includes(
        '🎉',
      ),
    );
  },
  async 'palette click inserts a divider'(page) {
    const before = await count(page, 'emailDivider');
    await caretAtEndOfText(page, 'checkout soon');
    await page.click('.lab-palette button:has-text("Divider")');
    return (await count(page, 'emailDivider')) === before + 1;
  },
  async 'palette drag drops a button'(page) {
    const before = await count(page, 'emailButton');
    const target = await page
      .locator('.email-canvas p', { hasText: 'checkout soon' })
      .first()
      .boundingBox();
    await page.evaluate(
      ({ x, y }) => {
        const data = new DataTransfer();
        data.setData('application/x-email-block', 'button');
        const view = window.__lab.editor.view.dom;
        view.dispatchEvent(
          new DragEvent('drop', {
            dataTransfer: data,
            clientX: x,
            clientY: y,
            bubbles: true,
            cancelable: true,
          }),
        );
      },
      { x: target.x + 10, y: target.y + target.height / 2 },
    );
    return (await count(page, 'emailButton')) === before + 1;
  },
  async 'drag handle menu duplicates a block'(page) {
    const before = await count(page, 'paragraph');
    const box = await page
      .locator('.email-canvas p', { hasText: 'checkout soon' })
      .first()
      .boundingBox();
    await page.mouse.move(box.x + 20, box.y + box.height / 2);
    await page.waitForSelector('.lab-drag-handle button', {
      state: 'visible',
      timeout: 3000,
    });
    await page.click('.lab-drag-handle button');
    await page.click('.lab-block-menu button:has-text("Duplicate")');
    return (await count(page, 'paragraph')) === before + 1;
  },
  async 'Alt+ArrowUp moves a block'(page) {
    await caretAtEndOfText(page, 'checkout soon');
    const before = await page.evaluate(() =>
      window.__lab.editor.state.selection.$from.index(
        window.__lab.editor.state.selection.$from.depth - 1,
      ),
    );
    await page.keyboard.press('Alt+ArrowUp');
    const after = await page.evaluate(() =>
      window.__lab.editor.state.selection.$from.index(
        window.__lab.editor.state.selection.$from.depth - 1,
      ),
    );
    return after === before - 1;
  },
  async 'Mod+D duplicates a block'(page) {
    const before = await count(page, 'paragraph');
    await caretAtEndOfText(page, 'checkout soon');
    await page.keyboard.press(`${mod}+d`);
    return (await count(page, 'paragraph')) === before + 1;
  },
  async 'image bubble menu resizes an image'(page) {
    const pos = await page.evaluate(() => {
      let at = -1;
      window.__lab.editor.state.doc.descendants((node, p) => {
        if (at < 0 && node.type.name === 'emailImage') at = p;
      });
      window.__lab.editor.chain().focus().setNodeSelection(at).run();
      return at;
    });
    await page.waitForSelector('[data-re-bubble-menu] [data-item="width-50"]', {
      state: 'visible',
      timeout: 3000,
    });
    await page.click('[data-re-bubble-menu] [data-item="width-50"]');
    return page
      .evaluate(
        (at) => window.__lab.editor.state.doc.nodeAt(at).attrs.width,
        pos,
      )
      .then((width) => width === 280);
  },
  async 'pasting a YouTube link makes a video block'(page) {
    await newParagraph(page);
    await page.evaluate(() => {
      const data = new DataTransfer();
      data.setData('text/plain', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
      window.__lab.editor.view.dom.dispatchEvent(
        new ClipboardEvent('paste', {
          clipboardData: data,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    return page.evaluate(() => {
      let embed = null;
      window.__lab.editor.state.doc.descendants((node) => {
        if (node.attrs?.embed?.kind === 'youtube') embed = node.attrs;
      });
      return embed?.src === 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg';
    });
  },
  async 'pasting markdown makes headings and lists'(page) {
    await newParagraph(page);
    const headings = await count(page, 'heading');
    await page.evaluate(() => {
      const data = new DataTransfer();
      data.setData('text/plain', '## Release notes\n\n- one\n- two');
      window.__lab.editor.view.dom.dispatchEvent(
        new ClipboardEvent('paste', {
          clipboardData: data,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    return (
      (await count(page, 'heading')) === headings + 1 &&
      (await count(page, 'bulletList')) >= 1
    );
  },
  async 'inspector adds a table row'(page) {
    await newParagraph(page);
    await page.keyboard.type('/table');
    await page.waitForSelector('[data-re-slash-command]');
    await page.keyboard.press('Enter');
    await caretAtEndOfText(page, 'Plan');
    await page.click('.lab-inspector button:has-text("Add row")');
    return (await count(page, 'emailTableRow')) === 4;
  },
  async 'table canvas matches the sent email'(page) {
    await newParagraph(page);
    await page.keyboard.type('/table');
    await page.waitForSelector('[data-re-slash-command]');
    await page.keyboard.press('Enter');
    const canvas = await page.evaluate(() => {
      const cell = document.querySelector('table[data-email="table"] td');
      const style = getComputedStyle(cell);
      return [style.backgroundColor, style.borderTopWidth, style.fontWeight];
    });
    const { html } = await page.evaluate(() => window.__lab.autosave());
    const sent = await page.evaluate((markup) => {
      const frame = document.createElement('iframe');
      document.body.appendChild(frame);
      frame.contentDocument.open();
      frame.contentDocument.write(markup);
      frame.contentDocument.close();
      const cell = Array.from(
        frame.contentDocument.querySelectorAll('td'),
      ).find((td) => td.textContent.trim() === 'Plan');
      const style = frame.contentWindow.getComputedStyle(cell);
      const result = [
        style.backgroundColor,
        style.borderTopWidth,
        style.fontWeight,
      ];
      frame.remove();
      return result;
    }, html);
    return JSON.stringify(canvas) === JSON.stringify(sent);
  },
};

const results = [];
for (const [name, flow] of Object.entries(flows)) {
  const { page, errors } = await open();
  let ok = false;
  let error = null;
  try {
    ok = Boolean(await flow(page));
  } catch (caught) {
    error = String(caught.message ?? caught).split('\n')[0];
  }
  results.push({ name, ok, error, pageErrors: errors });
  console.log(
    `${ok ? 'pass' : 'FAIL'}  ${name}${error ? `  (${error})` : ''}${errors.length ? `  page errors: ${errors.join('; ')}` : ''}`,
  );
  await page.close();
}
writeFileSync(resolve(out, 'ui-flows.json'), JSON.stringify(results, null, 2));
console.log(
  `${results.filter((r) => r.ok).length}/${results.length} flows pass`,
);
await browser.close();
