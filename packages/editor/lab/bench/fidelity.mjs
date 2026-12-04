// Canvas vs sent email, same document, same Chromium. Usage:
//   node lab/bench/fidelity.mjs [email|legacy] [url]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = dirname(fileURLToPath(import.meta.url));
const measureSource = readFileSync(resolve(here, 'measure.js'), 'utf8');
const base = process.argv[3] ?? 'http://localhost:5180';
const models = process.argv[2] ? [process.argv[2]] : ['legacy', 'email'];

const browser = await chromium.launch(
  process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH }
    : {},
);

async function measureModel(model) {
  const page = await browser.newPage({
    viewport: { width: 1400, height: 1200 },
  });
  await page.goto(`${base}/?model=${model}&doc=cart&preview=0`);
  await page.waitForFunction(() => window.__lab, null, { timeout: 60000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
  await page.addScriptTag({ content: measureSource });
  const canvas = await page.evaluate(
    (kind) => window.__measure(document.querySelector('.ProseMirror'), kind),
    model === 'legacy' ? 'legacy-canvas' : 'email-canvas',
  );
  const { html } = await page.evaluate(() => window.__lab.autosave());
  const sentPage = await browser.newPage({
    viewport: { width: 1400, height: 1200 },
  });
  await sentPage.route(`${base}/__sent`, (route) =>
    route.fulfill({ body: html, contentType: 'text/html' }),
  );
  await sentPage.goto(`${base}/__sent`);
  await sentPage.evaluate(() => document.fonts.ready);
  await sentPage.waitForTimeout(500);
  await sentPage.addScriptTag({ content: measureSource });
  const sent = await sentPage.evaluate(() =>
    window.__measure(document.body, 'sent'),
  );
  await page.close();
  await sentPage.close();
  return { canvas, sent, html };
}

const eq = (a, b, tolerance = 0.5) => Math.abs(a - b) <= tolerance;

function checks({ canvas, sent, html }) {
  return [
    {
      name: 'Body width 640',
      canvas: canvas.containerWidth,
      sent: sent.containerWidth,
      pass: eq(canvas.containerWidth, 640) && eq(sent.containerWidth, 640),
    },
    {
      name: 'Row gap 36',
      canvas: canvas.rowGap,
      sent: sent.rowGap,
      pass: eq(canvas.rowGap, 36) && eq(sent.rowGap, 36),
    },
    {
      name: 'Column widths 214/300',
      canvas: canvas.columnWidths.join('/'),
      sent: sent.columnWidths.join('/'),
      pass:
        eq(canvas.columnWidths[0], 214) &&
        eq(canvas.columnWidths[1], 300) &&
        eq(sent.columnWidths[0], 214) &&
        eq(sent.columnWidths[1], 300),
    },
    {
      name: 'Columns top-aligned',
      canvas: `${canvas.columnVerticalAlign.join('/')} offsets ${canvas.columnContentTops.join('/')}`,
      sent: `${sent.columnVerticalAlign.join('/')} offsets ${sent.columnContentTops.join('/')}`,
      pass:
        canvas.columnContentTops.every((t) => eq(t, 0)) &&
        sent.columnContentTops.every((t) => eq(t, 0)),
    },
    {
      name: 'Serif font on canvas',
      canvas: `${canvas.serifLoaded ? 'loaded' : 'not loaded'}, h1 ${canvas.h1UsesSerif ? 'uses' : 'does not use'} it`,
      sent: `${sent.serifLoaded ? 'loaded' : 'not loaded'}, h1 ${sent.h1UsesSerif ? 'uses' : 'does not use'} it`,
      pass:
        canvas.serifLoaded &&
        canvas.h1UsesSerif &&
        sent.serifLoaded &&
        sent.h1UsesSerif,
    },
    {
      name: '32px title on one line',
      canvas: `${canvas.h3Lines} line(s), ${canvas.h3Height}px`,
      sent: `${sent.h3Lines} line(s), ${sent.h3Height}px`,
      pass:
        canvas.h3Lines === 1 &&
        sent.h3Lines === 1 &&
        eq(canvas.h3Height, sent.h3Height),
    },
    {
      name: 'Heading weight 400',
      canvas: canvas.headingWeights.join('/'),
      sent: sent.headingWeights.join('/'),
      pass: [...canvas.headingWeights, ...sent.headingWeights].every(
        (w) => w === '400',
      ),
    },
    {
      name: 'No editor-only flex:none in sent HTML',
      canvas: '',
      sent: /flex:\s*none/.test(html) ? 'flex:none present' : 'absent',
      pass: !/flex:\s*none/.test(html),
    },
  ];
}

function boxDiff({ canvas, sent }) {
  const count = Math.min(canvas.boxes.length, sent.boxes.length);
  const diffs = [];
  for (let i = 0; i < count; i++) {
    const a = canvas.boxes[i];
    const b = sent.boxes[i];
    if (
      a.tag !== b.tag ||
      !eq(a.x, b.x, 1) ||
      !eq(a.y, b.y, 1) ||
      !eq(a.w, b.w, 1) ||
      !eq(a.h, b.h, 1)
    ) {
      diffs.push({ index: i, canvas: a, sent: b });
    }
  }
  return {
    canvasBoxes: canvas.boxes.length,
    sentBoxes: sent.boxes.length,
    mismatched:
      diffs.length + Math.abs(canvas.boxes.length - sent.boxes.length),
    firstDiffs: diffs.slice(0, 5),
  };
}

const report = {};
for (const model of models) {
  const result = await measureModel(model);
  const list = checks(result);
  report[model] = {
    mismatches: list.filter((c) => !c.pass).length,
    checks: list,
    boxes: boxDiff(result),
  };
  console.log(
    `\n== ${model}: ${report[model].mismatches} of ${list.length} checks fail`,
  );
  for (const c of list) {
    console.log(
      `${c.pass ? 'PASS' : 'FAIL'}  ${c.name.padEnd(40)} canvas: ${c.canvas}   sent: ${c.sent}`,
    );
  }
  console.log(
    'Element boxes (canvas vs sent):',
    JSON.stringify(report[model].boxes, null, 0).slice(0, 1200),
  );
}
mkdirSync(resolve(here, 'results'), { recursive: true });
writeFileSync(
  resolve(here, 'results/fidelity.json'),
  JSON.stringify(report, null, 2),
);
await browser.close();
