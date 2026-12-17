import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

test('copies the template into the new project', () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'create-email-'));
  const fetchStub = `data:text/javascript,globalThis.fetch = async () => new Response('{"version":"9.9.9"}');`;

  try {
    const result = spawnSync(
      process.execPath,
      [
        '--import',
        fetchStub,
        path.resolve(import.meta.dirname, './index.js'),
        'starter',
      ],
      { cwd, env: { ...process.env, CI: '1' } },
    );
    expect(result.status).toBe(0);
    expect(existsSync(path.join(cwd, 'starter/emails/static'))).toBe(true);
    expect(
      readFileSync(path.join(cwd, 'starter/package.json'), 'utf8'),
    ).toContain('"react-email": "9.9.9"');
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
