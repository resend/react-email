import { type Editor, Extension } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { BLOCKS, type BlockCategory, blockById } from './blocks';
import { LAB_VARIABLES } from './suggestions';

export const BLOCK_MIME = 'application/x-email-block';
export const VARIABLE_MIME = 'application/x-email-variable';

const GROUPS: { label: string; categories: BlockCategory[] }[] = [
  { label: 'Text', categories: ['Text'] },
  { label: 'Media', categories: ['Media'] },
  { label: 'Components', categories: ['Components', 'Layout', 'Data'] },
];

export const PaletteDrop = Extension.create({
  name: 'paletteDrop',
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      new Plugin({
        key: new PluginKey('paletteDrop'),
        props: {
          handleDrop(view, event) {
            const data = event.dataTransfer;
            const blockId = data?.getData(BLOCK_MIME);
            const variable = data?.getData(VARIABLE_MIME);
            if (!blockId && !variable) return false;
            const coords = view.posAtCoords({
              left: event.clientX,
              top: event.clientY,
            });
            if (!coords) return false;
            event.preventDefault();
            const $pos = view.state.doc.resolve(coords.pos);
            view.dispatch(view.state.tr.setSelection(TextSelection.near($pos)));
            if (variable) {
              editor
                .chain()
                .focus()
                .insertContent({
                  type: 'variable',
                  attrs: { id: `{{{${variable}}}}`, fallback: '' },
                })
                .run();
              return true;
            }
            const block = blockById.get(blockId!);
            if (block) void block.run(editor);
            return true;
          },
        },
      }),
    ];
  },
});

export function ToolPalette({ editor }: { editor: Editor }) {
  return (
    <nav className="lab-palette" aria-label="Insert">
      {GROUPS.map((group) => (
        <section key={group.label}>
          <h4>{group.label}</h4>
          {BLOCKS.filter(
            (block) =>
              group.categories.includes(block.category) &&
              block.id !== 'variable',
          ).map((block) => (
            <button
              key={block.id}
              type="button"
              draggable
              title={block.description}
              onMouseDown={(event) => event.preventDefault()}
              onDragStart={(event) => {
                event.dataTransfer.setData(BLOCK_MIME, block.id);
                event.dataTransfer.setData('text/plain', block.title);
                event.dataTransfer.effectAllowed = 'copy';
              }}
              onClick={() => void block.run(editor)}
            >
              <span className="lab-palette-icon">{block.icon}</span>
              {block.title}
            </button>
          ))}
        </section>
      ))}
      <section>
        <h4>Variables</h4>
        {LAB_VARIABLES.map((variable) => (
          <button
            key={variable.key}
            type="button"
            draggable
            className="lab-palette-variable"
            onMouseDown={(event) => event.preventDefault()}
            onDragStart={(event) => {
              event.dataTransfer.setData(VARIABLE_MIME, variable.key);
              event.dataTransfer.setData('text/plain', variable.key);
            }}
            onClick={() =>
              editor
                .chain()
                .focus()
                .insertContent({
                  type: 'variable',
                  attrs: {
                    id: `{{{${variable.key}}}}`,
                    fallback: variable.fallback,
                  },
                })
                .run()
            }
          >
            {variable.key}
          </button>
        ))}
      </section>
    </nav>
  );
}
