import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Plugin } from 'esbuild';
import { getHtmlUtilities } from './shared-modules';

describe('getHtmlUtilities()', () => {
  let directory: string;
  let renderModulePath: string;
  let builds: number;

  const countBuilds: Plugin = {
    name: 'count-builds',
    setup(b) {
      b.onStart(() => {
        builds += 1;
      });
    },
  };

  const writeRenderModule = (plainText: string) =>
    fs.writeFileSync(
      renderModulePath,
      `export const pretty = async (html) => html;
      export const toPlainText = () => '${plainText}';`,
      'utf8',
    );

  beforeEach(() => {
    builds = 0;
    directory = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), 'react-email-html-utilities-')),
    );
    renderModulePath = path.join(directory, 'render.mjs');
  });

  afterEach(() => {
    fs.rmSync(directory, { recursive: true, force: true });
  });

  const readPlainText = async () =>
    (await getHtmlUtilities(renderModulePath, [countBuilds]))?.toPlainText('');

  it('builds once for renders that start together', async () => {
    writeRenderModule('first');
    expect(await Promise.all([readPlainText(), readPlainText()])).toEqual([
      'first',
      'first',
    ]);
    expect(builds).toBe(1);

    writeRenderModule('changed');
    expect(await Promise.all([readPlainText(), readPlainText()])).toEqual([
      'changed',
      'changed',
    ]);
    expect(builds).toBe(2);
  });

  it('tries again after a build that failed', async () => {
    expect(await readPlainText()).toBeUndefined();

    writeRenderModule('recovered');

    expect(await readPlainText()).toBe('recovered');
  });
});
