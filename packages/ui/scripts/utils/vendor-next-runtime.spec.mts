// @vitest-environment node

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { vendorNextRuntime } from './vendor-next-runtime.mjs';

const uiRoot = path.resolve(import.meta.dirname, '../..');

let directory: string;

beforeEach(() => {
  directory = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), 'react-email-ui-')),
  );
});

afterEach(() => {
  fs.rmSync(directory, { recursive: true, force: true });
});

describe('vendorNextRuntime()', () => {
  const write = (file: string, contents = '') => {
    const filePath = path.join(directory, file);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, contents);
    return filePath;
  };

  const vendor = (tracedFiles: string[]) => {
    write(
      '.next/next-server.js.nft.json',
      JSON.stringify({
        files: tracedFiles.map((file) => path.join('..', file)),
      }),
    );
    write('node_modules/next/dist/server/config-utils.js');
    vendorNextRuntime(
      path.join(directory, '.next'),
      path.join(directory, 'node_modules/next'),
    );
    return fs
      .readdirSync(path.join(directory, '.next/node_modules'), {
        recursive: true,
        withFileTypes: true,
      })
      .filter((entry) => entry.isFile())
      .map((entry) =>
        path
          .relative(
            path.join(directory, '.next/node_modules'),
            path.join(entry.parentPath, entry.name),
          )
          .replaceAll(path.sep, '/'),
      )
      .sort();
  };

  it('copies traced files along with the licenses that apply to them', () => {
    write('node_modules/next/license.md');
    write('node_modules/next/dist/compiled/ws/index.js');
    write('node_modules/next/dist/compiled/ws/LICENSE');
    write('node_modules/next/dist/compiled/unused/LICENSE');

    expect(vendor(['node_modules/next/dist/compiled/ws/index.js'])).toEqual([
      'next/dist/compiled/ws/LICENSE',
      'next/dist/compiled/ws/index.js',
      'next/license.md',
    ]);
  });

  it('leaves out packages with native binaries', () => {
    write('node_modules/next/index.js');
    write('node_modules/sharp/index.js');
    write('node_modules/@img/sharp-linux-x64/sharp.node');

    expect(
      vendor([
        'node_modules/next/index.js',
        'node_modules/sharp/index.js',
        'node_modules/@img/sharp-linux-x64/sharp.node',
      ]),
    ).toEqual(['next/index.js']);
  });

  it('only takes the version of a package that Next uses', () => {
    write('node_modules/@next/env/package.json', '{"version":"16.0.0"}');
    write('other/node_modules/@next/env/package.json', '{"version":"15.0.0"}');

    vendor([
      'node_modules/@next/env/package.json',
      'other/node_modules/@next/env/package.json',
    ]);

    expect(
      fs.readFileSync(
        path.join(directory, '.next/node_modules/@next/env/package.json'),
        'utf8',
      ),
    ).toBe('{"version":"16.0.0"}');
  });

  it('fails when Next starts needing another package', () => {
    write('node_modules/something-new/index.js');

    expect(() => vendor(['node_modules/something-new/index.js'])).toThrow(
      'Next now needs "something-new" to run the preview server',
    );
  });
});

describe('built preview server', () => {
  const buildDirectory = path.join(uiRoot, '.next');

  const listFiles = () =>
    fs.readdirSync(buildDirectory, { recursive: true, withFileTypes: true });

  it('has nothing that only works on the platform it was built on', () => {
    const platformSpecific = listFiles()
      .filter(
        (entry) =>
          entry.isSymbolicLink() ||
          /\.(node|exe|dll|dylib)$|\.so(\.|$)/.test(entry.name),
      )
      .map((entry) => path.join(entry.parentPath, entry.name));

    expect(platformSpecific).toEqual([]);
  });

  it.each([
    'development',
    'production',
  ])('renders a template outside of the monorepo with NODE_ENV=%s', async (nodeEnv) => {
    for (const published of [
      '.next',
      'jsx-runtime',
      'next.config.mjs',
      'package.json',
    ]) {
      fs.cpSync(path.join(uiRoot, published), path.join(directory, published), {
        recursive: true,
      });
    }
    fs.mkdirSync(path.join(directory, 'node_modules'));
    const { dependencies } = JSON.parse(
      fs.readFileSync(path.join(uiRoot, 'package.json'), 'utf8'),
    ) as { dependencies: Record<string, string> };
    for (const dependency of Object.keys(dependencies)) {
      fs.symlinkSync(
        fs.realpathSync(path.join(uiRoot, 'node_modules', dependency)),
        path.join(directory, 'node_modules', dependency),
        'junction',
      );
    }

    const serverPath = path.join(directory, 'server.cjs');
    fs.writeFileSync(
      serverPath,
      `
const fs = require('node:fs');
const http = require('node:http');
const { createRequire } = require('node:module');
const next = createRequire(__dirname + '/.next/package.json')('next');
const app = next({
  dev: false,
  conf: { images: { unoptimized: true } },
  hostname: 'localhost',
  port: 0,
  dir: __dirname,
});
const render = async () => {
  await app.prepare();
  const handle = app.getRequestHandler();
  const server = http.createServer((req, res) => handle(req, res));
  await new Promise((resolve) => server.listen(0, resolve));
  const response = await fetch(
    'http://localhost:' + server.address().port + '/preview/vercel-invite-user',
    { signal: AbortSignal.timeout(30_000) },
  );
  fs.writeFileSync(
    __dirname + '/response.json',
    JSON.stringify({ status: response.status, body: await response.text() }),
  );
};
render().then(
  () => process.exit(),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
`,
    );

    const child = spawn(
      process.execPath,
      ['--experimental-vm-modules', serverPath],
      {
        cwd: directory,
        timeout: 45_000,
        env: {
          PATH: process.env.PATH,
          NODE_ENV: nodeEnv as 'development' | 'production',
          REACT_EMAIL_INTERNAL_EMAILS_DIR_RELATIVE_PATH: 'src/utils/testing',
          REACT_EMAIL_INTERNAL_EMAILS_DIR_ABSOLUTE_PATH: path.join(
            uiRoot,
            'src/utils/testing',
          ),
          REACT_EMAIL_INTERNAL_USER_PROJECT_LOCATION: uiRoot,
          REACT_EMAIL_INTERNAL_PREVIEW_SERVER_LOCATION: directory,
        },
      },
    );
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    const exitCode = await new Promise((resolve) => child.on('close', resolve));

    expect(exitCode, output).toBe(0);
    const { status, body } = JSON.parse(
      fs.readFileSync(path.join(directory, 'response.json'), 'utf8'),
    ) as { status: number; body: string };
    expect(status, output).toBe(200);
    expect(body).toContain('has invited you to the');
    expect(output).not.toContain('Cannot find module');
    expect(output).not.toContain('⚠');
  }, 60_000);
});
