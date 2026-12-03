import * as React from 'react';
import { useControlLabel } from '../components/prop-row';

export interface TextFieldProps extends React.ComponentProps<'input'> {}

export const TextField = React.forwardRef<HTMLInputElement, TextFieldProps>(
  function TextField({ className, ...rest }, ref) {
    const labelledBy = useControlLabel(rest);
    return (
      <input
        ref={ref}
        data-re-inspector-input=""
        className={className}
        {...rest}
        aria-labelledby={labelledBy}
      />
    );
  },
);
