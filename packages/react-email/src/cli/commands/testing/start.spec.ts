import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getUiLocation } from '../../utils/get-ui-location.js';
import { start } from '../start.js';

vi.mock('../../utils/get-ui-location.js', () => ({ getUiLocation: vi.fn() }));

let directory: string;

beforeEach(() => {
  directory = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), 'start command-')),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(directory, { recursive: true, force: true });
});

test('starts the Next.js that built the preview server', async () => {
  const uiLocation = path.join(directory, 'ui');
  const builtPreviewPath = path.join(directory, '.react-email');
  const nextDirectory = path.join(builtPreviewPath, 'node_modules/next');
  const outputPath = path.join(directory, 'output.json');
  fs.mkdirSync(path.join(nextDirectory, 'dist/bin'), { recursive: true });
  fs.mkdirSync(uiLocation);
  fs.writeFileSync(path.join(nextDirectory, 'package.json'), '{}');
  fs.writeFileSync(
    path.join(nextDirectory, 'dist/bin/next'),
    `require('node:fs').writeFileSync(${JSON.stringify(outputPath)}, JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd(), canRenderTemplates: typeof require('node:vm').SourceTextModule === 'function' }));
process.exit(3);`,
  );

  vi.mocked(getUiLocation).mockResolvedValue(uiLocation);
  vi.spyOn(process, 'cwd').mockReturnValue(directory);
  const exitCode = new Promise((resolve) => {
    vi.spyOn(process, 'exit').mockImplementation(((code: number) => {
      resolve(code);
    }) as typeof process.exit);
  });

  await start();

  expect(await exitCode).toBe(3);
  expect(JSON.parse(fs.readFileSync(outputPath, 'utf8'))).toEqual({
    args: ['start', builtPreviewPath],
    cwd: uiLocation,
    canRenderTemplates: true,
  });
});

test('asks for a new build when Next.js is not installed in .react-email', async () => {
  fs.mkdirSync(path.join(directory, '.react-email'));
  vi.mocked(getUiLocation).mockResolvedValue(path.join(directory, 'ui'));
  vi.spyOn(process, 'cwd').mockReturnValue(directory);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const exit = vi.spyOn(process, 'exit').mockImplementation(((code: number) => {
    throw new Error(`exited with ${code}`);
  }) as typeof process.exit);

  await expect(start()).rejects.toThrow('exited with 1');

  expect(exit).toHaveBeenCalledWith(1);
  expect(error).toHaveBeenCalledWith(
    'Could not find the dependencies of .react-email, please run email build again',
  );
});
