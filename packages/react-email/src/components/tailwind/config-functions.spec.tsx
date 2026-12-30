// @vitest-environment node
import { render } from '@react-email/render';
import plugin from 'tailwindcss/plugin';
import type { TailwindConfig } from './tailwind.js';
import { Tailwind } from './tailwind.js';

const MAX_TEMPLATE_CALLS = 20;

const createConfig = (color: string): TailwindConfig => ({
  plugins: [
    plugin(({ addUtilities }) => addUtilities({ '.brand': { color } })),
  ],
});

const colorsOf = (html: string) =>
  Array.from(html.matchAll(/style="color:([^"]+)"/g), ([, color]) => color);

const Email = ({ color }: { color: string }) => (
  <Tailwind config={createConfig(color)}>
    <p className="brand">Hello</p>
  </Tailwind>
);

describe('Tailwind configs with functions', () => {
  it('keeps the styles of plugins that only differ in the values they captured', async () => {
    expect(colorsOf(await render(<Email color="red" />))).toEqual(['red']);
    expect(colorsOf(await render(<Email color="blue" />))).toEqual(['blue']);
    expect(colorsOf(await render(<Email color="red" />))).toEqual(['red']);
  });

  it('keeps the styles of theme functions that only differ in the values they captured', async () => {
    const themed = (color: string) => (
      <Tailwind config={{ theme: { extend: { colors: () => ({ color }) } } }}>
        <p className="text-color">Hello</p>
      </Tailwind>
    );

    expect(colorsOf(await render(themed('#ff0000')))).toEqual(['rgb(255,0,0)']);
    expect(colorsOf(await render(themed('#0000ff')))).toEqual(['rgb(0,0,255)']);
  });

  it('keeps the styles of configs in the same tree', async () => {
    const html = await render(
      <>
        <Email color="red" />
        <Email color="blue" />
      </>,
    );

    expect(colorsOf(html)).toEqual(['red', 'blue']);
  });

  it('keeps the styles of configs rendered at the same time', async () => {
    const colors = Array.from({ length: 20 }, (_, i) => `rgb(${i},0,0)`);

    const emails = await Promise.all(
      colors.map((color) => render(<Email color={color} />)),
    );

    expect(emails.map(colorsOf)).toEqual(colors.map((color) => [color]));
  });

  it('compiles a config once when its functions are the same on every render', async () => {
    const handler = vi.fn();
    const config: TailwindConfig = { plugins: [plugin(handler)] };

    for (let i = 0; i < 3; i++) {
      await render(
        <Tailwind config={{ ...config }}>
          <p className="p-4">Hello</p>
        </Tailwind>,
      );
    }

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('finishes when a nested <Tailwind> creates its config while rendering', async () => {
    let calls = 0;
    const Nested = () => {
      calls += 1;
      if (calls > MAX_TEMPLATE_CALLS) throw new Error('Never finishes');
      return <Email color="green" />;
    };

    const html = await render(
      <Tailwind config={createConfig('orange')}>
        <p className="brand">Outer</p>
        <Nested />
      </Tailwind>,
    );

    expect(colorsOf(html)).toEqual(['orange', 'green']);
  });

  it('goes back to telling configs apart after a render inside <Tailwind> throws', async () => {
    const Broken = () => {
      throw new Error('Broken component');
    };

    await expect(
      render(
        <Tailwind>
          <Broken />
        </Tailwind>,
      ),
    ).rejects.toThrow('Broken component');

    expect(colorsOf(await render(<Email color="cyan" />))).toEqual(['cyan']);
    expect(colorsOf(await render(<Email color="lime" />))).toEqual(['lime']);
  });

  it('finishes for async templates and next to components that suspend', async () => {
    let calls = 0;
    const AsyncEmail = async ({ color }: { color: string }) => {
      calls += 1;
      if (calls > MAX_TEMPLATE_CALLS) throw new Error('Never finishes');
      await new Promise((resolve) => setTimeout(resolve, 5));
      return <Email color={color} />;
    };

    let isReady = false;
    const ready = new Promise<void>((resolve) => {
      setTimeout(() => {
        isReady = true;
        resolve();
      }, 30);
    });
    const Suspending = () => {
      if (!isReady) throw ready;
      return <Email color="purple" />;
    };

    const html = await render(
      <>
        <AsyncEmail color="pink" />
        <Suspending />
        <Email color="navy" />
      </>,
    );

    expect(colorsOf(html)).toEqual(['pink', 'purple', 'navy']);
  });

  it('drops configs that are not used anymore', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });

    try {
      const handler = vi.fn();
      const config: TailwindConfig = { plugins: [plugin(handler)] };
      const email = (
        <Tailwind config={config}>
          <p className="p-4">Hello</p>
        </Tailwind>
      );

      await render(email);
      await render(email);
      expect(handler).toHaveBeenCalledTimes(1);

      for (let i = 0; i < 60; i++) {
        vi.advanceTimersByTime(1_100);
        await render(<Email color={`rgb(0,${i},0)`} />);
      }

      await render(email);
      expect(handler).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  }, 20_000);
});
