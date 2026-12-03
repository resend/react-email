import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ColorInput, Label, Select, Textarea, TextField } from '../primitives';
import { BorderPicker } from './border-picker';
import { BorderRadiusPicker } from './border-radius-picker';
import { NumberInput } from './number-input';
import { PaddingPicker } from './padding-picker';
import { PropRow } from './prop-row';

afterEach(cleanup);

describe('Inspector accessible names', () => {
  it('names every row control from its visible label', () => {
    render(
      <>
        <PropRow>
          <Label>Color</Label>
          <ColorInput value="#ffffff" onChange={vi.fn()} />
        </PropRow>
        <PropRow>
          <Label>Width</Label>
          <NumberInput
            value={10}
            onChange={vi.fn()}
            unit="px"
            unitOptions={['px', '%']}
            onUnitChange={vi.fn()}
          />
        </PropRow>
        <PropRow>
          <Label>Style</Label>
          <Select.Root>
            <Select.Item>Solid</Select.Item>
          </Select.Root>
        </PropRow>
        <PropRow>
          <Label>Description</Label>
          <Textarea />
        </PropRow>
        <PropRow>
          <Label>Link</Label>
          <TextField />
        </PropRow>
      </>,
    );
    expect(screen.getAllByLabelText('Color')).toHaveLength(2);
    expect(screen.getByRole('textbox', { name: 'Width' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Width' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Style' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Description' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Link' })).toBeTruthy();
  });

  it('uses unique labels for repeated and nested rows', () => {
    render(
      <>
        <PropRow>
          <Label>Outer</Label>
          <TextField />
          <PropRow>
            <Label>Inner</Label>
            <TextField />
          </PropRow>
        </PropRow>
        <PropRow>
          <Label>Outer</Label>
          <TextField />
        </PropRow>
      </>,
    );
    const outer = screen.getAllByRole('textbox', { name: 'Outer' });
    const inner = screen.getByRole('textbox', { name: 'Inner' });
    expect(
      new Set(
        [...outer, inner].map((input) => input.getAttribute('aria-labelledby')),
      ).size,
    ).toBe(3);
  });

  it('names uniform picker inputs', () => {
    render(
      <>
        <PaddingPicker value={{}} onChange={vi.fn()} />
        <BorderPicker styleObject={{}} onChange={vi.fn()} />
        <BorderRadiusPicker value={0} onChange={vi.fn()} />
      </>,
    );
    for (const name of ['Padding', 'Border', 'Rounded']) {
      expect(screen.getByRole('textbox', { name })).toBeTruthy();
    }
    expect(screen.getAllByLabelText('Border color')).toHaveLength(2);
  });

  it('names each padding side', () => {
    render(
      <PaddingPicker
        value={{ paddingTop: 1, paddingRight: 2 }}
        onChange={vi.fn()}
      />,
    );
    for (const side of ['top', 'right', 'bottom', 'left']) {
      expect(
        screen.getByRole('textbox', { name: `Padding ${side}` }),
      ).toBeTruthy();
    }
  });

  it('names the width, color controls and style for each border side', () => {
    render(
      <BorderPicker
        styleObject={{ borderTopWidth: 1, borderRightWidth: 2 }}
        onChange={vi.fn()}
      />,
    );
    for (const side of ['top', 'right', 'bottom', 'left']) {
      expect(
        screen.getByRole('textbox', { name: `Border ${side} width` }),
      ).toBeTruthy();
      expect(screen.getAllByLabelText(`Border ${side} color`)).toHaveLength(2);
      expect(
        screen.getByRole('combobox', { name: `Border ${side} style` }),
      ).toBeTruthy();
    }
  });

  it('names each radius corner', () => {
    render(<BorderRadiusPicker value="1px 2px 3px 4px" onChange={vi.fn()} />);
    for (const corner of [
      'top left',
      'top right',
      'bottom right',
      'bottom left',
    ]) {
      expect(
        screen.getByRole('textbox', { name: `Rounded ${corner}` }),
      ).toBeTruthy();
    }
  });
});
