import { Editor, type JSONContent } from '@tiptap/core';
import { renderToStaticMarkup } from 'react-dom/server';
import cart from './__fixtures__/cart-legacy.json';
import { CanvasMarkers } from './components';
import {
  convertLegacyDocument,
  EmailDocumentComponent,
  EmailModelKit,
} from './index';

const cartDoc = () => convertLegacyDocument(cart as JSONContent);

function createEditor(content: JSONContent) {
  const element = document.createElement('div');
  element.style.width = '800px';
  document.body.appendChild(element);
  return new Editor({ element, extensions: [EmailModelKit], content });
}

function sentDocument(doc: JSONContent) {
  const html = renderToStaticMarkup(
    <CanvasMarkers.Provider value={true}>
      <EmailDocumentComponent doc={doc} />
    </CanvasMarkers.Provider>,
  );
  return new DOMParser().parseFromString(html, 'text/html');
}

function shellAttributes(root: Element) {
  return Array.from(root.querySelectorAll('table, td'))
    .filter((el) => !el.closest('[data-email="image"]'))
    .map((el) =>
      ['width', 'align', 'valign', 'style']
        .map((name) => el.getAttribute(name))
        .join('|'),
    );
}

function findPos(editor: Editor, type: string, index = 0) {
  const found: number[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === type) found.push(pos);
  });
  return found[index]!;
}

describe('canvas', () => {
  it('draws layout blocks with the same markup the email uses, apart from the canvas markers', () => {
    const doc = cartDoc();
    const editor = createEditor(doc);
    const sent = sentDocument(doc);
    for (const selector of [
      '[data-email="container"]',
      '[data-email="section"]',
      '[data-email="row"]',
    ]) {
      const canvas = editor.view.dom.querySelector(selector)!;
      const email = sent.querySelector(selector)!;
      expect(canvas.getAttribute('style')).toBe(email.getAttribute('style'));
    }
    expect(
      shellAttributes(editor.view.dom.querySelector('[data-email="row"]')!),
    ).toEqual(shellAttributes(sent.querySelector('[data-email="row"]')!));
    editor.destroy();
  });

  it('lays out the cart rows at the typed widths on the canvas', () => {
    const editor = createEditor(cartDoc());
    const columns = Array.from(
      editor.view.dom.querySelectorAll('td[data-id="__react-email-column"]'),
    ).slice(0, 2);
    expect(columns.map((td) => td.getBoundingClientRect().width)).toEqual([
      214, 300,
    ]);
    const container = editor.view.dom.querySelector(
      '[data-email="container"]',
    )!;
    expect(container.getBoundingClientRect().width).toBe(640);
    editor.destroy();
  });

  it('patches a column in place when its width changes, keeping its content', () => {
    const editor = createEditor(cartDoc());
    const pos = findPos(editor, 'emailColumn', 1);
    const before = editor.view.nodeDOM(pos) as HTMLElement;
    const heading = before.querySelector('h3');
    editor.commands.setEmailNodeAttrs(pos, { width: 320 });
    const after = editor.view.nodeDOM(pos) as HTMLElement;
    expect(after).toBe(before);
    expect(after.getAttribute('width')).toBe('320');
    expect(after.querySelector('h3')).toBe(heading);
    const row = after.closest('[data-email="row"]')!;
    expect(row.getAttribute('width')).toBe('534');
    editor.destroy();
  });

  it('re-styles every heading when the theme changes, without re-creating them', () => {
    const editor = createEditor(cartDoc());
    const heading = editor.view.dom.querySelector('h3')!;
    editor.commands.setEmailNodeAttrs(0, { headingWeight: 700 });
    expect(editor.view.dom.querySelector('h3')).toBe(heading);
    expect(getComputedStyle(heading).fontWeight).toBe('700');
    editor.destroy();
  });
});
