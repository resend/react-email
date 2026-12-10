import type * as React from 'react';
import { useControlLabel } from '../components/prop-row';
import { normalizeHex } from '../utils/is-valid-hex-color';

export interface ColorInputProps
  extends Pick<React.AriaAttributes, 'aria-label' | 'aria-labelledby'> {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

export function ColorInput({
  value,
  onChange,
  className,
  ...labelProps
}: ColorInputProps) {
  const labelledBy = useControlLabel(labelProps);
  return (
    <span data-re-inspector-color-control="" className={className}>
      <input
        {...labelProps}
        aria-labelledby={labelledBy}
        type="color"
        data-re-inspector-color-trigger=""
        value={normalizeHex(value)}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
          onChange(e.target.value)
        }
      />
      <input
        {...labelProps}
        aria-labelledby={labelledBy}
        type="text"
        data-re-inspector-color-hex=""
        value={value}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
          onChange(e.target.value)
        }
      />
    </span>
  );
}
