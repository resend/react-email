import type * as React from 'react';
import { usePropRowLabel } from '../components/prop-row';

export interface LabelProps extends React.ComponentProps<'label'> {}

export function Label({ className, ...rest }: LabelProps) {
  const labelId = usePropRowLabel();
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: row controls reference this label with aria-labelledby
    <label
      id={labelId}
      data-re-inspector-label=""
      className={className}
      {...rest}
    />
  );
}
