import * as React from 'react';
import { createRoot } from 'react-dom/client';
import plugin from 'tailwindcss/plugin';
import { Tailwind } from './tailwind.js';

const MAX_TEMPLATE_CALLS = 20;

describe('Tailwind configs with functions in the browser', () => {
  it('finishes when a template creates its config while rendering', async () => {
    let calls = 0;
    const Email = () => {
      calls += 1;
      if (calls > MAX_TEMPLATE_CALLS) throw new Error('Never finishes');
      return (
        <Tailwind
          config={{
            plugins: [
              plugin(({ addUtilities }) =>
                addUtilities({ '.brand': { color: 'red' } }),
              ),
            ],
          }}
        >
          <p className="brand">Hello</p>
        </Tailwind>
      );
    };

    const container = document.createElement('div');
    const errors: unknown[] = [];
    const root = createRoot(container, {
      onUncaughtError: (error) => errors.push(error),
    });
    root.render(
      <React.Suspense fallback="Loading">
        <Email />
      </React.Suspense>,
    );

    await vi.waitFor(() => {
      expect(errors.length > 0 || container.querySelector('p')).toBeTruthy();
    });
    const color = container.querySelector('p')?.style.color;
    root.unmount();

    expect(errors).toEqual([]);
    expect(color).toBe('red');
    expect(calls).toBeLessThanOrEqual(MAX_TEMPLATE_CALLS);
  });
});
