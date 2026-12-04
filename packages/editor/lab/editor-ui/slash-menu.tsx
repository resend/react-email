import type { Editor } from '@tiptap/core';
import { SlashCommand } from '../../src/ui/slash-command';
import { filterAndRankItems } from '../../src/ui/slash-command/search';
import type { SlashCommandItem } from '../../src/ui/slash-command/types';
import { BLOCKS } from './blocks';

const ITEMS: SlashCommandItem[] = BLOCKS.map((block) => ({
  title: block.title,
  description: block.description,
  searchTerms: block.searchTerms,
  icon: block.icon,
  category: block.category,
  command: ({ editor, range }) => void block.run(editor, range),
}));

function inside(editor: Editor, type: string) {
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name === type) return true;
  }
  return false;
}

function filterItems(items: SlashCommandItem[], query: string, editor: Editor) {
  const inColumn = inside(editor, 'emailColumn');
  const inCell = inside(editor, 'emailTableCell');
  const allowed = items.filter((item) => {
    if (inCell) return item.category === 'Text' || item.title === 'Variable';
    if (inColumn && item.category === 'Layout') return false;
    return true;
  });
  return filterAndRankItems(allowed, query);
}

export function LabSlashMenu() {
  return <SlashCommand items={ITEMS} filterItems={filterItems} />;
}
