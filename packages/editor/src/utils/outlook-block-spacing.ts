import type { CSSProperties } from 'react';

type Side = 'Top' | 'Bottom';

const LENGTH_REGEX = /^(-?\d*\.?\d+)([a-z%]*)$/i;

function shorthandSide(value: string, side: Side): string {
  const parts = value.trim().split(/\s+/);
  return side === 'Top' ? parts[0] : (parts[2] ?? parts[0]);
}

function resolveSide(
  style: Record<string, unknown>,
  property: 'margin' | 'padding',
  side: Side,
): string | undefined {
  let resolved: string | undefined;
  for (const [key, value] of Object.entries(style)) {
    if (value === undefined || value === null || value === '') {
      continue;
    }
    if (key === property) {
      resolved = shorthandSide(String(value), side);
    } else if (key === `${property}${side}`) {
      resolved = typeof value === 'number' ? `${value}px` : String(value);
    }
  }
  return resolved;
}

function parseLength(value: string | undefined) {
  if (value === undefined) {
    return { amount: 0, unit: '' };
  }
  const match = LENGTH_REGEX.exec(value.trim());
  if (!match) {
    return null;
  }
  return { amount: Number.parseFloat(match[1]), unit: match[2] || 'px' };
}

function spacingFor(
  style: Record<string, unknown>,
  side: Side,
): string | undefined {
  const padding = parseLength(resolveSide(style, 'padding', side));
  if (!padding || padding.amount <= 0) {
    return undefined;
  }
  const margin = parseLength(resolveSide(style, 'margin', side));
  if (!margin) {
    return undefined;
  }
  if (margin.amount === 0) {
    return `${padding.amount}${padding.unit}`;
  }
  if (margin.unit !== padding.unit) {
    return undefined;
  }
  return `${Number((margin.amount + padding.amount).toFixed(4))}${padding.unit}`;
}

export function withOutlookBlockSpacing(style: CSSProperties): CSSProperties {
  const source = style as Record<string, unknown>;
  const top = spacingFor(source, 'Top');
  const bottom = spacingFor(source, 'Bottom');
  if (!top && !bottom) {
    return style;
  }
  return {
    ...style,
    ...(top ? { msoMarginTopAlt: top } : {}),
    ...(bottom ? { msoMarginBottomAlt: bottom } : {}),
  } as CSSProperties;
}
