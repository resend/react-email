import React from 'react';

// react 19 moved the ref from the element into its props
const refInProps = Number(React.version.split('.')[0]) >= 19;

export const getElementRef = (element: React.ReactElement): unknown =>
  (refInProps
    ? (element.props as { ref?: unknown }).ref
    : (element as { ref?: unknown }).ref) ?? null;
