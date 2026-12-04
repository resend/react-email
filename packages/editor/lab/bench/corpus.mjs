import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { gitHubEmojis } from '@tiptap/extension-emoji';
import { chromium } from 'playwright';

const emojiByName = Object.fromEntries(
  gitHubEmojis.flatMap((item) =>
    item.emoji
      ? [item.name, ...item.shortcodes].map((code) => [code, item.emoji])
      : [],
  ),
);

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .join(' ')
    .split('--')
    .filter(Boolean)
    .map((part) => {
      const [key, ...rest] = part.trim().split(/\s+/);
      return [key, rest.join(' ')];
    }),
);
const dir = args.dir ?? process.env.BENCH_CORPUS;
const out = resolve(args.out ?? 'lab/bench/results/corpus');
const base = args.base ?? 'http://localhost:5180';
const only = args.only ? args.only.split(',') : null;
const baseline = args.baseline === 'legacy' ? 'legacy' : 'sent';
mkdirSync(out, { recursive: true });

const names = readdirSync(dir)
  .filter((f) => f.endsWith('.sent.html'))
  .map((f) => f.replace('.sent.html', ''))
  .filter((n) => existsSync(resolve(dir, `${n}.json`)))
  .filter((n) => !only || only.includes(n));

const blocksSource = `
window.__root = (doc, kind) => {
  if (kind === 'canvas') return doc.querySelector('[data-email="container"]');
  if (kind === 'legacy') return doc.querySelector('.lab-canvas .ProseMirror');
  return Array.from(doc.querySelectorAll('table')).find((t) =>
    /max-width/.test(t.getAttribute('style') ?? ''),
  ) ?? doc.body;
};
window.__blocks = (root) => {
  const o = root.getBoundingClientRect();
  const sel = 'h1,h2,h3,h4,p,li,img,hr,blockquote,a[class*="button"]';
  return Array.from(root.querySelectorAll(sel)).map((el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const text = (el.tagName === 'IMG' ? el.getAttribute('src') ?? '' : el.textContent ?? '')
      .replace(/[\\u200b\\ufeff]/g, '')
      .replace(/\\s+/g, ' ')
      .trim()
      .slice(0, 80);
    const n = (v) => parseFloat(v) || 0;
    const top = n(cs.paddingTop) + n(cs.borderTopWidth);
    const left = n(cs.paddingLeft) + n(cs.borderLeftWidth);
    const right = n(cs.paddingRight) + n(cs.borderRightWidth);
    const bottom = n(cs.paddingBottom) + n(cs.borderBottomWidth);
    const visual = el.tagName === 'HR' || el.tagName === 'IMG';
    return {
      tag: el.tagName.toLowerCase(),
      text,
      x: +(r.left - o.left + (visual ? 0 : left)).toFixed(1),
      y: +(r.top - o.top + (visual ? 0 : top)).toFixed(1),
      w: +(r.width - (visual ? 0 : left + right)).toFixed(1),
      h: +(el.tagName === 'HR' ? n(cs.borderTopWidth) : r.height - (visual ? 0 : top + bottom)).toFixed(1),
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      color: cs.color,
      background: cs.backgroundColor,
    };
  });
};
window.__words = (root) =>
  (root.innerText ?? '').replace(/[\\u200b\\ufeff]/g, '').split(/\\s+/).filter(Boolean);
`;

const browser = await chromium.launch(
  process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH }
    : {},
);

async function renderHtml(html, width, shot) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  await page.route(`${base}/__sent`, (route) =>
    route.fulfill({ body: html, contentType: 'text/html' }),
  );
  await page.goto(`${base}/__sent`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.addScriptTag({ content: blocksSource });
  const result = await page.evaluate(() => {
    const root = window.__root(document, 'sent');
    return {
      blocks: window.__blocks(root),
      words: window.__words(document.body),
      height: document.documentElement.scrollHeight,
      overflowX:
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth + 1,
    };
  });
  if (shot) {
    await page.screenshot({
      path: shot,
      fullPage: true,
      type: 'jpeg',
      quality: 70,
    });
  }
  await page.close();
  return result;
}

