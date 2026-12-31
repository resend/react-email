import React from 'react';
import {
  getElementOptions,
  type ResolvedTailwind,
} from '../../../element-marker.js';
import type { EmailElementProps } from '../../tailwind.js';
import { isComponent } from '../react/is-component.js';

export function cloneElementWithInlinedStyles(
  element: React.ReactElement<EmailElementProps>,
  resolveClassName: (className: string) => ResolvedTailwind,
) {
  if (!element.props.className || isComponent(element)) {
    return React.cloneElement(element, element.props, element.props.children);
  }

  const { style, className, classProperties } = resolveClassName(
    element.props.className,
  );
  const resolvedStyle = mergeStyles(style, element.props.style);

  const resolveTailwind = getElementOptions(element.type)?.resolveTailwind;
  const newProps = resolveTailwind
    ? (resolveTailwind(element.props, {
        style: resolvedStyle,
        className,
        classProperties: cloneClassProperties(classProperties),
      }) as EmailElementProps)
    : { ...element.props, style: resolvedStyle, className };

  return React.cloneElement(element, newProps, newProps.children);
}

function mergeStyles(
  classStyle: React.CSSProperties,
  styleProp: React.CSSProperties = {},
): React.CSSProperties {
  const entries = Object.entries(classStyle);
  const isImportant = (value: unknown) => String(value).endsWith('!important');

  return Object.fromEntries([
    ...entries.filter(
      ([property, value]) => !isImportant(value) && !(property in styleProp),
    ),
    ...Object.entries(styleProp),
    ...entries.filter(([, value]) => isImportant(value)),
  ]);
}

function cloneClassProperties(
  classProperties: ResolvedTailwind['classProperties'],
) {
  const cloned: ResolvedTailwind['classProperties'] = Object.create(null);
  for (const className of Object.keys(classProperties)) {
    cloned[className] = [...classProperties[className]!];
  }
  return cloned;
}
