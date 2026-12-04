import type { Editor } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { NodeSelection } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import { useState } from 'react';
import type { FontFace } from '../src/email-model';

type Field =
  | { key: string; label: string; kind: 'number'; nullable?: boolean }
  | { key: string; label: string; kind: 'text' | 'color' | 'textarea' }
  | { key: string; label: string; kind: 'select'; options: string[] };

const BOX: Field[] = [
  { key: 'paddingTop', label: 'Padding top', kind: 'number' },
  { key: 'paddingRight', label: 'Padding right', kind: 'number' },
  { key: 'paddingBottom', label: 'Padding bottom', kind: 'number' },
  { key: 'paddingLeft', label: 'Padding left', kind: 'number' },
];
const ALIGN = ['left', 'center', 'right'];
const TEXT: Field[] = [
  { key: 'fontSize', label: 'Font size', kind: 'number', nullable: true },
  { key: 'lineHeight', label: 'Line height %', kind: 'number', nullable: true },
  {
    key: 'letterSpacing',
    label: 'Letter spacing',
    kind: 'number',
    nullable: true,
  },
  { key: 'color', label: 'Color', kind: 'color' },
  { key: 'align', label: 'Align', kind: 'select', options: ['', ...ALIGN] },
  ...BOX,
];

const FIELDS: Record<string, Field[]> = {
  emailBody: [
    { key: 'width', label: 'Width', kind: 'number' },
    { key: 'align', label: 'Align', kind: 'select', options: ALIGN },
    { key: 'backgroundColor', label: 'Background', kind: 'color' },
    {
      key: 'contentBackgroundColor',
      label: 'Content background',
      kind: 'color',
    },
    { key: 'borderRadius', label: 'Radius', kind: 'number' },
    ...BOX,
    { key: 'fontFamily', label: 'Font family', kind: 'text' },
    { key: 'headingFontFamily', label: 'Heading font family', kind: 'text' },
    { key: 'textColor', label: 'Text color', kind: 'color' },
    { key: 'fontSize', label: 'Font size', kind: 'number' },
    { key: 'lineHeight', label: 'Line height %', kind: 'number' },
    { key: 'headingColor', label: 'Heading color', kind: 'color' },
    { key: 'headingWeight', label: 'Heading weight', kind: 'number' },
    {
      key: 'headingLineHeight',
      label: 'Heading line height %',
      kind: 'number',
    },
    { key: 'h1Size', label: 'H1 size', kind: 'number' },
    { key: 'h2Size', label: 'H2 size', kind: 'number' },
    { key: 'h3Size', label: 'H3 size', kind: 'number' },
    { key: 'linkColor', label: 'Link color', kind: 'color' },
    { key: 'buttonBackgroundColor', label: 'Button background', kind: 'color' },
    { key: 'buttonColor', label: 'Button text', kind: 'color' },
    { key: 'buttonRadius', label: 'Button radius', kind: 'number' },
    { key: 'buttonPaddingX', label: 'Button padding x', kind: 'number' },
    { key: 'buttonPaddingY', label: 'Button padding y', kind: 'number' },
    { key: 'imageRadius', label: 'Image radius', kind: 'number' },
    { key: 'customCss', label: 'Global CSS', kind: 'textarea' },
  ],
  emailSection: [
    { key: 'backgroundColor', label: 'Background', kind: 'color' },
    { key: 'borderRadius', label: 'Radius', kind: 'number' },
    {
      key: 'align',
      label: 'Text align',
      kind: 'select',
      options: ['', ...ALIGN],
    },
    ...BOX,
  ],
  emailRow: [
    { key: 'align', label: 'Align', kind: 'select', options: ALIGN },
    ...BOX,
  ],
  emailColumn: [
    { key: 'width', label: 'Width', kind: 'number', nullable: true },
    {
      key: 'verticalAlign',
      label: 'Vertical align',
      kind: 'select',
      options: ['top', 'middle', 'bottom'],
    },
    { key: 'backgroundColor', label: 'Background', kind: 'color' },
    { key: 'color', label: 'Text color', kind: 'color' },
    ...BOX,
  ],
  paragraph: TEXT,
  heading: [
    { key: 'level', label: 'Level', kind: 'select', options: ['1', '2', '3'] },
    ...TEXT,
  ],
  emailImage: [
    { key: 'src', label: 'Source URL', kind: 'text' },
    { key: 'alt', label: 'Alt text', kind: 'text' },
    { key: 'href', label: 'Link', kind: 'text' },
    { key: 'width', label: 'Width', kind: 'number', nullable: true },
    { key: 'height', label: 'Height', kind: 'number', nullable: true },
    { key: 'align', label: 'Align', kind: 'select', options: ALIGN },
    { key: 'borderRadius', label: 'Radius', kind: 'number', nullable: true },
    ...BOX,
  ],
  emailButton: [
    { key: 'href', label: 'Link', kind: 'text' },
    { key: 'align', label: 'Align', kind: 'select', options: ALIGN },
    { key: 'backgroundColor', label: 'Background', kind: 'color' },
    { key: 'color', label: 'Text color', kind: 'color' },
    { key: 'borderRadius', label: 'Radius', kind: 'number', nullable: true },
    {
      key: 'buttonPaddingX',
      label: 'Inner padding x',
      kind: 'number',
      nullable: true,
    },
    {
      key: 'buttonPaddingY',
      label: 'Inner padding y',
      kind: 'number',
      nullable: true,
    },
    ...BOX,
  ],
  emailDivider: [
    { key: 'color', label: 'Color', kind: 'color' },
    { key: 'thickness', label: 'Thickness', kind: 'number' },
    ...BOX,
  ],
};

