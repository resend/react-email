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
  it('names both color controls from the row label', () => {
    render(
      <PropRow>
        <Label>Color</Label>
        <ColorInput value="#ffffff" onChange={vi.fn()} />
      </PropRow>,
    );
    expect(screen.getAllByLabelText('Color')).toHaveLength(2);
  });

  it('names the number field and unit select from the row label', () => {
    render(
      <PropRow>
        <Label>Width</Label>
        <NumberInput
          value={10}
          onChange={vi.fn()}
          unit="px"
          unitOptions={['px', '%']}
          onUnitChange={vi.fn()}
        />
      </PropRow>,
    );
    screen.getByRole('textbox', { name: 'Width' });
    screen.getByRole('combobox', { name: 'Width' });
  });

  it('names a select from the row label', () => {
    render(
      <PropRow>
        <Label>Style</Label>
        <Select.Root>
          <Select.Item>Solid</Select.Item>
        </Select.Root>
      </PropRow>,
    );
    screen.getByRole('combobox', { name: 'Style' });
  });

  it('names a textarea from the row label', () => {
    render(
      <PropRow>
        <Label>Description</Label>
        <Textarea />
      </PropRow>,
    );
    screen.getByRole('textbox', { name: 'Description' });
  });

  it('names a text field from the row label', () => {
    render(
      <PropRow>
        <Label>Link</Label>
        <TextField />
      </PropRow>,
    );
    screen.getByRole('textbox', { name: 'Link' });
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

  it('names the uniform padding input', () => {
    render(<PaddingPicker value={{}} onChange={vi.fn()} />);
    screen.getByRole('textbox', { name: 'Padding' });
  });

  it('names the uniform border inputs', () => {
    render(<BorderPicker styleObject={{}} onChange={vi.fn()} />);
    screen.getByRole('textbox', { name: 'Border' });
    expect(screen.getAllByLabelText('Border color')).toHaveLength(2);
  });

  it('names the uniform radius input', () => {
    render(<BorderRadiusPicker value={0} onChange={vi.fn()} />);
    screen.getByRole('textbox', { name: 'Rounded' });
  });

  it.each([
    'top',
    'right',
    'bottom',
    'left',
  ])('names the %s padding input', (side) => {
    render(
      <PaddingPicker
        value={{ paddingTop: 1, paddingRight: 2 }}
        onChange={vi.fn()}
      />,
    );
    screen.getByRole('textbox', { name: `Padding ${side}` });
  });

  it.each([
    'top',
    'right',
    'bottom',
    'left',
  ])('names the %s border width, color and style', (side) => {
    render(
      <BorderPicker
        styleObject={{ borderTopWidth: 1, borderRightWidth: 2 }}
        onChange={vi.fn()}
      />,
    );
    screen.getByRole('textbox', { name: `Border ${side} width` });
    expect(screen.getAllByLabelText(`Border ${side} color`)).toHaveLength(2);
    screen.getByRole('combobox', { name: `Border ${side} style` });
  });

  it.each([
    'top left',
    'top right',
    'bottom right',
    'bottom left',
  ])('names the %s radius input', (corner) => {
    render(<BorderRadiusPicker value="1px 2px 3px 4px" onChange={vi.fn()} />);
    screen.getByRole('textbox', { name: `Rounded ${corner}` });
  });
});
