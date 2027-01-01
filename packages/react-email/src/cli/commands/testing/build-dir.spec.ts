import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { getUiLocation } from '../../utils/get-ui-location.js';
import { build } from '../build.js';

vi.mock('nypm', () => ({ installDependencies: vi.fn(), runScript: vi.fn() }));
vi.mock('../../utils/get-ui-location.js', () => ({ getUiLocation: vi.fn() }));

const originalDirectory = process.cwd();
let projectLocation: string;

beforeEach(() => {
  projectLocation = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), 'build-command-')),
  );
  process.chdir(projectLocation);
});

afterEach(() => {
  vi.restoreAllMocks();
  process.chdir(originalDirectory);
  fs.rmSync(projectLocation, { recursive: true, force: true });
});

test.each([
  ['a nested folder', `.${path.sep}${path.join('src', 'emails')}`],
  ['a quote', "it's emails"],
])('finds the emails when --dir has %s', async (_, dir) => {
  const uiLocation = path.join(projectLocation, 'ui');
  const previewDirectory = path.join(uiLocation, 'src/app/preview/[...slug]');
  const emailsDirectory = path.join(projectLocation, dir);
  fs.mkdirSync(previewDirectory, { recursive: true });
  fs.mkdirSync(emailsDirectory, { recursive: true });
  fs.writeFileSync(path.join(uiLocation, 'src/app/layout.tsx'), '');
  fs.writeFileSync(path.join(previewDirectory, 'page.tsx'), '');
  fs.writeFileSync(
    path.join(uiLocation, 'package.json'),
    JSON.stringify({ scripts: {}, devDependencies: {} }),
  );

  vi.mocked(getUiLocation).mockResolvedValue(uiLocation);
  vi.spyOn(process, 'exit').mockImplementation((code) => {
    throw new Error(`exited with ${code}`);
  });

  await build({ dir });

  const config = pathToFileURL(path.resolve('.react-email/next.config.mjs'));
  const env = JSON.parse(
    execFileSync(process.execPath, [
      '--input-type=module',
      '--eval',
      `import config from '${config.href}'; console.log(JSON.stringify(config.env));`,
    ]).toString(),
  );
  expect(
    path.normalize(env.REACT_EMAIL_INTERNAL_EMAILS_DIR_ABSOLUTE_PATH),
  ).toBe(emailsDirectory);
});
