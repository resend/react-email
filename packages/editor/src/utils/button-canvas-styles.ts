import type { CSSProperties } from 'react';

const EMAIL_EM_PX = 16;
const BUTTON_TEXT_LINE_HEIGHT = 1.2;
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

function textLineHeight(value: unknown): string | undefined {
  const match = /^([\d.]+)(%?)$/.exec(String(value ?? '').trim());
  if (!match) {
    return undefined;
  }
  const ratio = Number.parseFloat(match[1]) / (match[2] ? 100 : 1);
  return ratio < BUTTON_TEXT_LINE_HEIGHT ? '120%' : undefined;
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
  if (isBase && result.lineHeight === undefined) {
    result.lineHeight = '120%';
    changed = true;
  } else if (result.lineHeight !== undefined) {
    const lineHeight = textLineHeight(result.lineHeight);
    if (lineHeight) {
      result.lineHeight = lineHeight;
      changed = true;
    }
  }
  return changed ? result : (styles as Record<string, unknown>);
}

export function getButtonTextLineHeight(
  lineHeight: unknown,
  fontSize: unknown,
): string | undefined {
  const value = String(lineHeight ?? '').trim();
  const match = /^([\d.]+)(%|px)?$/.exec(value);
  if (!match) {
    return undefined;
  }
  const amount = Number.parseFloat(match[1]);
  if (match[2] === 'px') {
    const size = /^([\d.]+)px$/.exec(String(fontSize ?? '').trim());
    const base = size ? Number.parseFloat(size[1]) : EMAIL_EM_PX;
    return amount > base * BUTTON_TEXT_LINE_HEIGHT ? value : undefined;
  }
  const ratio = match[2] === '%' ? amount / 100 : amount;
  return ratio > BUTTON_TEXT_LINE_HEIGHT ? value : undefined;
}
