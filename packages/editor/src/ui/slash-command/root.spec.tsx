import { act, cleanup, render } from '@testing-library/react';
import type { Editor } from '@tiptap/core';
import { EditorProvider, useCurrentEditor } from '@tiptap/react';
import { StarterKit } from '../../extensions';
import { defaultSlashCommands } from './commands';
import { SlashCommandRoot } from './root';
import { filterAndRankItems } from './search';
import type {
  SlashCommandItem,
  SlashCommandRenderProps,
  SlashCommandRootProps,
} from './types';

const image: SlashCommandItem = {
  title: 'Image',
  description: 'Insert an image',
  icon: null,
  category: 'Media',
  command: vi.fn(),
};

const items = [...defaultSlashCommands, image];

let editor: Editor | null = null;

function CaptureEditor() {
  editor = useCurrentEditor().editor;
  return null;
}

async function openMenu(
  props: SlashCommandRootProps,
  beforeOpen?: (editor: Editor) => void,
) {
  render(
    <EditorProvider extensions={[StarterKit]} immediatelyRender>
      <CaptureEditor />
      <SlashCommandRoot {...props} />
    </EditorProvider>,
  );
  await act(async () => {
    if (!editor!.isInitialized) {
      await new Promise((resolve) => editor!.on('create', resolve));
    }
    beforeOpen?.(editor!);
    editor!.commands.focus('end');
    editor!.commands.insertContent('/');
  });
}

function dom() {
  return editor!.view.dom;
}

async function press(key: string) {
  await act(async () => {
    editor!.view.dom.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    );
  });
}

function rows() {
  return [
    ...document.querySelectorAll<HTMLElement>('[data-re-slash-command-item]'),
  ];
}

function highlighted() {
  return document.querySelector('[data-selected]')?.textContent;
}

async function expectArrowKeysToFollowTheRows() {
  const drawn = rows().map((row) => row.textContent);
  expect(drawn.indexOf('Image')).toBe(drawn.indexOf('Code block') + 1);

  const visited = [highlighted()];
  for (let i = 1; i < drawn.length; i++) {
    await press('ArrowDown');
    visited.push(highlighted());
  }
  expect(visited).toEqual(drawn);
}

afterEach(() => {
  cleanup();
  editor = null;
  vi.mocked(image.command).mockClear();
});

