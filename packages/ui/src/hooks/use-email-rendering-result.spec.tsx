import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { EmailRenderingResult } from '../actions/render-email-by-path';
import type { HotReloadChange } from '../utils/types/hot-reload-change';
import { useEmailRenderingResult } from './use-email-rendering-result';

const mocks = vi.hoisted(() => ({
  applyHotReload: vi.fn(),
  renderEmailByPath: vi.fn(),
  reload: undefined as
    | ((changes: HotReloadChange[]) => Promise<void>)
    | undefined,
}));

vi.mock('../actions/apply-hot-reload', () => ({
  applyHotReload: mocks.applyHotReload,
}));
vi.mock('../actions/render-email-by-path', () => ({
  renderEmailByPath: mocks.renderEmailByPath,
}));
vi.mock('./use-hot-reload', () => ({
  useHotreload: (callback: (changes: HotReloadChange[]) => Promise<void>) => {
    mocks.reload = callback;
  },
}));
vi.mock('../contexts/emails', () => ({
  useEmails: () => ({
    emailsDirectoryMetadata: {
      absolutePath: '/emails',
      relativePath: '',
      directoryName: 'emails',
      emailFilenames: ['welcome'],
      subDirectories: [],
    },
  }),
}));

const resultOf = (markup: string) => ({ markup }) as EmailRenderingResult;
const change: HotReloadChange = { event: 'change', filename: 'welcome.tsx' };

describe('useEmailRenderingResult()', () => {
  let current: EmailRenderingResult;

  const Component = ({ props }: { props?: Record<string, unknown> }) => {
    current = useEmailRenderingResult(
      '/emails/welcome.tsx',
      resultOf('initial'),
      props,
    );
    return null;
  };

  const mount = async () => {
    const root = createRoot(document.createElement('div'));
    onTestFinished(() => act(async () => root.unmount()));
    await act(async () => root.render(<Component />));
    return root;
  };

  beforeAll(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it('shows the render that comes back with a hot reload', async () => {
    mocks.applyHotReload.mockResolvedValueOnce(resultOf('saved'));
    await mount();

    await act(async () => mocks.reload!([change]));

    expect(current).toEqual(resultOf('saved'));
    expect(mocks.applyHotReload).toHaveBeenCalledWith(
      ['welcome.tsx'],
      '/emails/welcome.tsx',
      undefined,
    );
  });

  it('keeps the newer preview when the props change during a hot reload', async () => {
    let finishHotReload = (_result: EmailRenderingResult) => {};
    mocks.applyHotReload.mockReturnValueOnce(
      new Promise<EmailRenderingResult>((resolve) => {
        finishHotReload = resolve;
      }),
    );
    mocks.renderEmailByPath.mockResolvedValueOnce(resultOf('new props'));
    const root = await mount();

    const reloading = mocks.reload!([change]);
    await act(async () => root.render(<Component props={{ name: 'Ada' }} />));
    await act(async () => {
      finishHotReload(resultOf('old props'));
      await reloading;
    });

    expect(current).toEqual(resultOf('new props'));
  });
});
