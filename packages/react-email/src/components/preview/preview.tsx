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

/**
 * Truncates to at most `maxLength` UTF-16 code units without splitting a grapheme,
 * so emoji, flags and ZWJ / skin-tone sequences are never cut in half.
 */
export function truncatePreview(text: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text;
  }

  // Prefer grapheme boundaries. Intl.Segmenter can be missing or incomplete in
  // runtimes with reduced ICU data, in which case code points still keep
  // surrogate pairs together.
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    try {
      const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
      let result = '';
      for (const { segment } of segmenter.segment(text)) {
        if (result.length + segment.length > maxLength) {
          break;
        }
        result += segment;
      }
      return result;
    } catch {
      // fall through to the code point fallback
    }
  }

  let result = '';
  for (const codePoint of text) {
    if (result.length + codePoint.length > maxLength) {
      break;
    }
    result += codePoint;
  }
  return result;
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