const LABELS: Record<string, string> = {
  emailBody: 'Email',
  emailSection: 'Section',
  emailRow: 'Row',
  emailColumn: 'Column',
  emailImage: 'Image',
  emailButton: 'Button',
  emailDivider: 'Divider',
  paragraph: 'Paragraph',
  heading: 'Heading',
  bulletList: 'List',
  orderedList: 'List',
  listItem: 'List item',
  blockquote: 'Quote',
  codeBlock: 'Code',
};

interface PathEntry {
  pos: number;
  node: ProseMirrorNode;
}

function selectionPath(editor: Editor): PathEntry[] {
  const { selection } = editor.state;
  const path: PathEntry[] = [];
  const { $from } = selection;
  for (let depth = 1; depth <= $from.depth; depth++) {
    path.push({ pos: $from.before(depth), node: $from.node(depth) });
  }
  if (selection instanceof NodeSelection) {
    path.push({ pos: selection.from, node: selection.node });
  }
  return path.filter((entry) => LABELS[entry.node.type.name]);
}

function FieldInput({
  field,
  value,
  onChange,
}: {
  field: Field;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown =
    draft ?? (value === null || value === undefined ? '' : String(value));
  const commit = (raw: string) => {
    setDraft(null);
    if (field.kind === 'number') {
      if (raw.trim() === '') {
        onChange(field.nullable ? null : 0);
        return;
      }
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) onChange(parsed);
      return;
    }
    if (field.key === 'level') {
      onChange(Number(raw));
      return;
    }
    onChange(raw === '' ? null : raw);
  };
  if (field.kind === 'select') {
    return (
      <select value={shown} onChange={(event) => commit(event.target.value)}>
        {field.options.map((option) => (
          <option key={option} value={option}>
            {option || 'inherit'}
          </option>
        ))}
      </select>
    );
  }
  if (field.kind === 'textarea') {
    return (
      <textarea
        rows={5}
        value={shown}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={(event) => commit(event.target.value)}
      />
    );
  }
  return (
    <span className="lab-field-input">
      {field.kind === 'color' ? (
        <input
          type="color"
          value={/^#[0-9a-f]{6}$/i.test(shown) ? shown : '#000000'}
          onChange={(event) => commit(event.target.value)}
        />
      ) : null}
      <input
        type="text"
        inputMode={field.kind === 'number' ? 'numeric' : undefined}
        value={shown}
        placeholder={field.kind === 'number' && field.nullable ? 'auto' : ''}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={(event) => commit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter')
            commit((event.target as HTMLInputElement).value);
        }}
      />
    </span>
  );
}

