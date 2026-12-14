import { useLayoutEffect, useRef } from 'react';
import type { SlashCommandItem, SlashCommandRenderProps } from './types';
import { updateScrollView } from './utils';

const CATEGORY_ORDER = ['Text', 'Media', 'Layout', 'Utility'];

interface IndexedItem {
  item: SlashCommandItem;
  index: number;
}

function groupByCategory(
  items: SlashCommandItem[],
): { category: string; items: IndexedItem[] }[] {
  const seen = new Map<string, IndexedItem[]>();

  items.forEach((item, index) => {
    const existing = seen.get(item.category);
    if (existing) {
      existing.push({ item, index });
    } else {
      seen.set(item.category, [{ item, index }]);
    }
  });

  const ordered: { category: string; items: IndexedItem[] }[] = [];
  for (const cat of CATEGORY_ORDER) {
    const group = seen.get(cat);
    if (group) {
      ordered.push({ category: cat, items: group });
      seen.delete(cat);
    }
  }
  for (const [category, group] of seen) {
    ordered.push({ category, items: group });
  }

  return ordered;
}

export function orderItemsByCategory(
  items: SlashCommandItem[],
): SlashCommandItem[] {
  return groupByCategory(items).flatMap((group) =>
    group.items.map(({ item }) => item),
  );
}

export function slashCommandOptionId(
  listId: string,
  index: number,
  item: SlashCommandItem,
) {
  return `${listId}-option-${index}-${encodeURIComponent(item.title)}`;
}

interface CommandItemProps {
  id: string;
  item: SlashCommandItem;
  selected: boolean;
  onSelect: () => void;
}

function CommandItem({ id, item, selected, onSelect }: CommandItemProps) {
  return (
    <button
      aria-selected={selected}
      data-re-slash-command-item=""
      data-selected={selected || undefined}
      id={id}
      onClick={onSelect}
      role="option"
      tabIndex={-1}
      type="button"
    >
      {item.icon}
      <span>{item.title}</span>
    </button>
  );
}

export function CommandList({
  id,
  items,
  query,
  selectedIndex,
  onSelect,
}: SlashCommandRenderProps & { id: string }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const selected = container.querySelector<HTMLElement>('[data-selected]');
    if (selected) {
      updateScrollView(container, selected);
    }
  }, [selectedIndex]);

  if (items.length === 0) {
    return (
      <div data-re-slash-command="">
        <div data-re-slash-command-empty="">No results</div>
      </div>
    );
  }

  const renderItem = ({ item, index }: IndexedItem) => {
    const optionId = slashCommandOptionId(id, index, item);
    return (
      <CommandItem
        id={optionId}
        item={item}
        key={optionId}
        onSelect={() => onSelect(index)}
        selected={index === selectedIndex}
      />
    );
  };

  const isFiltering = query.trim().length > 0;

  return (
    <div data-re-slash-command="">
      <div
        aria-label="Commands"
        data-re-slash-command-scroll=""
        id={id}
        ref={containerRef}
        role="listbox"
      >
        {isFiltering
          ? items.map((item, index) => renderItem({ item, index }))
          : groupByCategory(items).map((group) => (
              <div key={group.category}>
                <div aria-hidden="true" data-re-slash-command-category="">
                  {group.category}
                </div>
                {group.items.map(renderItem)}
              </div>
            ))}
      </div>
    </div>
  );
}