async function openPath2(name, shot, model = 'email') {
  const page = await browser.newPage({
    viewport: { width: 1100, height: 6000 },
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}/?model=${model}&fixture=${name}&preview=0`);
  await page.waitForFunction(() => window.__lab, null, { timeout: 60000 });
  if (model === 'legacy') {
    const source = JSON.parse(
      readFileSync(resolve(dir, `${name}.json`), 'utf8'),
    );
    await page.evaluate(
      ({ source, emoji }) => {
        const { editor } = window.__lab;
        const nodes = editor.schema.nodes;
        const marks = editor.schema.marks;
        const text = (value) => (value ? [{ type: 'text', text: value }] : []);
        const clean = (node) => {
          if (node.type === 'text') {
            return node.text
              ? [{ ...node, marks: node.marks?.filter((m) => marks[m.type]) }]
              : [];
          }
          if (node.type === 'emoji') {
            return text(emoji[node.attrs?.name] ?? `:${node.attrs?.name}:`);
          }
          if (node.type === 'variable' || node.type === 'mention') {
            return text(node.attrs?.id ?? '');
          }
          if (node.type === 'plot' && nodes.image) {
            return [
              {
                type: 'image',
                attrs: { src: node.attrs?.internal_imageSource },
              },
            ];
          }
          const content = (node.content ?? []).flatMap(clean);
          if (!nodes[node.type]) return content;
          return [{ ...node, content }];
        };
        const doc = clean(source)[0];
        try {
          editor.commands.setContent(doc, { emitUpdate: false });
        } catch (error) {
          window.__legacyLoadError = String(error);
        }
      },
      { source, emoji: emojiByName },
    );
  }
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  await page
    .waitForFunction(
      () => Array.from(document.images).every((i) => i.complete),
      null,
      {
        timeout: 15000,
      },
    )
    .catch(() => {});
  await page.addScriptTag({ content: blocksSource });
  const canvas = await page.evaluate((model) => {
    const root = window.__root(
      document,
      model === 'legacy' ? 'legacy' : 'canvas',
    );
    return { blocks: window.__blocks(root) };
  }, model);
  if (shot) {
    const el = await page.$(
      model === 'legacy'
        ? '.lab-canvas .ProseMirror'
        : '[data-email="container"]',
    );
    await (el ?? page).screenshot({ path: shot, type: 'jpeg', quality: 70 });
  }
  const { html } = await page.evaluate(() => window.__lab.autosave());
  const json = await page.evaluate(() => window.__lab.editor.getJSON());
  await page.close();
  return { canvas, html, json, errors };
}

const key = (b) => `${b.tag}|${b.text}`;

function align(a, b) {
  const pairs = [];
  let j = 0;
  const unmatchedA = [];
  for (const block of a) {
    let found = -1;
    for (let k = j; k < Math.min(b.length, j + 40); k++) {
      if (key(b[k]) === key(block)) {
        found = k;
        break;
      }
    }
    if (found === -1) {
      unmatchedA.push(block);
      continue;
    }
    pairs.push([block, b[found]]);
    j = found + 1;
  }
  return { pairs, unmatchedA };
}

function wordLoss(reference, candidate) {
  const counts = new Map();
  for (const w of candidate) counts.set(w, (counts.get(w) ?? 0) + 1);
  const missing = [];
  for (const w of reference) {
    const c = counts.get(w) ?? 0;
    if (c > 0) counts.set(w, c - 1);
    else missing.push(w);
  }
  const extra = [...counts.entries()].flatMap(([w, c]) => Array(c).fill(w));
  return { missing, extra };
}

function styleDiffs(pairs) {
  const fields = ['fontSize', 'fontWeight', 'color', 'background'];
  const diffs = [];
  for (const [a, b] of pairs) {
    const changed = fields.filter((f) => a[f] !== b[f]);
    const dx = Math.abs(a.x - b.x);
    const dw = Math.abs(a.w - b.w);
    const dh = Math.abs(a.h - b.h);
    if (changed.length || dx > 2 || dw > 2 || dh > 2) {
      diffs.push({
        tag: a.tag,
        text: a.text.slice(0, 40),
        changed: Object.fromEntries(
          changed.map((f) => [f, `${a[f]} -> ${b[f]}`]),
        ),
        dx,
        dw,
        dh,
      });
    }
  }
  return diffs;
}

function gaps(blocks) {
  const result = [];
  for (let i = 1; i < blocks.length; i++) {
    result.push(
      +(blocks[i].y - (blocks[i - 1].y + blocks[i - 1].h)).toFixed(1),
    );
  }
  return result;
}

function countTypes(node, acc = {}) {
  acc[node.type] = (acc[node.type] ?? 0) + 1;
  for (const child of node.content ?? []) countTypes(child, acc);
  return acc;
}

const report = [];
for (const name of names) {
  const legacy =
    baseline === 'legacy'
      ? await openPath2(
          name,
          resolve(out, `${name}-legacy-canvas.jpg`),
          'legacy',
        )
      : null;
  const currentHtml = legacy
    ? legacy.html
    : readFileSync(resolve(dir, `${name}.sent.html`), 'utf8');
  const source = JSON.parse(readFileSync(resolve(dir, `${name}.json`), 'utf8'));
  const currentAt14 = currentHtml.replace(
    '</head>',
    '<style>body{font-size:14px !important}</style></head>',
  );
  const currentRaw = await renderHtml(
    currentHtml,
    680,
    resolve(out, `${name}-current.jpg`),
  );
  const current = await renderHtml(
    currentAt14,
    680,
    resolve(out, `${name}-current14.jpg`),
  );
  const currentMobile = await renderHtml(currentHtml, 375);
  const path2 = await openPath2(name, resolve(out, `${name}-canvas.jpg`));
  const sent = await renderHtml(
    path2.html,
    680,
    resolve(out, `${name}-path2.jpg`),
  );
  const sentMobile = await renderHtml(path2.html, 375);
  writeFileSync(resolve(out, `${name}.path2.html`), path2.html);
  if (legacy) writeFileSync(resolve(out, `${name}.legacy.html`), legacy.html);

  const words = wordLoss(current.words, sent.words);
  const vsCurrent = align(current.blocks, sent.blocks);
  const wysiwyg = align(path2.canvas.blocks, sent.blocks);
  const legacyWysiwyg = legacy
    ? align(legacy.canvas.blocks, current.blocks)
    : null;
  const legacyMoves = legacyWysiwyg
    ? legacyWysiwyg.pairs.filter(([a, b]) => Math.abs(a.h - b.h) > 1)
    : [];
  const canvasMoves = wysiwyg.pairs.filter(
    ([a, b]) =>
      Math.abs(a.y - b.y) > 1 ||
      Math.abs(a.h - b.h) > 1 ||
      Math.abs(a.x - b.x) > 1 ||
      Math.abs(a.w - b.w) > 1,
  );
  const currentGaps = gaps(vsCurrent.pairs.map(([a]) => a));
  const path2Gaps = gaps(vsCurrent.pairs.map(([, b]) => b));
  const gapDiffs = currentGaps
    .map((g, i) => ({
      i,
      current: g,
      path2: path2Gaps[i],
      between: [vsCurrent.pairs[i][0], vsCurrent.pairs[i + 1][0]].map(
        (b) => `${b.tag}: ${b.text.slice(0, 30)}`,
      ),
    }))
    .filter((g) => Math.abs(g.current - g.path2) > 2);

  const entry = {
    name,
    sourceNodes: countTypes(source),
    convertedNodes: countTypes(path2.json),
    pageErrors: path2.errors,
    words: {
      current: current.words.length,
      path2: sent.words.length,
      missing: words.missing.length,
      missingSample: words.missing.slice(0, 15),
      extra: words.extra.length,
      extraSample: words.extra.slice(0, 15),
    },
    blocks: {
      current: current.blocks.length,
      path2: sent.blocks.length,
      matched: vsCurrent.pairs.length,
      unmatchedSample: vsCurrent.unmatchedA
        .slice(0, 8)
        .map((b) => `${b.tag}: ${b.text.slice(0, 40)}`),
    },
    styleDiffs: styleDiffs(vsCurrent.pairs),
    spacing: {
      comparedGaps: currentGaps.length,
      differing: gapDiffs.length,
      sample: gapDiffs.slice(0, 8),
    },
    height: {
      currentAsSent: currentRaw.height,
      current: current.height,
      path2: sent.height,
      ratio: +(sent.height / current.height).toFixed(3),
    },
    mobile: {
      currentOverflow: currentMobile.overflowX,
      path2Overflow: sentMobile.overflowX,
    },
    wysiwyg: {
      canvasBlocks: path2.canvas.blocks.length,
      sentBlocks: sent.blocks.length,
      matched: wysiwyg.pairs.length,
      moved: canvasMoves.length,
      movedSample: canvasMoves.slice(0, 5).map(([a, b]) => ({
        tag: a.tag,
        text: a.text.slice(0, 30),
        canvas: [a.x, a.y, a.w, a.h],
        sent: [b.x, b.y, b.w, b.h],
      })),
    },
    legacyWysiwyg: legacyWysiwyg && {
      matched: legacyWysiwyg.pairs.length,
      resized: legacyMoves.length,
      sample: legacyMoves.slice(0, 5).map(([a, b]) => ({
        tag: a.tag,
        text: a.text.slice(0, 30),
        canvas: [a.w, a.h],
        sent: [b.w, b.h],
      })),
    },
    htmlBytes: { current: currentHtml.length, path2: path2.html.length },
  };
  report.push(entry);
  console.log(
    `${name.padEnd(24)} words missing ${String(entry.words.missing).padStart(4)}/${entry.words.current}  blocks ${entry.blocks.matched}/${entry.blocks.current}  style diffs ${entry.styleDiffs.length}  gaps differ ${entry.spacing.differing}/${entry.spacing.comparedGaps}  height x${entry.height.ratio}  canvas moved ${entry.wysiwyg.moved}/${entry.wysiwyg.matched}  errors ${entry.pageErrors.length}${legacyWysiwyg ? `  legacy canvas resized ${legacyMoves.length}/${legacyWysiwyg.pairs.length}` : ''}`,
  );
}
writeFileSync(
  resolve(out, baseline === 'legacy' ? 'corpus-vs-legacy.json' : 'corpus.json'),
  JSON.stringify(report, null, 2),
);
await browser.close();
