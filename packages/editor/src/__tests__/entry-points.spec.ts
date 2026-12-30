import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import packageJson from '../../package.json';

const run = promisify(execFile);
const packageRoot = path.resolve(__dirname, '../..');

const entryPoints = Object.keys(packageJson.exports)
  .filter((subpath) => !subpath.endsWith('.css'))
  .map((subpath) => path.posix.join(packageJson.name, subpath));

const loaders = [
  {
    syntax: 'require',
    inputType: 'commonjs',
    load: (entryPoint: string) => `require('${entryPoint}')`,
  },
  {
    syntax: 'import',
    inputType: 'module',
    load: (entryPoint: string) => `await import('${entryPoint}')`,
  },
];

describe.each(loaders)('built package loaded with $syntax', ({
  inputType,
  load,
}) => {
  it.concurrent.each(
    entryPoints,
  )('loads %s first in a fresh process', async (entryPoint) => {
    const { stdout } = await run(
      process.execPath,
      [
        `--input-type=${inputType}`,
        '--eval',
        `const entry = ${load(entryPoint)}; console.log(Object.keys(entry).length);`,
      ],
      { cwd: packageRoot },
    );

    expect(Number(stdout)).toBeGreaterThan(0);
  }, 30_000);
});
