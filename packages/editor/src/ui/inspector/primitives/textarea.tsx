import * as React from 'react';
import { useControlLabel } from '../components/prop-row';

export interface TextareaProps extends React.ComponentProps<'textarea'> {}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  function Textarea({ className, ...rest }, ref) {
    const labelledBy = useControlLabel(rest);
    return (
      <textarea
        ref={ref}
        data-re-inspector-input=""
        data-type="textarea"
        className={className}
        {...rest}
        aria-labelledby={labelledBy}
      />
    );
  },
);
