import {
  autoUpdate,
  flip,
  offset,
  shift,
  useFloating,
} from '@floating-ui/react-dom';
import { type Editor, Extension, type Range } from '@tiptap/core';
import { gitHubEmojis } from '@tiptap/extension-emoji';
import { PluginKey } from '@tiptap/pm/state';
import Suggestion from '@tiptap/suggestion';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

interface MenuItem {
  key: string;
  label: string;
  hint?: string;
  icon?: string;
}

interface MenuState {
  active: boolean;
  items: MenuItem[];
  rect: (() => DOMRect | null) | null;
  select: ((item: MenuItem) => void) | null;
  index: number;
}

function createStore() {
  let state: MenuState = {
    active: false,
    items: [],
    rect: null,
    select: null,
    index: 0,
  };
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(next: Partial<MenuState>) {
      state = { ...state, ...next };
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

type Store = ReturnType<typeof createStore>;

function suggestionExtension(
  name: string,
  char: string,
  store: Store,
  items: (query: string) => MenuItem[],
  insert: (editor: Editor, range: Range, item: MenuItem) => void,
) {
  return Extension.create({
    name,
    addProseMirrorPlugins() {
      return [
        Suggestion<MenuItem, MenuItem>({
          pluginKey: new PluginKey(name),
          editor: this.editor,
          char,
          items: ({ query }) => items(query),
          command: ({ editor, range, props }) => insert(editor, range, props),
          render: () => ({
            onStart: (props) =>
              store.set({
                active: true,
                items: props.items,
                rect: props.clientRect ?? null,
                select: props.command,
                index: 0,
              }),
            onUpdate: (props) =>
              store.set({
                items: props.items,
                rect: props.clientRect ?? null,
                select: props.command,
                index: 0,
              }),
            onKeyDown: ({ event }) => {
              const { items: current, index, select } = store.get();
              if (!current.length) return false;
              if (event.key === 'ArrowDown') {
                store.set({ index: (index + 1) % current.length });
                return true;
              }
              if (event.key === 'ArrowUp') {
                store.set({
                  index: (index - 1 + current.length) % current.length,
                });
                return true;
              }
              if (event.key === 'Enter' || event.key === 'Tab') {
                const item = current[index];
                if (item && select) select(item);
                return true;
              }
              if (event.key === 'Escape') {
                store.set({ active: false });
                return true;
              }
              return false;
            },
            onExit: () => store.set({ active: false, items: [] }),
          }),
        }),
      ];
    },
  });
}

function SuggestionMenu({ store, label }: { store: Store; label: string }) {
  const state = useSyncExternalStore(store.subscribe, store.get);
  const { refs, floatingStyles } = useFloating({
    open: state.active,
    placement: 'bottom-start',
    middleware: [offset(6), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  useEffect(() => {
    const rect = state.rect;
    if (!rect) return;
    let last = new DOMRect();
    refs.setReference({
      getBoundingClientRect: () => {
        last = rect() ?? last;
        return last;
      },
    });
  }, [state.rect, refs]);
  if (!state.active || state.items.length === 0) return null;
  return createPortal(
    <div
      ref={refs.setFloating}
      style={floatingStyles}
      className="lab-suggest"
      role="listbox"
      aria-label={label}
    >
      {state.items.map((item, index) => (
        <button
          key={item.key}
          type="button"
          role="option"
          aria-selected={index === state.index}
          className={index === state.index ? 'on' : ''}
          onMouseDown={(event) => event.preventDefault()}
          onMouseEnter={() => store.set({ index })}
          onClick={() => state.select?.(item)}
        >
          {item.icon ? (
            <span className="lab-suggest-icon">{item.icon}</span>
          ) : null}
          <span>{item.label}</span>
          {item.hint ? <small>{item.hint}</small> : null}
        </button>
      ))}
    </div>,
    document.body,
  );
}

export interface LabVariable {
  key: string;
  fallback: string;
  category: string;
}

export const LAB_VARIABLES: LabVariable[] = [
  { key: 'FIRST_NAME', fallback: 'there', category: 'Contact' },
  { key: 'LAST_NAME', fallback: '', category: 'Contact' },
  { key: 'EMAIL', fallback: '', category: 'Contact' },
  { key: 'COMPANY', fallback: '', category: 'Custom' },
  { key: 'RESEND_UNSUBSCRIBE_URL', fallback: '', category: 'System' },
];

const variableStore = createStore();

function variableItems(query: string): MenuItem[] {
  const search = query.replace(/[{}]/g, '').trim().toLowerCase();
  const matches = LAB_VARIABLES.filter((variable) =>
    variable.key.toLowerCase().includes(search),
  ).map((variable) => ({
    key: variable.key,
    label: variable.key,
    hint: variable.category,
  }));
  const exact = LAB_VARIABLES.some(
    (variable) => variable.key.toLowerCase() === search,
  );
  if (search && !exact && /^[\w.]+$/.test(search)) {
    matches.push({
      key: `new:${search}`,
      label: search.toUpperCase(),
      hint: 'New variable',
    });
  }
  return matches.slice(0, 8);
}

export const VariableSuggestion = suggestionExtension(
  'variableSuggestion',
  '{{',
  variableStore,
  variableItems,
  (editor, range, item) => {
    const key = item.key.startsWith('new:') ? item.label : item.key;
    const known = LAB_VARIABLES.find((variable) => variable.key === key);
    const end = editor.state.doc.textBetween(range.to, range.to + 3);
    const closing = /^\}+/.exec(end)?.[0].length ?? 0;
    editor
      .chain()
      .focus()
      .insertContentAt({ from: range.from, to: range.to + closing }, [
        {
          type: 'variable',
          attrs: { id: `{{{${key}}}}`, fallback: known?.fallback ?? '' },
        },
        { type: 'text', text: ' ' },
      ])
      .run();
  },
);

const emojiStore = createStore();
const emojiList = gitHubEmojis.filter((item) => item.emoji);

function emojiItems(query: string): MenuItem[] {
  const search = query.toLowerCase();
  if (!search) return [];
  return emojiList
    .filter((item) =>
      [item.name, ...item.shortcodes].some((code) => code.startsWith(search)),
    )
    .slice(0, 8)
    .map((item) => ({
      key: item.name,
      label: `:${item.shortcodes[0] ?? item.name}:`,
      icon: item.emoji,
    }));
}

export const EmojiSuggestion = suggestionExtension(
  'emojiSuggestion',
  ':',
  emojiStore,
  emojiItems,
  (editor, range, item) => {
    editor
      .chain()
      .focus()
      .insertContentAt(range, `${item.icon ?? ''}`)
      .run();
  },
);

export function SuggestionMenus() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return (
    <>
      <SuggestionMenu store={variableStore} label="Variables" />
      <SuggestionMenu store={emojiStore} label="Emoji" />
    </>
  );
}
