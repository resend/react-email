import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { applyHotReload } from './apply-hot-reload';
import type {
  EmailRenderingResult,
  renderEmailByPath,
} from './render-email-by-path';

describe('applyHotReload()', () => {
  let emailsRoot: string;
  let previousEnvValue: string | undefined;
  let apply: typeof applyHotReload;
  let render: typeof renderEmailByPath;

  beforeAll(async () => {
    emailsRoot = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), 'react-email-hot-reload-')),
    );
    previousEnvValue =
      process.env.REACT_EMAIL_INTERNAL_EMAILS_DIR_ABSOLUTE_PATH;
    process.env.REACT_EMAIL_INTERNAL_EMAILS_DIR_ABSOLUTE_PATH = emailsRoot;
    vi.resetModules();
    ({ applyHotReload: apply } = await import('./apply-hot-reload'));
    ({ renderEmailByPath: render } = await import('./render-email-by-path'));
  });

  afterAll(() => {
    if (previousEnvValue === undefined) {
      delete process.env.REACT_EMAIL_INTERNAL_EMAILS_DIR_ABSOLUTE_PATH;
    } else {
      process.env.REACT_EMAIL_INTERNAL_EMAILS_DIR_ABSOLUTE_PATH =
        previousEnvValue;
    }
    fs.rmSync(emailsRoot, { recursive: true, force: true });
  });

  const write = (name: string, content: string) => {
    const filePath = path.join(emailsRoot, name);
    fs.writeFileSync(filePath, `<p>${content}</p>`, 'utf8');
    return filePath;
  };

  const markupOf = (result: EmailRenderingResult | undefined) => {
    if (!result || 'error' in result) throw new Error('Expected a render');
    return result.markup;
  };

  it('renders the open template and drops the stale render of the others', async () => {
    const open = write('open.html', 'before');
    const other = write('other.html', 'before');
    const untouched = write('untouched.html', 'before');
    for (const emailPath of [open, other, untouched]) await render(emailPath);
    write('open.html', 'after');
    write('other.html', 'after');
    write('untouched.html', 'after');

    const result = await apply(['open.html', 'other.html'], open);

    expect(markupOf(result)).toContain('after');
    expect(markupOf(await render(other))).toContain('after');
    expect(markupOf(await render(untouched))).toContain('before');
  });

  it('returns nothing when the open template did not change', async () => {
    const open = write('open.html', 'open');
    write('other.html', 'other');

    expect(await apply(['other.html'], open)).toBeUndefined();
  });

  it('ignores files outside of the emails directory', async () => {
    const open = write('open.html', 'open');

    expect(await apply(['../../etc/passwd.html'], open)).toBeUndefined();
  });
});
