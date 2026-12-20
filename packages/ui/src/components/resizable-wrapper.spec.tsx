import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ResizableWrapper } from './resizable-wrapper';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const renderWrapper = () => {
  const onResize = vi.fn();
  const onResizeEnd = vi.fn();
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  act(() => {
    root.render(
      <ResizableWrapper
        width={400}
        height={600}
        minWidth={220}
        minHeight={352}
        maxWidth={1000}
        maxHeight={900}
        onResize={onResize}
        onResizeEnd={onResizeEnd}
      >
        <div />
      </ResizableWrapper>,
    );
  });

  const pressKey = (label: string, key: string) => {
    const handle = container.querySelector(`[aria-label="${label}"]`);
    if (!handle) {
      throw new Error(`handle ${label} not found`);
    }
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      handle.dispatchEvent(event);
    });
    return event;
  };

  return { onResize, onResizeEnd, pressKey };
};

describe('ResizableWrapper keyboard resizing', () => {
  it('resizes the width with the arrow keys on the east handle', () => {
    const { onResize, onResizeEnd, pressKey } = renderWrapper();

    const event = pressKey('resize-east', 'ArrowRight');
    expect(onResize).toHaveBeenCalledWith(410, 'east');
    expect(onResizeEnd).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);

    pressKey('resize-east', 'ArrowLeft');
    expect(onResize).toHaveBeenLastCalledWith(390, 'east');
  });

  it('resizes the height with the arrow keys on the south handle', () => {
    const { onResize, pressKey } = renderWrapper();

    pressKey('resize-south', 'ArrowUp');
    expect(onResize).toHaveBeenCalledWith(610, 'south');

    pressKey('resize-south', 'ArrowDown');
    expect(onResize).toHaveBeenLastCalledWith(590, 'south');
  });

  it('supports PageUp, PageDown, Home and End', () => {
    const { onResize, pressKey } = renderWrapper();

    pressKey('resize-west', 'PageUp');
    expect(onResize).toHaveBeenLastCalledWith(500, 'west');

    pressKey('resize-west', 'PageDown');
    expect(onResize).toHaveBeenLastCalledWith(300, 'west');

    pressKey('resize-north', 'Home');
    expect(onResize).toHaveBeenLastCalledWith(352, 'north');

    pressKey('resize-north', 'End');
    expect(onResize).toHaveBeenLastCalledWith(900, 'north');
  });

  it('ignores other keys', () => {
    const { onResize, onResizeEnd, pressKey } = renderWrapper();

    const event = pressKey('resize-east', 'a');
    expect(onResize).not.toHaveBeenCalled();
    expect(onResizeEnd).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });
});
