import type { JSONContent } from '@tiptap/core';
import cart from '../src/email-model/__fixtures__/cart-legacy.json';

const LOCAL_ASSETS = 'http://localhost:3000/editor-lab/';

export function localizeAssets<T>(doc: T): T {
  return JSON.parse(
    JSON.stringify(doc).replaceAll(
      LOCAL_ASSETS,
      `${window.location.origin}/editor-lab/`,
    ),
  );
}

export function cartDocument(): JSONContent {
  return localizeAssets(cart as JSONContent);
}

/** Repeats the cart's product rows until the JSON reaches `targetBytes`. */
export function largeDocument(targetBytes = 843 * 1024): JSONContent {
  const doc = cartDocument();
  const container = doc.content!.find((node) => node.type === 'container')!;
  const rows = container.content!.filter((node) => node.type === 'twoColumns');
  const tail = container.content!.slice(-1);
  const head = container.content!.filter(
    (node) => node.type !== 'twoColumns' && node !== tail[0],
  );
  const body: JSONContent[] = [...head];
  let index = 0;
  while (
    JSON.stringify(doc).length + JSON.stringify(body).length <
    targetBytes
  ) {
    const row = JSON.parse(JSON.stringify(rows[index % rows.length]));
    const heading = row.content[1].content[0].content[0];
    heading.text = `${heading.text} ${index + 1}`;
    body.push(row);
    index++;
  }
  container.content = [...body, ...tail];
  return doc;
}

/** A doc whose content sits under `depth` nested sections, like the
 * deeply nested table imports that hit the nesting limit today. */
export function deepDocument(depth = 1001): JSONContent {
  const doc = cartDocument();
  let inner: JSONContent = {
    type: 'paragraph',
    content: [{ type: 'text', text: `Text at depth ${depth}` }],
  };
  for (let level = 0; level < depth; level++) {
    inner = { type: 'section', attrs: { style: '' }, content: [inner] };
  }
  const container = doc.content!.find((node) => node.type === 'container')!;
  container.content = [...container.content!, inner];
  return doc;
}

export const FIXTURES = {
  cart: cartDocument,
  large: () => largeDocument(),
  deep: () => deepDocument(),
  blank: (): JSONContent => ({ type: 'doc', content: [{ type: 'paragraph' }] }),
} as const;

export type FixtureName = keyof typeof FIXTURES;
