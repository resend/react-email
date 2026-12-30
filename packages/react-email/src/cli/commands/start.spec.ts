import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { start } from './start.js';

vi.mock('node:child_process', () => {
  const spawn = vi.fn();
  return { spawn, default: { spawn } };
});
vi.mock('../utils/get-ui-location.js', () => ({
  getUiLocation: () => Promise.resolve('/ui'),
}));

describe('start()', () => {
  let project: string;

  beforeEach(() => {
    project = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), 'react-email-start-')),
    );
    vi.spyOn(process, 'cwd').mockReturnValue(project);
    vi.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`exited with ${code}`);
    });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(spawn).mockReset();
    vi.mocked(spawn).mockReturnValue(new EventEmitter() as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(project, { recursive: true, force: true });
  });

  it('runs the version of Next that built the preview app', async () => {
    const nextBin = path.join(
      project,
      '.react-email/node_modules/next/dist/bin/next',
    );
    fs.mkdirSync(path.dirname(nextBin), { recursive: true });
    fs.writeFileSync(nextBin, '');

    await start();

    expect(spawn).toHaveBeenCalledWith(
      process.execPath,
      [nextBin, 'start', path.join(project, '.react-email')],
      expect.objectContaining({ stdio: 'inherit' }),
    );
  });
});
