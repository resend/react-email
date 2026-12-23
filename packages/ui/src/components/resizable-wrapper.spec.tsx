import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { onTestFinished } from 'vitest';
import { ResizableWrapper } from './resizable-wrapper';

const HANDLE_LABELS = {
  west: 'Resize email preview from the left',
  east: 'Resize email preview from the right',
  north: 'Resize email preview from the top',
  south: 'Resize email preview from the bottom',
};

function renderHandle(
  direction: keyof typeof HANDLE_LABELS,
  width = 640,
  height = 480,
) {
  const container = document.createElement('div');
  const root = createRoot(container);
  const onResize = vi.fn();
  const onResizeEnd = vi.fn();

  onTestFinished(() => root.unmount());
  flushSync(() => {
    root.render(
      <ResizableWrapper
        width={width}
        height={height}
        minWidth={220}
        maxWidth={1024}
        minHeight={352}
        maxHeight={600}
        onResize={onResize}
        onResizeEnd={onResizeEnd}
      >
        <iframe title="Email preview" />
      </ResizableWrapper>,
    );
  });

  const handle = container.querySelector<HTMLElement>(
    `[role="separator"][aria-label="${HANDLE_LABELS[direction]}"]`,
  )!;
  const press = (key: string, options?: KeyboardEventInit) => {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      ...options,
    });
    handle.dispatchEvent(event);
    return event;
  };

  return { container, handle, press, onResize, onResizeEnd };
}

test.each([
  ['east', 'ArrowLeft', 639],
  ['east', 'ArrowRight', 641],
  ['west', 'ArrowLeft', 641],
  ['west', 'ArrowRight', 639],
  ['north', 'ArrowUp', 481],
  ['north', 'ArrowDown', 479],
  ['south', 'ArrowUp', 479],
  ['south', 'ArrowDown', 481],
  ['east', 'Home', 220],
  ['west', 'End', 1024],
  ['north', 'Home', 352],
  ['south', 'End', 600],
  ['east', 'PageUp', 740],
  ['west', 'PageDown', 540],
  ['north', 'PageUp', 580],
  ['south', 'PageDown', 380],
] as const)('%s handle resizes with %s', (direction, key, size) => {
  const { handle, press, onResize, onResizeEnd } = renderHandle(direction);

  expect(handle.tabIndex).toBe(0);
  expect(press(key).defaultPrevented).toBe(true);
  expect(onResize).toHaveBeenCalledExactlyOnceWith(size, direction);
  expect(onResizeEnd).toHaveBeenCalledOnce();
});

test.each([
  'east',
  'west',
  'north',
  'south',
] as const)('%s handle controls the resized preview', (direction) => {
  const { container, handle } = renderHandle(direction);
  const controlsId = handle.getAttribute('aria-controls');

  expect(controlsId).toBeTruthy();
  expect(container.querySelector('iframe')?.id).toBe(controlsId);
});

test.each([
  ['east', 'vertical'],
  ['west', 'vertical'],
  ['north', 'horizontal'],
  ['south', 'horizontal'],
] as const)('%s handle is a focusable %s separator', (direction, orientation) => {
  const { handle } = renderHandle(direction);

  expect(handle.getAttribute('aria-orientation')).toBe(orientation);
});

test.each([
  ['east', 'ArrowLeft', 630],
  ['west', 'ArrowLeft', 650],
  ['north', 'ArrowDown', 470],
  ['south', 'ArrowDown', 490],
] as const)('%s handle moves 10px with Shift + %s', (direction, key, size) => {
  const { press, onResize, onResizeEnd } = renderHandle(direction);

  expect(press(key, { shiftKey: true }).defaultPrevented).toBe(true);
  expect(onResize).toHaveBeenCalledExactlyOnceWith(size, direction);
  expect(onResizeEnd).toHaveBeenCalledOnce();
});

test('Shift + Arrow stops at the size limits even with less than 10px left', () => {
  const width = renderHandle('east', 224);
  const height = renderHandle('south', 640, 597);

  width.press('ArrowLeft', { shiftKey: true });
  height.press('ArrowDown', { shiftKey: true });

  expect(width.onResize).toHaveBeenCalledExactlyOnceWith(220, 'east');
  expect(height.onResize).toHaveBeenCalledExactlyOnceWith(600, 'south');
});

test.each([
  ['east', 'ArrowUp', 'ArrowDown'],
  ['west', 'ArrowUp', 'ArrowDown'],
  ['north', 'ArrowLeft', 'ArrowRight'],
  ['south', 'ArrowLeft', 'ArrowRight'],
] as const)('%s handle ignores perpendicular arrows', (direction, first, second) => {
  const { press, onResize, onResizeEnd } = renderHandle(direction);

  for (const shiftKey of [false, true]) {
    expect(press(first, { shiftKey }).defaultPrevented).toBe(false);
    expect(press(second, { shiftKey }).defaultPrevented).toBe(false);
  }
  expect(onResize).not.toHaveBeenCalled();
  expect(onResizeEnd).not.toHaveBeenCalled();
});

test('arrow keys stop at the size limits without scrolling the page', () => {
  const width = renderHandle('east', 220);
  const height = renderHandle('south', 640, 600);

  expect(width.press('ArrowLeft').defaultPrevented).toBe(true);
  expect(height.press('ArrowDown').defaultPrevented).toBe(true);
  for (const { onResize, onResizeEnd } of [width, height]) {
    expect(onResize).not.toHaveBeenCalled();
    expect(onResizeEnd).not.toHaveBeenCalled();
  }
});

test('leaves navigation and browser shortcuts alone', () => {
  const { press, onResize, onResizeEnd } = renderHandle('east');

  expect(press('Tab').defaultPrevented).toBe(false);
  expect(press('ArrowLeft', { altKey: true }).defaultPrevented).toBe(false);
  expect(onResize).not.toHaveBeenCalled();
  expect(onResizeEnd).not.toHaveBeenCalled();
});
