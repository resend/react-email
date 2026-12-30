import * as React from 'react';
import { markAsElement } from '../element-marker.js';

export type HrProps = Readonly<React.ComponentPropsWithoutRef<'hr'>>;

export const Hr = React.forwardRef<HTMLHRElement, HrProps>(
  ({ style, ...props }, ref) => (
    <hr
      {...props}
      ref={ref}
      style={{
        width: '100%',
        ...(style?.border === undefined && {
          border: 'none',
          ...(style?.borderColor === undefined && {
            borderColor: 'transparent',
          }),
          borderTop: '1px solid #eaeaea',
        }),
        ...style,
      }}
    />
  ),
);

Hr.displayName = 'Hr';
markAsElement(Hr);
