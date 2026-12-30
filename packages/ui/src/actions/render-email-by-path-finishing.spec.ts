import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

describe('renderEmailByPath() with a template that disappears', {
  timeout: 30_000,
}, () => {
  let projectPath: string;

  beforeEach(() => {
    projectPath = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), 'react-email-disappearing-')),
    );
    fs.symlinkSync(
      path.resolve(__dirname, '../../node_modules'),
      path.join(projectPath, 'node_modules'),
      'junction',
    );
    vi.stubEnv('REACT_EMAIL_INTERNAL_EMAILS_DIR_ABSOLUTE_PATH', projectPath);
    vi.stubEnv('REACT_EMAIL_INTERNAL_USER_PROJECT_LOCATION', projectPath);
    vi.stubEnv(
      'REACT_EMAIL_INTERNAL_PREVIEW_SERVER_LOCATION',
      path.resolve(__dirname, '../..'),
    );
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(projectPath, { recursive: true, force: true });
  });

  it('returns an error instead of rejecting', async () => {
    const emailPath = path.join(projectPath, 'email.tsx');
    fs.writeFileSync(
      emailPath,
      `import fs from 'node:fs';
      export default () => {
        fs.rmSync(${JSON.stringify(emailPath)}, { force: true });
        return <p>gone</p>;
      };`,
      'utf8',
    );
    const { renderEmailByPath } = await import('./render-email-by-path');

    expect(await renderEmailByPath(emailPath)).toHaveProperty('error');
  });
});
