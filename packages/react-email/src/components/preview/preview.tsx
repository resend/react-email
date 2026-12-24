import * as React from 'react';
import { markAsElement } from '../element-marker.js';

export type PreviewProps = Readonly<
  React.ComponentPropsWithoutRef<'div'> & {
    /**
     * @default true
     */
    useTitleTag?: boolean;
    children: string | string[];
  }
>;

const PREVIEW_MAX_LENGTH = 200;

const ZERO_WIDTH_JOINER = 0x200d;

const isRegionalIndicator = (codePoint: number): boolean =>
  codePoint >= 0x1f1e6 && codePoint <= 0x1f1ff;

const isCombiningMark = (codePoint: number): boolean =>
  /\p{M}/u.test(String.fromCodePoint(codePoint));

const isVariationSelector = (codePoint: number): boolean =>
  (codePoint >= 0xfe00 && codePoint <= 0xfe0f) ||
  (codePoint >= 0xe0100 && codePoint <= 0xe01ef);

const isEmojiModifier = (codePoint: number): boolean =>
  codePoint >= 0x1f3fb && codePoint <= 0x1f3ff;

const isTagCharacter = (codePoint: number): boolean =>
  codePoint >= 0xe0020 && codePoint <= 0xe007f;

const codePointLength = (codePoint: number): number =>
  codePoint > 0xffff ? 2 : 1;

/**
 * Returns the UTF-16 end index of the grapheme cluster starting at `start`.
 * Handles the cluster shapes that matter for preview text: surrogate pairs,
 * regional-indicator flags, combining marks / keycaps, variation selectors,
 * skin-tone modifiers, tag sequences and ZWJ sequences.
 */
function nextGraphemeBoundary(text: string, start: number): number {
  const codePoint = text.codePointAt(start) ?? 0;
  let end = start + codePointLength(codePoint);

  if (isRegionalIndicator(codePoint)) {
    const next = text.codePointAt(end);
    if (next !== undefined && isRegionalIndicator(next)) {
      end += codePointLength(next);
    }
    return end;
  }

  while (end < text.length) {
    const next = text.codePointAt(end) ?? 0;
    const nextLength = codePointLength(next);

    if (
      isCombiningMark(next) ||
      isVariationSelector(next) ||
      isEmojiModifier(next) ||
      isTagCharacter(next)
    ) {
      end += nextLength;
      continue;
    }

    if (next === ZERO_WIDTH_JOINER) {
      end += nextLength;
      const joined = text.codePointAt(end);
      if (joined !== undefined) {
        end += codePointLength(joined);
      }
      continue;
    }

    break;
  }

  return end;
}

/**
 * Truncates to at most `maxLength` UTF-16 code units without splitting a grapheme,
 * so emoji, flags and ZWJ / skin-tone sequences are never cut in half.
 *
 * `Intl.Segmenter` is deliberately not used: in runtimes built with reduced ICU
 * data it can crash the process instead of throwing, so a `try/catch` fallback
 * would never run.
 */
export function truncatePreview(text: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text;
  }

  let end = 0;
  while (end < text.length) {
    const next = nextGraphemeBoundary(text, end);
    if (next > maxLength) {
      break;
    }
    end = next;
  }

  return text.slice(0, end);
}

export const Preview = React.forwardRef<HTMLDivElement, PreviewProps>(
  ({ children = '', useTitleTag = true, ...props }, ref) => {
    const text = truncatePreview(
      Array.isArray(children) ? children.join('') : children,
      PREVIEW_MAX_LENGTH,
    );

    return (
      <>
        {useTitleTag ? <title>{text}</title> : null}
        <div
          style={{
            display: 'none',
            overflow: 'hidden',
            lineHeight: '1px',
            opacity: 0,
            maxHeight: 0,
            maxWidth: 0,
          }}
          data-skip-in-text={true}
          {...props}
          ref={ref}
        >
          {text}
          {renderWhiteSpace(text)}
        </div>
      </>
    );
  },
);

Preview.displayName = 'Preview';
markAsElement(Preview);

// Spam filters such as rspamd ignore these as preview padding, but count the
// direction marks U+200E and U+200F as hidden text, so those are left out.
const whiteSpaceCodes = '\xa0\u200C\u200B\u200D\uFEFF';
export const renderWhiteSpace = (text: string) => {
  if (text.length >= PREVIEW_MAX_LENGTH) {
    return null;
  }

  return <div>{whiteSpaceCodes.repeat(PREVIEW_MAX_LENGTH - text.length)}</div>;
};
