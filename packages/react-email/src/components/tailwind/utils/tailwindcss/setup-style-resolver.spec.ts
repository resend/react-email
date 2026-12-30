import * as tailwindcss from 'tailwindcss';
import { setupStyleResolver } from './setup-style-resolver.js';

vi.mock('tailwindcss', { spy: true });

const describeStyles = (
  {
    nonInlineCss,
    resolveClassName,
  }: ReturnType<Awaited<ReturnType<typeof setupStyleResolver>>>,
  className: string,
) => ({ nonInlineCss, resolved: resolveClassName(className) });

describe('setupStyleResolver()', () => {
  const className =
    'group p-4 text-red-500/50 shadow-lg space-y-2 hover:bg-blue-500 sm:text-lg unknown';
  const classes = className.split(' ');

  it('resolves the same styles whatever was resolved before', async () => {
    const fresh = await setupStyleResolver({});
    const used = await setupStyleResolver({});
    used([
      'text-blue-500',
      'shadow-sm',
      'shadow-red-500',
      'space-y-8',
      'group-hover:p-8',
      'dark:text-white',
      'sm:p-2',
    ]);

    expect(describeStyles(used(classes), className)).toEqual(
      describeStyles(fresh(classes), className),
    );
  });

  it('keeps the rules of the utility css', async () => {
    const resolveStyles = await setupStyleResolver({
      cssConfigs: { utility: '.card { padding: 3px; }' },
    });
    resolveStyles(['p-8']);

    expect(resolveStyles(['card']).resolveClassName('card').style).toEqual({
      padding: '3px',
    });
  });

  it('reuses the result for the same classes in any order', async () => {
    const resolveStyles = await setupStyleResolver({});
    const resolved = resolveStyles(['p-4', 'm-2', 'p-4']);

    expect(resolveStyles(['m-2', 'p-4'])).toBe(resolved);
    expect(resolveStyles(['m-2'])).not.toBe(resolved);
  });

  it('does not share results between configs', async () => {
    const red = await setupStyleResolver({
      config: { theme: { extend: { colors: { brand: '#ff0000' } } } },
    });
    const blue = await setupStyleResolver({
      config: { theme: { extend: { colors: { brand: '#0000ff' } } } },
    });

    expect(
      red(['text-brand']).resolveClassName('text-brand').style,
    ).not.toEqual(blue(['text-brand']).resolveClassName('text-brand').style);
  });

  it('compiles again after too many classes, without changing the styles', async () => {
    const resolveStyles = await setupStyleResolver({});
    const before = describeStyles(resolveStyles(classes), className);
    const compileCount = vi.mocked(tailwindcss.compile).mock.calls.length;

    resolveStyles(Array.from({ length: 1_001 }, (_, i) => `p-[${i}px]`));
    await vi.waitFor(() =>
      expect(tailwindcss.compile).toHaveBeenCalledTimes(compileCount + 1),
    );
    await vi.mocked(tailwindcss.compile).mock.results.at(-1)!.value;

    const after = resolveStyles([...classes, 'm-1']);
    expect(describeStyles(after, className)).toEqual(before);
    expect(after.resolveClassName('m-1').style).toEqual({ margin: '0.25rem' });
    expect(tailwindcss.compile).toHaveBeenCalledTimes(compileCount + 1);
  });
});