function FontList({ editor, fonts }: { editor: Editor; fonts: FontFace[] }) {
  const update = (next: FontFace[]) =>
    editor.chain().setEmailNodeAttrs(0, { fonts: next }).run();
  return (
    <div className="lab-fonts">
      <div className="lab-field-label">Web fonts</div>
      {fonts.map((font, index) => (
        <div key={index} className="lab-font-row">
          <input
            defaultValue={font.family}
            placeholder="Family"
            onBlur={(event) =>
              update(
                fonts.map((f, i) =>
                  i === index ? { ...f, family: event.target.value } : f,
                ),
              )
            }
          />
          <input
            defaultValue={font.url}
            placeholder="woff2 URL"
            onBlur={(event) =>
              update(
                fonts.map((f, i) =>
                  i === index ? { ...f, url: event.target.value } : f,
                ),
              )
            }
          />
          <button
            type="button"
            onClick={() => update(fonts.filter((_, i) => i !== index))}
          >
            Remove
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => update([...fonts, { family: '', url: '' }])}
      >
        Add font
      </button>
    </div>
  );
}

export function EmailInspector({ editor }: { editor: Editor }) {
  const [pinned, setPinned] = useState<string | null>(null);
  const path =
    useEditorState({
      editor,
      selector: ({ editor: current }) =>
        selectionPath(current).map((entry) => ({
          pos: entry.pos,
          type: entry.node.type.name,
          attrs: entry.node.attrs,
          childCount: entry.node.childCount,
        })),
    }) ?? [];
  const pinnedEntry = path.find(
    (entry) => `${entry.pos}:${entry.type}` === pinned,
  );
  const target = pinnedEntry ?? path.at(-1);
  if (!target)
    return <div className="lab-inspector-empty">Click into the email</div>;
  const fields = FIELDS[target.type] ?? [];
  const attrs = target.attrs as Record<string, unknown>;
  const set = (key: string, value: unknown) => {
    editor
      .chain()
      .setEmailNodeAttrs(target.pos, { [key]: value })
      .run();
  };
  const parent = editor.state.doc.resolve(target.pos).parent;

  return (
    <div className="lab-inspector-body">
      <nav className="lab-breadcrumb">
        {path.map((entry) => {
          const id = `${entry.pos}:${entry.type}`;
          return (
            <button
              key={id}
              type="button"
              className={entry === target ? 'active' : ''}
              onClick={() => setPinned(id)}
            >
              {LABELS[entry.type]}
            </button>
          );
        })}
      </nav>
      <h3>{LABELS[target.type]}</h3>
      {fields.map((field) => (
        <div key={`${target.pos}-${field.key}`} className="lab-field">
          <span className="lab-field-label">{field.label}</span>
          <FieldInput
            field={field}
            value={attrs[field.key]}
            onChange={(value) => set(field.key, value)}
          />
        </div>
      ))}
      {target.type === 'emailBody' ? (
        <FontList editor={editor} fonts={(attrs.fonts as FontFace[]) ?? []} />
      ) : null}
      {target.type === 'emailRow' ? (
        <div className="lab-actions">
          <button
            type="button"
            disabled={target.childCount >= 4}
            onClick={() => {
              const column = editor.schema.nodes.emailColumn!.create(
                null,
                editor.schema.nodes.paragraph!.create(),
              );
              editor
                .chain()
                .command(({ tr }) => {
                  tr.insert(
                    target.pos + tr.doc.nodeAt(target.pos)!.nodeSize - 1,
                    column,
                  );
                  return true;
                })
                .run();
            }}
          >
            Add column
          </button>
        </div>
      ) : null}
      {target.type !== 'emailBody' ? (
        <div className="lab-actions">
          <button
            type="button"
            disabled={parent.childCount <= 1}
            onClick={() => {
              setPinned(null);
              editor
                .chain()
                .command(({ tr }) => {
                  tr.delete(
                    target.pos,
                    target.pos + tr.doc.nodeAt(target.pos)!.nodeSize,
                  );
                  return true;
                })
                .run();
            }}
          >
            Delete {LABELS[target.type]?.toLowerCase()}
          </button>
        </div>
      ) : null}
    </div>
  );
}
