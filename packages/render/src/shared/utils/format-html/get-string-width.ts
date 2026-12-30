import { UnsupportedHtmlError } from './parse';

const nonAscii = /[^\x20-\x7F]/;
const emoji = /\p{Emoji}/u;
const emojiSequencePart =
  /[\u20E3\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}]/u;
const narrowEmoji =
  /[\xA9\xAE\u203C\u2049\u2122\u2139\u2194-\u2199\u21A9\u21AA\u2328\u23CF\u23F1\u23F2\u23F8-\u23FA\u25AA\u25AB\u25B6\u25C0\u25FB\u25FC\u2600-\u2604\u260E\u2611\u2618\u261D\u2620\u2622\u2623\u2626\u262A\u262E\u262F\u2638-\u263A\u2640\u2642\u265F\u2660\u2663\u2665\u2666\u2668\u267B\u267E\u2692\u2694-\u2697\u2699\u269B\u269C\u26A0\u26A7\u26B0\u26B1\u26C8\u26CF\u26D1\u26D3\u26E9\u26F1\u26F7-\u26F9\u2702\u2708\u2709\u270C\u270D\u270F\u2712\u2714\u2716\u271D\u2721\u2733\u2734\u2744\u2747\u2763\u2764\u27A1\u2934\u2935\u2B05-\u2B07]/;
const wide =
  /[\u1100-\u115F\u2329\u232A\u2630-\u2637\u268A-\u268F\u2E80-\u2E99\u2E9B-\u2EF3\u2F00-\u2FD5\u2FF0-\u303E\u3041-\u3096\u3099-\u30FF\u3105-\u312F\u3131-\u318E\u3190-\u31E5\u31EF-\u321E\u3220-\u3247\u3250-\uA48C\uA490-\uA4C6\uA960-\uA97C\uAC00-\uD7A3\uF900-\uFAFF\uFE10-\uFE19\uFE30-\uFE52\uFE54-\uFE66\uFE68-\uFE6B\uFF01-\uFF60\uFFE0-\uFFE6\u{20000}-\u{2FFFD}\u{30000}-\u{3FFFD}]/u;

const emojiBeforeJoiner = /\p{Emoji}\uFE0F?\u200D/u;

const qualifiedEmojiSource = '\\p{RGI_Emoji}';
let qualifiedEmoji: RegExp | null | undefined;

function getQualifiedEmojiPattern() {
  if (qualifiedEmoji === undefined) {
    try {
      qualifiedEmoji = new RegExp(qualifiedEmojiSource, 'gv');
    } catch {
      qualifiedEmoji = null;
    }
  }
  return qualifiedEmoji;
}

function hasEmojiSequence(text: string) {
  return emojiSequencePart.test(text) || emojiBeforeJoiner.test(text);
}

function replaceEmojiSequences(text: string) {
  const pattern = getQualifiedEmojiPattern();
  const replaced = pattern ? text.replace(pattern, '😀') : text;
  if (hasEmojiSequence(replaced)) {
    throw new UnsupportedHtmlError();
  }
  return replaced;
}

export function getStringWidth(text: string) {
  if (!nonAscii.test(text)) {
    return text.length;
  }

  const characters = Array.from(
    hasEmojiSequence(text) ? replaceEmojiSequences(text) : text,
  );
  let width = 0;
  for (let i = 0; i < characters.length; i++) {
    const character = characters[i];
    const codePoint = character.codePointAt(0)!;
    if (codePoint >= 0x80 && emoji.test(character)) {
      const isQualified = characters[i + 1] === '\uFE0F';
      width += !isQualified && narrowEmoji.test(character) ? 1 : 2;
      continue;
    }
    if (
      codePoint <= 0x1f ||
      (codePoint >= 0x7f && codePoint <= 0x9f) ||
      (codePoint >= 0x300 && codePoint <= 0x36f) ||
      (codePoint >= 0xfe00 && codePoint <= 0xfe0f)
    ) {
      continue;
    }
    if (wide.test(character)) {
      width += 2;
      continue;
    }
    if (codePoint > 0xffff && !(codePoint >= 0x1d400 && codePoint <= 0x1d7ff)) {
      throw new UnsupportedHtmlError();
    }
    width += 1;
  }
  return width;
}