describe('SlashCommandRoot', () => {
  it('moves the highlight down the rows in the order they are drawn', async () => {
    await openMenu({ items });

    await expectArrowKeysToFollowTheRows();
  });

  it('follows the drawn rows with a filterItems that does not sort', async () => {
    await openMenu({ items, filterItems: filterAndRankItems });

    await expectArrowKeysToFollowTheRows();
  });

  it('runs the highlighted item on Enter', async () => {
    await openMenu({ items, filterItems: filterAndRankItems });

    while (highlighted() !== 'Image') {
      await press('ArrowDown');
    }
    await press('Enter');

    expect(image.command).toHaveBeenCalledTimes(1);
  });

  it('does not fail when the anchor leaves the DOM while the menu is open', async () => {
    const rejections: unknown[] = [];
    const onRejection = (reason: unknown) => rejections.push(reason);
    process.on('unhandledRejection', onRejection);
    try {
      await openMenu({ items });

      // The suggestion plugin removes its decoration before the menu closes,
      // so its clientRect() returns null while floating-ui re-measures.
      const dom = editor!.view.dom;
      const querySelector = dom.querySelector.bind(dom);
      vi.spyOn(dom, 'querySelector').mockImplementation((selector: string) =>
        selector.startsWith('[data-decoration-id')
          ? null
          : querySelector(selector),
      );
      await act(async () => {
        window.dispatchEvent(new Event('resize'));
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(rejections).toEqual([]);
    } finally {
      process.off('unhandledRejection', onRejection);
    }
  });

  it('exposes the menu as a listbox of options', async () => {
    await openMenu({ items });

    const listbox = document.querySelector('[role="listbox"]');
    expect(listbox?.getAttribute('aria-label')).toBe('Commands');
    const options = [...document.querySelectorAll('[role="option"]')];
    expect(options).toHaveLength(rows().length);
    expect(
      options.filter(
        (option) => option.getAttribute('aria-selected') === 'true',
      ),
    ).toHaveLength(1);
  });

  it('points the editor at the highlighted option', async () => {
    await openMenu({ items });

    const activeOption = () =>
      document.getElementById(
        dom().getAttribute('aria-activedescendant') ?? '',
      );

    expect(activeOption()?.textContent).toBe(highlighted());
    expect(dom().getAttribute('aria-controls')).toBe(
      document.querySelector('[role="listbox"]')?.id,
    );

    await press('ArrowDown');
    expect(activeOption()?.textContent).toBe(highlighted());
    expect(activeOption()?.getAttribute('aria-selected')).toBe('true');

    await press('ArrowUp');
    await press('ArrowUp');
    expect(activeOption()?.textContent).toBe(highlighted());
  });

  it('removes the editor attributes when the menu closes', async () => {
    await openMenu({ items });
    expect(dom().hasAttribute('aria-activedescendant')).toBe(true);

    await press('Escape');

    expect(dom().hasAttribute('aria-activedescendant')).toBe(false);
    expect(dom().hasAttribute('aria-controls')).toBe(false);
  });

  it('restores the attributes the editor had before the menu opened', async () => {
    await openMenu({ items }, (e) => {
      e.view.dom.setAttribute('aria-controls', 'before-list');
      e.view.dom.setAttribute('aria-activedescendant', 'before-option');
    });
    expect(dom().getAttribute('aria-controls')).not.toBe('before-list');

    await press('Escape');

    expect(dom().getAttribute('aria-controls')).toBe('before-list');
    expect(dom().getAttribute('aria-activedescendant')).toBe('before-option');
  });

  it('only updates aria-activedescendant while arrowing through the menu', async () => {
    await openMenu({ items });
    const changed: (string | null)[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) changed.push(record.attributeName);
    });
    observer.observe(editor!.view.dom, { attributes: true });

    await press('ArrowDown');
    await press('ArrowDown');
    await press('ArrowUp');
    await act(async () => {});
    observer.disconnect();

    expect(changed.length).toBeGreaterThan(0);
    expect(new Set(changed)).toEqual(new Set(['aria-activedescendant']));
  });

  it('changes aria-activedescendant when filtering swaps the item at the same position', async () => {
    await openMenu({ items });
    const before = dom().getAttribute('aria-activedescendant');
    expect(highlighted()).toBe('Text');

    await act(async () => {
      editor!.commands.insertContent('ima');
    });

    expect(highlighted()).toBe('Image');
    const after = dom().getAttribute('aria-activedescendant');
    expect(after).not.toBe(before);
    expect(document.getElementById(after ?? '')?.textContent).toBe('Image');
  });

  it('gives commands that share a title distinct ids and follows each of them', async () => {
    const divider = (category: string): SlashCommandItem => ({
      title: 'Divider',
      description: 'Insert a divider',
      icon: null,
      category,
      command: vi.fn(),
    });
    await openMenu({
      items: [divider('Layout'), divider('Custom'), { ...image }],
    });

    const optionIds = rows().map((row) => row.id);
    expect(new Set(optionIds).size).toBe(optionIds.length);

    const visited: string[] = [];
    for (let i = 0; i < optionIds.length; i++) {
      const active = document.getElementById(
        dom().getAttribute('aria-activedescendant') ?? '',
      );
      expect(active?.getAttribute('aria-selected')).toBe('true');
      visited.push(active!.id);
      await press('ArrowDown');
    }
    expect(visited).toEqual(optionIds);
  });

  it('stops pointing at an option once the filter leaves no results', async () => {
    await openMenu({ items });
    expect(dom().hasAttribute('aria-activedescendant')).toBe(true);

    await act(async () => {
      editor!.commands.insertContent('zzzzzz');
    });

    expect(document.querySelector('[role="option"]')).toBeNull();
    expect(dom().hasAttribute('aria-activedescendant')).toBe(false);
    expect(dom().hasAttribute('aria-controls')).toBe(false);

    await act(async () => {
      editor!.commands.deleteRange({
        from: editor!.state.selection.from - 6,
        to: editor!.state.selection.from,
      });
    });

    const id = dom().getAttribute('aria-activedescendant');
    expect(document.getElementById(id ?? '')).not.toBeNull();
  });

  it('gives a custom renderer the items in array order', async () => {
    const children = vi.fn((_props: SlashCommandRenderProps) => null);
    await openMenu({ items, children });

    const received = children.mock.lastCall?.[0].items.map(
      (item) => item.title,
    );
    expect(received).toEqual(items.map((item) => item.title));
  });
});
