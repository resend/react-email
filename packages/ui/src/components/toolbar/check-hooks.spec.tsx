import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { CompatibilityCheckingResult } from '../../actions/email-validation/check-compatibility';
import type { ImageCheckingResult } from '../../actions/email-validation/check-images';
import { useCompatibility } from './compatibility';
import { useLinter } from './linter';

const mocks = vi.hoisted(() => ({
  checkCompatibility: vi.fn(),
  checkImages: vi.fn(),
  checkLinks: vi.fn(),
}));

vi.mock('../../actions/email-validation/check-compatibility', () => ({
  checkCompatibility: mocks.checkCompatibility,
}));
vi.mock('../../actions/email-validation/check-images', () => ({
  checkImages: mocks.checkImages,
}));
vi.mock('../../actions/email-validation/check-links', () => ({
  checkLinks: mocks.checkLinks,
}));

const streamOf = <T,>(values: T[]) =>
  new ReadableStream<T>({
    start(controller) {
      for (const value of values) controller.enqueue(value);
      controller.close();
    },
  });

const renderHook = async <T,>(useHook: () => T) => {
  const hook: { current?: T } = {};
  const Component = () => {
    hook.current = useHook();
    return null;
  };
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Component />));
  return hook as { current: T };
};

describe('toolbar check hooks', () => {
  beforeAll(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it('useCompatibility() loads every result, also before React re-renders', async () => {
    const results = ['a', 'b', 'c'].map(
      (source) =>
        ({ source, status: 'error' }) as unknown as CompatibilityCheckingResult,
    );
    mocks.checkCompatibility.mockResolvedValue(streamOf(results));
    const hook = await renderHook(() =>
      useCompatibility({ reactMarkup: '', emailPath: '' }),
    );

    let loaded: unknown;
    await act(async () => {
      loaded = await hook.current[1].load();
    });

    expect(loaded).toEqual(results);
    expect(hook.current[0]).toEqual(results);
  });

  it('useLinter() loads every row with the errors first', async () => {
    const image = (source: string, status: ImageCheckingResult['status']) =>
      ({ source, status }) as ImageCheckingResult;
    mocks.checkImages.mockResolvedValue(
      streamOf([
        image('first', 'warning'),
        image('fine', 'success'),
        image('second', 'error'),
      ]),
    );
    mocks.checkLinks.mockResolvedValue(
      streamOf([{ link: 'third', status: 'error' }]),
    );
    const hook = await renderHook(() => useLinter({ markup: '' }));

    let loaded: unknown;
    await act(async () => {
      loaded = await hook.current[1].load();
    });

    const expected = [
      { source: 'image', result: image('second', 'error') },
      { source: 'link', result: { link: 'third', status: 'error' } },
      { source: 'image', result: image('first', 'warning') },
    ];
    expect(loaded).toEqual(expected);
    expect(hook.current[0]).toEqual(expected);
  });
});
