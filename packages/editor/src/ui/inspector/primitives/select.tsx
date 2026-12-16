import type * as React from 'react';
import { useControlLabel } from '../components/prop-row';

function SelectRoot({ children, ...rest }: React.ComponentProps<'select'>) {
  const labelledBy = useControlLabel(rest);
  return (
    <select data-re-inspector-select="" {...rest} aria-labelledby={labelledBy}>
      {children}
    </select>
  );
}

function SelectItem(props: React.ComponentProps<'option'>) {
  return <option {...props} />;
}

export const Root = SelectRoot;
export const Item = SelectItem;
