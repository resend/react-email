import type { JSONContent } from '@tiptap/core';

export function readFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function pickImage(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      resolve(file ? await readFile(file) : null);
    });
    input.addEventListener('cancel', () => {
      const url = window.prompt('Or paste an image URL', 'https://');
      resolve(url && url !== 'https://' ? url : null);
    });
    input.click();
  });
}

const YOUTUBE_ID =
  /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/;
const X_POST = /^https?:\/\/(?:www\.)?(?:x|twitter)\.com\/\w+\/status\/\d+/;

export function youtubeThumbnail(url: string) {
  const id = YOUTUBE_ID.exec(url)?.[1];
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
}

function xPlaceholder(url: string) {
  const handle = /\.com\/(\w+)\//.exec(url)?.[1] ?? 'x';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="560" height="160"><rect width="560" height="160" rx="16" fill="#0f0f10"/><text x="32" y="64" fill="#fff" font-family="Helvetica,Arial" font-size="28" font-weight="700">𝕏  @${handle}</text><text x="32" y="108" fill="#a1a1aa" font-family="Helvetica,Arial" font-size="18">View the post on X</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function embedImage(
  kind: 'youtube' | 'twitter',
  url: string,
  width: number,
): JSONContent | null {
  if (kind === 'youtube') {
    const src = youtubeThumbnail(url);
    if (!src) return null;
    return {
      type: 'emailImage',
      attrs: {
        src,
        alt: 'YouTube video',
        href: url,
        width,
        embed: { kind, url },
      },
    };
  }
  if (!X_POST.test(url)) return null;
  return {
    type: 'emailImage',
    attrs: {
      src: xPlaceholder(url),
      alt: 'Post on X',
      href: url,
      width: Math.min(width, 560),
      embed: { kind, url },
    },
  };
}

export async function promptEmbed(kind: 'youtube' | 'twitter', width: number) {
  const url = window.prompt(
    kind === 'youtube' ? 'YouTube link' : 'Link to a post on X',
    'https://',
  );
  if (!url) return null;
  const image = embedImage(kind, url.trim(), width);
  if (!image) window.alert('That link is not supported.');
  return image;
}

export function embedFromPastedText(text: string, width: number) {
  const url = text.trim();
  if (/\s/.test(url)) return null;
  if (YOUTUBE_ID.test(url)) return embedImage('youtube', url, width);
  if (X_POST.test(url)) return embedImage('twitter', url, width);
  return null;
}
