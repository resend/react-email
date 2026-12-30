import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const originalJsxRuntimePath = path.resolve(
  import.meta.dirname,
  '../../jsx-runtime',
);
const expectedPackageJson = { type: 'commonjs' };

describe('createJsxRuntime()', () => {
  let cwd: string;
  let packageJsonPath: string;

  const createInNewWorker = async () => {
    vi.resetModules();
    const { createJsxRuntime } = await import('./create-jsx-runtime');
    return createJsxRuntime(cwd, originalJsxRuntimePath);
  };

  const readPackageJson = () =>
    JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));

  beforeEach(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'react-email-jsx-runtime-'));
    fs.mkdirSync(path.join(cwd, 'node_modules'));
    fs.symlinkSync(
      path.resolve(import.meta.dirname, '../../node_modules/react'),
      path.join(cwd, 'node_modules/react'),
      'junction',
    );
    packageJsonPath = path.join(
      cwd,
      'node_modules/.react-email-jsx-runtime/package.json',
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  it('gives a worker a complete package.json while another one is still writing it', async () => {
    const writeFile = fs.promises.writeFile;
    let finishFirstWrite = () => {};
    const firstWriteCanFinish = new Promise<void>((resolve) => {
      finishFirstWrite = resolve;
    });
    const firstWriteStarted = new Promise<void>((resolve) => {
      vi.spyOn(fs.promises, 'writeFile').mockImplementationOnce(
        async (file, data, options) => {
          await writeFile(file, '');
          resolve();
          await firstWriteCanFinish;
          await writeFile(file, data, options);
        },
      );
    });

    const firstWorker = createInNewWorker();
    await firstWriteStarted;
    try {
      await createInNewWorker();
      expect(readPackageJson()).toEqual(expectedPackageJson);
    } finally {
      finishFirstWrite();
      await firstWorker;
    }

    expect(readPackageJson()).toEqual(expectedPackageJson);
    expect(fs.readdirSync(path.dirname(packageJsonPath)).sort()).toEqual([
      'jsx-dev-runtime.js',
      'package.json',
    ]);
  });

  it('writes package.json when only its directory exists', async () => {
    fs.mkdirSync(path.dirname(packageJsonPath));

    await createInNewWorker();

    expect(readPackageJson()).toEqual(expectedPackageJson);
  });

  it('replaces an empty package.json left behind by an interrupted build', async () => {
    fs.mkdirSync(path.dirname(packageJsonPath));
    fs.writeFileSync(packageJsonPath, '');

    await createInNewWorker();

    expect(readPackageJson()).toEqual(expectedPackageJson);
  });

  it('uses the package.json of another worker when Windows refuses to replace it', async () => {
    vi.spyOn(fs.promises, 'rename').mockImplementationOnce(async () => {
      fs.writeFileSync(packageJsonPath, '{"type": "commonjs"}');
      throw Object.assign(new Error('operation not permitted'), {
        code: 'EPERM',
      });
    });

    await createInNewWorker();

    expect(readPackageJson()).toEqual(expectedPackageJson);
    expect(fs.readdirSync(path.dirname(packageJsonPath)).sort()).toEqual([
      'jsx-dev-runtime.js',
      'package.json',
    ]);
  });

  it('fails when package.json could not be written at all', async () => {
    vi.spyOn(fs.promises, 'rename').mockRejectedValueOnce(
      new Error('operation not permitted'),
    );

    await expect(createInNewWorker()).rejects.toThrow(
      'operation not permitted',
    );
  });
});
