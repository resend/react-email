import type { CSSProperties } from 'react';

const EMAIL_EM_PX = 16;
const PADDING_PROPS = [
  'padding',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
] as const;

function emToPx(value: string): string {
  return value.replace(
    /(^|\s)([\d.]+)r?em(?=\s|$)/g,
    (_, space: string, amount: string) =>
      `${space}${Number.parseFloat(amount) * EMAIL_EM_PX}px`,
  );
}

export function getButtonCanvasStyles(
  styles: CSSProperties | Record<string, unknown>,
  { isBase = false }: { isBase?: boolean } = {},
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...styles };
  let changed = false;
  for (const prop of PADDING_PROPS) {
    const value = result[prop];
    if (typeof value === 'string' && /r?em\b/.test(value)) {
      result[prop] = emToPx(value);
      changed = true;
    }
  }
  if (
    (isBase || result.lineHeight !== undefined) &&
    result.lineHeight !== '120%'
  ) {
    result.lineHeight = '120%';
    changed = true;
  }
  return changed ? result : (styles as Record<string, unknown>);
}
