import type { Editor } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

function locate(editor: Editor) {
  const { $from } = editor.state.selection;
  let table = -1;
  let row = -1;
  let cell = -1;
  for (let depth = $from.depth; depth > 0; depth--) {
    const name = $from.node(depth).type.name;
    if (name === 'emailTableCell') cell = $from.index(depth - 1);
    if (name === 'emailTableRow') row = $from.index(depth - 1);
    if (name === 'emailTable') {
      table = $from.before(depth);
      break;
    }
  }
  if (table < 0) return null;
  return {
    pos: table,
    node: editor.state.doc.nodeAt(table)!,
    row: Math.max(row, 0),
    cell: Math.max(cell, 0),
  };
}

function replaceTable(
  editor: Editor,
  build: (
    node: ProseMirrorNode,
    row: number,
    cell: number,
  ) => ProseMirrorNode[][] | null,
) {
  const found = locate(editor);
  if (!found) return;
  const { schema } = editor.state;
  const grid = build(found.node, found.row, found.cell);
  if (!grid || grid.length === 0 || grid.some((row) => row.length === 0))
    return;
  const table = found.node.type.create(
    found.node.attrs,
    grid.map((cells) => schema.nodes.emailTableRow!.create(null, cells)),
  );
  editor
    .chain()
    .focus()
    .command(({ tr }) => {
      tr.replaceWith(found.pos, found.pos + found.node.nodeSize, table);
      return true;
    })
    .run();
}

const cells = (node: ProseMirrorNode) => {
  const grid: ProseMirrorNode[][] = [];
  node.forEach((row) => {
    const list: ProseMirrorNode[] = [];
    row.forEach((cell) => {
      list.push(cell);
    });
    grid.push(list);
  });
  return grid;
};

export function tableCommands(editor: Editor) {
  const empty = () =>
    editor.schema.nodes.emailTableCell!.create(
      null,
      editor.schema.nodes.paragraph!.create(),
    );
  return {
    addRowAfter: () =>
      replaceTable(editor, (node, row) => {
        const grid = cells(node);
        if (grid.length >= 50) return null;
        grid.splice(
          row + 1,
          0,
          grid[row]!.map(() => empty()),
        );
        return grid;
      }),
    addColumnAfter: () =>
      replaceTable(editor, (node, _row, cell) => {
        const grid = cells(node);
        if ((grid[0]?.length ?? 0) >= 8) return null;
        for (const list of grid) list.splice(cell + 1, 0, empty());
        return grid;
      }),
    deleteRow: () =>
      replaceTable(editor, (node, row) => {
        const grid = cells(node);
        grid.splice(row, 1);
        return grid;
      }),
    deleteColumn: () =>
      replaceTable(editor, (node, _row, cell) => {
        const grid = cells(node);
        for (const list of grid) list.splice(cell, 1);
        return grid;
      }),
  };
}
