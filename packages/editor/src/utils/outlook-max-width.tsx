import { createElement, Fragment, type ReactNode } from 'react';

const OPEN_MARKER = 're-mso-max-width-open';
const CLOSE_MARKER = 're-mso-max-width-close';

type OutlookAlign = 'left' | 'center' | 'right';

function parsePixels(value: unknown): number | undefined {
  if (typeof value === 'number') {
    return value > 0 ? value : undefined;
  }
  if (typeof value !== 'string') {
    return undefined;
  }
  const match = value.trim().match(/^(\d+(?:\.\d+)?)(px)?$/);
  if (!match) {
    return undefined;
  }
  const pixels = Math.round(Number(match[1]));
  return pixels > 0 ? pixels : undefined;
}

function resolveAlign(style: Record<string, unknown>): OutlookAlign {
  const marginLeftAuto = style.marginLeft === 'auto';
  const marginRightAuto = style.marginRight === 'auto';
  if (marginLeftAuto && !marginRightAuto) {
    return 'right';
  }
  if (marginRightAuto && !marginLeftAuto) {
    return 'left';
  }
  if (marginLeftAuto && marginRightAuto) {
    return 'center';
  }
  return style.margin === '0 auto' || style.margin === 'auto'
    ? 'center'
    : 'left';
}

export function hasPixelMaxWidth(style: Record<string, unknown>): boolean {
  return parsePixels(style.maxWidth) !== undefined;
}

export function withOutlookMaxWidth(
  style: Record<string, unknown>,
  children: ReactNode,
): ReactNode {
  const width = parsePixels(style.maxWidth);
  if (width === undefined) {
    return children;
  }
  return createElement(
    Fragment,
    null,
    createElement(OPEN_MARKER, {
      'data-width': width,
      'data-align': resolveAlign(style),
    }),
    children,
    createElement(CLOSE_MARKER),
  );
}

const OPEN_MARKER_PATTERN = new RegExp(
  `<${OPEN_MARKER} data-width="(\\d+)" data-align="(left|center|right)"></${OPEN_MARKER}>`,
  'g',
);
const CLOSE_MARKER_HTML = `<${CLOSE_MARKER}></${CLOSE_MARKER}>`;

export function resolveOutlookMaxWidthMarkers(html: string): string {
  if (!html.includes(OPEN_MARKER)) {
    return html;
  }
  return html
    .replace(
      OPEN_MARKER_PATTERN,
      (_, width: string, align: string) =>
        `<!--[if mso]><table role="presentation" align="${align}" width="${width}" border="0" cellpadding="0" cellspacing="0"><tr><td><![endif]-->`,
    )
    .replaceAll(
      CLOSE_MARKER_HTML,
      '<!--[if mso]></td></tr></table><![endif]-->',
    );
}
