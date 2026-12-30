import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const env = vi.hoisted(() => ({
  isBuilding: true,
  emailsDirectoryAbsolutePath: '',
}));
const renderEmailByPath = vi.hoisted(() => vi.fn());

vi.mock('./env', () => env);
vi.mock('./fonts', () => ({ inter: {}, sfMono: {} }));
vi.mock('../actions/render-email-by-path', () => ({ renderEmailByPath }));

import RootLayout from './layout';
import Page from './preview/[...slug]/page';

const redirectToHome = { digest: 'NEXT_REDIRECT;replace;/;307;' };

const openPreview = (slug: string) =>
  Page({ params: Promise.resolve({ slug: slug.split('/') }) });

let directory: string;

beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'unknown-preview-'));
  fs.writeFileSync(
    path.join(directory, 'welcome.tsx'),
    'export default () => null;',
  );
  fs.writeFileSync(
    path.join(directory, 'button.tsx'),
    'export const Button = () => null;',
  );
  vi.stubEnv('REACT_EMAIL_INTERNAL_EMAILS_DIR_ABSOLUTE_PATH', directory);
  env.emailsDirectoryAbsolutePath = directory;
  env.isBuilding = true;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  renderEmailByPath.mockRejectedValue(new Error('rendered'));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  fs.rmSync(directory, { recursive: true, force: true });
});

describe('a built preview app', () => {
  it.each([
    'unknown',
    'unknown.tsx',
    'folder/unknown',
    'button',
  ])('redirects /preview/%s to the home page', async (slug) => {
    await expect(openPreview(slug)).rejects.toMatchObject(redirectToHome);
  });

  it.each(['welcome', 'welcome.tsx'])('renders /preview/%s', async (slug) => {
    await expect(openPreview(slug)).rejects.toThrow('rendered');
    expect(renderEmailByPath).toHaveBeenCalledWith(
      path.join(directory, 'welcome.tsx'),
    );
  });

  it.each([
    'welcome',
    'welcome.tsx',
  ])('redirects /preview/%s to the home page when deployed without the emails directory', async (slug) => {
    fs.rmSync(directory, { recursive: true });

    await expect(openPreview(slug)).rejects.toMatchObject(redirectToHome);
    await expect(RootLayout({ children: null })).rejects.toMatchObject(
      redirectToHome,
    );
  });
});

describe('email dev', () => {
  beforeEach(() => {
    env.isBuilding = false;
  });

  it('reports a missing emails directory', async () => {
    fs.rmSync(directory, { recursive: true });

    await expect(openPreview('welcome')).rejects.toThrow(
      'Could not find the emails directory',
    );
    await expect(RootLayout({ children: null })).rejects.toThrow(
      'Could not find the emails directory',
    );
  });

  it('still opens a missing template requested with its extension', async () => {
    await expect(openPreview('unknown.tsx')).rejects.toThrow('rendered');
  });
});
