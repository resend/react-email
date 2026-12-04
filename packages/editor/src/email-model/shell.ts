import type * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const templates = new Map<string, HTMLTemplateElement>();
const MAX_CACHE = 2000;

export const SLOT_ATTRIBUTE = 'data-pm-slot';

export interface Shell {
  dom: HTMLElement;
  contentDOM: HTMLElement | null;
}

function template(key: string, render: () => React.ReactElement) {
  let cached = templates.get(key);
  if (!cached) {
    cached = document.createElement('template');
    cached.innerHTML = renderToStaticMarkup(render());
    for (const hint of cached.content.querySelectorAll('link[rel="preload"]')) {
      hint.remove();
    }
    if (templates.size >= MAX_CACHE) {
      const oldest = templates.keys().next().value;
      if (oldest !== undefined) templates.delete(oldest);
    }
    templates.set(key, cached);
  }
  return cached;
}

/**
 * Renders a react-email component once per distinct set of props and clones
 * the result. The `<template data-pm-slot>` child marks where ProseMirror
 * puts the node's content; `<template>` survives the HTML parser inside
 * `<tr>` and `<tbody>`, where other markers would be moved out of the table.
 */
export function renderShell(
  key: string,
  render: () => React.ReactElement,
): Shell {
  const fragment = template(key, render).content.cloneNode(true) as
    | DocumentFragment
    | HTMLElement;
  const dom = (fragment as DocumentFragment).firstElementChild as HTMLElement;
  const slot = dom.querySelector(`template[${SLOT_ATTRIBUTE}]`);
  let contentDOM: HTMLElement | null = null;
  if (slot) {
    contentDOM = slot.parentElement;
    slot.remove();
  }
  return { dom, contentDOM };
}

function syncAttributes(target: Element, source: Element) {
  for (const { name } of Array.from(target.attributes)) {
    if (!source.hasAttribute(name)) target.removeAttribute(name);
  }
  for (const { name, value } of Array.from(source.attributes)) {
    if (target.getAttribute(name) !== value) target.setAttribute(name, value);
  }
}

/**
 * Updates an existing shell in place from a freshly rendered one with the
 * same structure, so changing a layout node's attributes never re-creates
 * the ProseMirror content below it. Returns false when the structure
 * differs, and the caller re-creates the view.
 */
export function patchShell(current: Shell, next: Shell): boolean {
  const walk = (a: Element, b: Element): boolean => {
    if (a.tagName !== b.tagName) return false;
    syncAttributes(a, b);
    if (a === current.contentDOM) return b === next.contentDOM;
    if (b === next.contentDOM) return false;
    const aChildren = a.children;
    const bChildren = b.children;
    if (aChildren.length !== bChildren.length) return false;
    for (let index = 0; index < aChildren.length; index++) {
      if (!walk(aChildren[index]!, bChildren[index]!)) return false;
    }
    return true;
  };
  return walk(current.dom, next.dom);
}
