import * as React from 'react';
import { markAsElement } from '../element-marker.js';
import { marginProperties, paddingProperties } from './margin-properties.js';

export type BodyProps = Readonly<React.HtmlHTMLAttributes<HTMLBodyElement>>;

export const Body = React.forwardRef<
  HTMLBodyElement,
  BodyProps & { tdClassName?: string }
>(({ children, style, tdClassName, ...props }, ref) => {
  const bodyStyle: Record<string, string | number | undefined> = {
    background: style?.background,
    backgroundColor: style?.backgroundColor,
  };
  if (style) {
    for (const property of [...marginProperties, ...paddingProperties]) {
      // We reset the margin if the user sets it, this mimics the
      // same behavior that would happen if this was only using the body.
      // This avoids the incoming margin summing up with the margin
      // defined by the email client on the body, or by the browser itself
      bodyStyle[property] = style[property] !== undefined ? 0 : undefined;
    }
  }
  return (
    <body
      {...props}
      dir={props.dir ?? 'ltr'}
      lang={props.lang ?? 'en'}
      style={bodyStyle}
      ref={ref}
    >
      <table
        border={0}
        width="100%"
        cellPadding="0"
        cellSpacing="0"
        role="presentation"
        align="center"
      >
        <tbody>
          <tr>
            {/*
                Yahoo and AOL remove all styles of the body element while converting it to a div,
                so we need to apply them to to an inner cell.

                See https://github.com/resend/react-email/issues/662.
              */}
            <td
              className={tdClassName}
              dir={props.dir ?? 'ltr'}
              lang={props.lang ?? 'en'}
              style={style}
            >
              {children}
            </td>
          </tr>
        </tbody>
      </table>
    </body>
  );
});

Body.displayName = 'Body';
markAsElement<BodyProps & { tdClassName?: string }>(Body, {
  resolveTailwind(props, { style, className, classProperties }) {
    const bodyClasses: string[] = [];
    const tdClasses = props.tdClassName ? [props.tdClassName] : [];
    for (const name of className?.split(' ') ?? []) {
      const properties = classProperties[name] ?? [];
      if (
        properties.length === 0 ||
        properties.some(
          (property) =>
            property.startsWith('background') || property.startsWith('margin'),
        )
      ) {
        bodyClasses.push(name);
      }
      if (properties.some((property) => !property.startsWith('margin'))) {
        tdClasses.push(name);
      }
    }
    return {
      ...props,
      style,
      className: bodyClasses.length > 0 ? bodyClasses.join(' ') : undefined,
      tdClassName: tdClasses.length > 0 ? tdClasses.join(' ') : undefined,
    };
  },
});
