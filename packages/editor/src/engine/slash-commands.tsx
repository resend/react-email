import type { JSONContent } from '@tiptap/core';
import { GapCursor } from '@tiptap/pm/gapcursor';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import {
  BUTTON,
  DIVIDER,
  H1,
  H2,
  H3,
  TEXT,
} from '../ui/slash-command/commands';
import type { SlashCommandItem } from '../ui/slash-command/types';
import { htmlToJson } from './html';

// An empty <p> or heading imports as a container the cursor cannot enter.
const editable = (node: JSONContent): JSONContent => {
  const { tag, attributes } = node.attrs ?? {};
  if (node.type !== 'element' || node.content?.length) return node;
  const level = /^h([1-6])$/.exec(tag);
  if (level) {
    return { type: 'heading', attrs: { level: Number(level[1]), attributes } };
  }
  return tag === 'p' ? { type: 'paragraph', attrs: { tag, attributes } } : node;
};

// Each item inserts the markup its React Email component renders, so a new
// component needs a line here and nothing in the schema. Written out, since
// rendering it here would load react-dom/server with the editor.
const insert = (item: SlashCommandItem, markup: string): SlashCommandItem => ({
  ...item,
  command: ({ editor, range }) => {
    editor
      .chain()
      .focus()
      .deleteRange(range)
      .insertContent((htmlToJson(markup).content ?? []).map(editable))
      // A divider left selected would be replaced by the next keystroke.
      .command(({ tr }) => {
        const { selection } = tr;
        if (selection instanceof NodeSelection && selection.node.isBlock) {
          const $after = tr.doc.resolve(selection.to);
          tr.setSelection(
            $after.nodeAfter?.isTextblock
              ? TextSelection.create(tr.doc, selection.to + 1)
              : new GapCursor($after),
          );
        }
        return true;
      })
      .run();
  },
});

export const slashCommands: SlashCommandItem[] = [
  insert(
    TEXT,
    '<p style="font-size:14px;line-height:24px;margin-top:16px;margin-bottom:16px"></p>',
  ),
  insert(H1, '<h1></h1>'),
  insert(H2, '<h2></h2>'),
  insert(H3, '<h3></h3>'),
  insert(
    BUTTON,
    '<a href="#" style="line-height:100%;text-decoration:none;display:inline-block;max-width:100%;mso-padding-alt:0px" target="_blank"><span><!--[if mso]><i style="mso-font-width:0%;mso-text-raise:0px" hidden></i><![endif]--></span><span style="max-width:100%;display:inline-block;line-height:120%;mso-padding-alt:0px">Button</span><span><!--[if mso]><i style="mso-font-width:0%" hidden>&#8203;</i><![endif]--></span></a>',
  ),
  insert(
    DIVIDER,
    '<hr style="width:100%;border:none;border-color:transparent;border-top:1px solid #eaeaea"/>',
  ),
];
