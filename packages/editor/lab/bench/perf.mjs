// Performance, current editor (legacy) vs email-native model, same Chromium.
//   node lab/bench/perf.mjs [--runs 3] [--docs cart,large,deep] [--fixtures dir]
// With --fixtures, each <name>.json in dir is loaded instead of the built-in
// generators (shared fixtures from the engine comparison).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 ? process.argv[index + 1] : fallback;
};
const base = arg('url', 'http://localhost:5180');
const runs = Number(arg('runs', '3'));
const keys = Number(arg('keys', '200'));
const fixtureDir = arg('fixtures', null);
const docs = fixtureDir
  ? readdirSync(fixtureDir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => basename(f, '.json'))
  : arg('docs', 'cart,large,deep').split(',');

const browser = await chromium.launch(
  process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH }
    : {},
);

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};
const percentile = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[
    Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))
  ];
};

async function runOnce(model, doc) {
  const context = await browser.newContext({
    viewport: { width: 1400, height: 1000 },
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (fixtureDir) {
    const json = readFileSync(resolve(fixtureDir, `${doc}.json`), 'utf8');
    await page.addInitScript((text) => {
      window.__labLoad = JSON.parse(
        text.replaceAll(
          'http://localhost:3000/editor-lab/',
          `${location.origin}/editor-lab/`,
        ),
      );
    }, json);
  }
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  await page.goto(
    `${base}/?model=${model}&doc=${fixtureDir ? 'blank' : doc}&preview=0`,
  );
  await page.waitForFunction(() => window.__lab, null, { timeout: 180000 });
  const open = await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() =>
          setTimeout(() => done(performance.now() - window.__t0), 0),
        ),
      ),
  );
  const convertMs = await page.evaluate(() => window.__lab.convertMs);
  const stats = await page.evaluate(() => {
    const { editor } = window.__lab;
    return {
      jsonBytes: JSON.stringify(editor.getJSON()).length,
      nodes: editor.state.doc.nodeSize,
      domNodes: editor.view.dom.getElementsByTagName('*').length,
    };
  });

  await cdp.send('HeapProfiler.collectGarbage');
  const metrics = await cdp.send('Performance.getMetrics');
  const heapMB =
    metrics.metrics.find((m) => m.name === 'JSHeapUsedSize').value /
    1024 /
    1024;

  // Put the caret at the end of the last text block and type.
  await page.evaluate(() => {
    const { editor } = window.__lab;
    let last = null;
    editor.state.doc.descendants((node, pos) => {
      if (node.isTextblock) last = pos + node.nodeSize - 1;
    });
    editor.commands.focus();
    editor.commands.setTextSelection(last);
    window.__latencies = [];
    editor.view.dom.addEventListener('keydown', (event) => {
      const start = event.timeStamp;
      requestAnimationFrame(() =>
        setTimeout(() => window.__latencies.push(performance.now() - start), 0),
      );
    });
  });
  await page.waitForTimeout(200);
  const text = 'The quick brown fox jumps over the lazy dog. ';
  for (let i = 0; i < keys; i++) {
    await page.keyboard.press(
      text[i % text.length] === ' ' ? 'Space' : text[i % text.length],
    );
  }
  await page.waitForTimeout(300);
  const latencies = await page.evaluate(() => window.__latencies);
  const typed = await page.evaluate(() =>
    window.__lab.editor.state.doc.textContent.slice(-120),
  );

  const autosaves = [];
  for (let i = 0; i < 3; i++) {
    autosaves.push(
      await page.evaluate(async () => {
        const start = performance.now();
        const { html } = await window.__lab.autosave();
        return { ms: performance.now() - start, bytes: html.length };
      }),
    );
  }
  await context.close();
  return {
    open,
    convertMs,
    heapMB,
    typingP50: percentile(latencies, 50),
    typingP95: percentile(latencies, 95),
    keysMeasured: latencies.length,
    typed: typed.includes('The quick brown fox'),
    tail: typed,
    autosave: median(autosaves.map((a) => a.ms)),
    htmlBytes: autosaves[0].bytes,
    ...stats,
    errors: errors.slice(0, 3),
  };
}

const results = {};
for (const doc of docs) {
  for (const model of ['legacy', 'email']) {
    const samples = [];
    for (let run = 0; run < runs; run++) {
      try {
        samples.push(await runOnce(model, doc));
      } catch (error) {
        samples.push({ failed: String(error.message).split('\n')[0] });
      }
    }
    const ok = samples.filter((s) => !s.failed);
    const pick = (key) =>
      ok.length ? +median(ok.map((s) => s[key])).toFixed(1) : null;
    results[`${doc}/${model}`] = {
      doc,
      model,
      runs: ok.length,
      openMs: pick('open'),
      convertMs: pick('convertMs'),
      typingP50Ms: pick('typingP50'),
      typingP95Ms: pick('typingP95'),
      autosaveMs: pick('autosave'),
      heapMB: pick('heapMB'),
      jsonKB: ok.length ? +(ok[0].jsonBytes / 1024).toFixed(0) : null,
      domNodes: ok[0]?.domNodes ?? null,
      htmlKB: ok.length ? +(ok[0].htmlBytes / 1024).toFixed(0) : null,
      typedOk: ok.every((s) => s.typed),
      tail: ok[0]?.tail,
      failures: samples.filter((s) => s.failed).map((s) => s.failed),
      errors: ok.flatMap((s) => s.errors).slice(0, 3),
    };
    console.log(JSON.stringify(results[`${doc}/${model}`]));
  }
}
mkdirSync(resolve(here, 'results'), { recursive: true });
writeFileSync(
  resolve(here, `results/perf${fixtureDir ? '-shared' : ''}.json`),
  JSON.stringify(results, null, 2),
);
await browser.close();
