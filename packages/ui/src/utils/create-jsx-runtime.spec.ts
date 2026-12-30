import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

describe('createJsxRuntime()', () => {
  let cwd: string;

  beforeEach(() => {
    vi.resetModules();
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'jsx-runtime-'));
    fs.writeFileSync(
      path.join(cwd, 'jsx-dev-runtime.js'),
      'exports.jsxDEV = () => {};',
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  const manifestPath = () =>
    path.join(cwd, 'node_modules/.react-email-jsx-runtime/package.json');

  it('never exposes a half-written package.json to other processes', async () => {
    const { writeFile } = fs.promises;
    vi.spyOn(fs.promises, 'writeFile').mockImplementation(
      async (file, ...rest) => {
        fs.writeFileSync(file as string, '');
        if (fs.existsSync(manifestPath())) {
          JSON.parse(fs.readFileSync(manifestPath(), 'utf8'));
        }
        return writeFile(file, ...rest);
      },
    );

    const { createJsxRuntime } = await import('./create-jsx-runtime');
    await createJsxRuntime(cwd, cwd);

    expect(JSON.parse(fs.readFileSync(manifestPath(), 'utf8'))).toEqual({
      type: 'commonjs',
    });
  });

  it('writes package.json when another process has only created the directory', async () => {
    fs.mkdirSync(path.dirname(manifestPath()), { recursive: true });

    const { createJsxRuntime } = await import('./create-jsx-runtime');
    const runtimePath = await createJsxRuntime(cwd, cwd);

    expect(fs.existsSync(manifestPath())).toBe(true);
    expect(fs.readdirSync(runtimePath).sort()).toEqual([
      'jsx-dev-runtime.js',
      'package.json',
    ]);
  });
});
