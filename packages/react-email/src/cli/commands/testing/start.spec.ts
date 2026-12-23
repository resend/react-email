import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getUiLocation } from '../../utils/get-ui-location.js';
import { start } from '../start.js';

vi.mock('../../utils/get-ui-location.js', () => ({ getUiLocation: vi.fn() }));

const directory = fs.realpathSync(
  fs.mkdtempSync(path.join(os.tmpdir(), 'start command-')),
);

afterAll(() => {
  vi.restoreAllMocks();
  fs.rmSync(directory, { recursive: true, force: true });
});

test('starts the Next.js installed next to the preview server', async () => {
  const uiLocation = path.join(directory, 'ui');
  const nextDirectory = path.join(uiLocation, 'node_modules/next');
  const builtPreviewPath = path.join(directory, '.react-email');
  const outputPath = path.join(directory, 'output.json');
  fs.mkdirSync(path.join(nextDirectory, 'dist/bin'), { recursive: true });
  fs.mkdirSync(builtPreviewPath);
  fs.writeFileSync(path.join(nextDirectory, 'package.json'), '{}');
  fs.writeFileSync(
    path.join(nextDirectory, 'dist/bin/next'),
    `require('node:fs').writeFileSync(${JSON.stringify(outputPath)}, JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd() }));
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
  });
});
