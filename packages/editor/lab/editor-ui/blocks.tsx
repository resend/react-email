import type { Editor, JSONContent, Range } from '@tiptap/core';
import type * as React from 'react';
import {
  Columns2Icon,
  Columns3Icon,
  Columns4Icon,
  Heading1Icon,
  Heading2Icon,
  Heading3Icon,
  ImageIcon,
  ListIcon,
  ListOrderedIcon,
  MousePointerIcon,
  Rows2Icon,
  SplitSquareVerticalIcon,
  SquareCodeIcon,
  TableIcon,
  TextIcon,
  TextQuoteIcon,
} from '../../src/ui/icons';
import { pickImage, promptEmbed } from './media';

export type BlockCategory = 'Text' | 'Media' | 'Layout' | 'Components' | 'Data';

export interface BlockDefinition {
  id: string;
  title: string;
  description: string;
  category: BlockCategory;
  searchTerms: string[];
  icon: React.ReactNode;
  run: (editor: Editor, range?: Range) => void | Promise<void>;
  content?: (editor: Editor) => JSONContent | null;
}

const glyph = (text: string) => (
  <span className="lab-glyph" aria-hidden>
    {text}
  </span>
);

function contentWidth(editor: Editor) {
  const body = editor.state.doc.firstChild;
  if (!body) return 600;
  return (
    Number(body.attrs.width) -
    Number(body.attrs.paddingLeft) -
    Number(body.attrs.paddingRight)
  );
}

function start(editor: Editor, range?: Range) {
  const chain = editor.chain().focus();
  return range ? chain.deleteRange(range) : chain;
}

function insert(content: (editor: Editor) => JSONContent | null) {
  return (editor: Editor, range?: Range) => {
    const json = content(editor);
    if (!json) return;
    start(editor, range).insertEmailBlock(json).run();
  };
}

const paragraph = (text?: string, attrs?: Record<string, unknown>) => ({
  type: 'paragraph',
  ...(attrs ? { attrs } : {}),
  ...(text ? { content: [{ type: 'text', text }] } : {}),
});

const cell = (text: string, align?: string) => ({
  type: 'emailTableCell',
  attrs: { align: align ?? null },
  content: [paragraph(text)],
});

export function unsubscribeFooter(): JSONContent[] {
  const small = { fontSize: 12, color: '#6b7280' };
  return [
    { type: 'emailDivider' },
    {
      type: 'paragraph',
      attrs: small,
      content: [
        {
          type: 'text',
          text: 'You are receiving this email because you opted in via our site.',
        },
        { type: 'hardBreak' },
        { type: 'hardBreak' },
        { type: 'text', text: 'Want to change how you receive these emails?' },
        { type: 'hardBreak' },
        { type: 'text', text: 'You can ' },
        {
          type: 'text',
          text: 'unsubscribe from this list',
          marks: [
            {
              type: 'link',
              attrs: {
                href: '{{{RESEND_UNSUBSCRIBE_URL}}}',
                target: '_blank',
                rel: 'noopener noreferrer nofollow',
              },
            },
          ],
        },
        { type: 'text', text: '.' },
      ],
    },
  ];
}

const textBlock = (
  id: string,
  title: string,
  description: string,
  icon: React.ReactNode,
  searchTerms: string[],
  apply: (editor: Editor, range?: Range) => void,
): BlockDefinition => ({
  id,
  title,
  description,
  category: 'Text',
  icon,
  searchTerms,
  run: apply,
});

export const BLOCKS: BlockDefinition[] = [
  textBlock(
    'text',
    'Text',
    'Plain text block',
    <TextIcon size={18} />,
    ['p', 'paragraph'],
    (editor, range) => start(editor, range).setParagraph().run(),
  ),
  textBlock(
    'title',
    'Title',
    'Large heading',
    <Heading1Icon size={18} />,
    ['h1', 'title', 'big'],
    (editor, range) => start(editor, range).setHeading({ level: 1 }).run(),
  ),
  textBlock(
    'subtitle',
    'Subtitle',
    'Medium heading',
    <Heading2Icon size={18} />,
    ['h2', 'subtitle', 'medium'],
    (editor, range) => start(editor, range).setHeading({ level: 2 }).run(),
  ),
  textBlock(
    'heading',
    'Heading',
    'Small heading',
    <Heading3Icon size={18} />,
    ['h3', 'small'],
    (editor, range) => start(editor, range).setHeading({ level: 3 }).run(),
  ),
  textBlock(
    'bullet-list',
    'Bullet list',
    'Simple bullet list',
    <ListIcon size={18} />,
    ['unordered', 'ul', 'point'],
    (editor, range) => start(editor, range).toggleBulletList().run(),
  ),
  textBlock(
    'numbered-list',
    'Numbered list',
    'List with numbering',
    <ListOrderedIcon size={18} />,
    ['ordered', 'ol'],
    (editor, range) => start(editor, range).toggleOrderedList().run(),
  ),
  textBlock(
    'quote',
    'Quote',
    'Quote a passage',
    <TextQuoteIcon size={18} />,
    ['blockquote'],
    (editor, range) => start(editor, range).toggleBlockquote().run(),
  ),
  textBlock(
    'code',
    'Code',
    'Code snippet',
    <SquareCodeIcon size={18} />,
    ['codeblock', 'pre'],
    (editor, range) => start(editor, range).toggleCodeBlock().run(),
  ),
  {
    id: 'image',
    title: 'Image',
    description: 'Upload or link an image',
    category: 'Media',
    icon: <ImageIcon size={18} />,
    searchTerms: ['photo', 'picture', 'media'],
    run: async (editor, range) => {
      const src = await pickImage();
      if (!src) return;
      start(editor, range)
        .insertEmailBlock({
          type: 'emailImage',
          attrs: { src, width: Math.min(contentWidth(editor), 600) },
        })
        .run();
    },
  },
  {
    id: 'youtube',
    title: 'YouTube',
    description: 'Video thumbnail that links to YouTube',
    category: 'Media',
    icon: glyph('▶'),
    searchTerms: ['youtube', 'video', 'embed'],
    run: async (editor, range) => {
      const image = await promptEmbed('youtube', contentWidth(editor));
      if (image) start(editor, range).insertEmailBlock(image).run();
    },
  },
  {
    id: 'twitter',
    title: 'X (former Twitter)',
    description: 'Post preview that links to X',
    category: 'Media',
    icon: glyph('𝕏'),
    searchTerms: ['twitter', 'x', 'tweet', 'post'],
    run: async (editor, range) => {
      const image = await promptEmbed('twitter', contentWidth(editor));
      if (image) start(editor, range).insertEmailBlock(image).run();
    },
  },
  {
    id: 'button',
    title: 'Button',
    description: 'Call to action',
    category: 'Components',
    icon: <MousePointerIcon size={18} />,
    searchTerms: ['cta', 'link'],
    run: insert(() => ({
      type: 'emailButton',
      content: [{ type: 'text', text: 'Button' }],
    })),
  },
  {
    id: 'divider',
    title: 'Divider',
    description: 'Horizontal line',
    category: 'Components',
    icon: <SplitSquareVerticalIcon size={18} />,
    searchTerms: ['hr', 'line', 'separator'],
    run: insert(() => ({ type: 'emailDivider' })),
  },
  {
    id: 'section',
    title: 'Section',
    description: 'Group blocks with a background',
    category: 'Layout',
    icon: <Rows2Icon size={18} />,
    searchTerms: ['container', 'group', 'box'],
    run: insert(() => ({ type: 'emailSection', content: [paragraph()] })),
  },
  ...[2, 3, 4].map(
    (count): BlockDefinition => ({
      id: `columns-${count}`,
      title: `${count} columns`,
      description: `Split into ${count} columns`,
      category: 'Layout',
      icon:
        count === 2 ? (
          <Columns2Icon size={18} />
        ) : count === 3 ? (
          <Columns3Icon size={18} />
        ) : (
          <Columns4Icon size={18} />
        ),
      searchTerms: ['columns', 'row', 'grid', 'layout'],
      run: (editor, range) => {
        const chain = start(editor, range);
        chain.insertEmailRow(count).run();
      },
    }),
  ),
  {
    id: 'table',
    title: 'Table',
    description: 'Rows and columns of data',
    category: 'Data',
    icon: <TableIcon size={18} />,
    searchTerms: ['table', 'grid', 'rows', 'data'],
    run: insert(() => ({
      type: 'emailTable',
      content: [
        {
          type: 'emailTableRow',
          content: [cell('Plan'), cell('Emails'), cell('Price', 'right')],
        },
        {
          type: 'emailTableRow',
          content: [cell('Free'), cell('3,000 / mo'), cell('$0', 'right')],
        },
        {
          type: 'emailTableRow',
          content: [cell('Pro'), cell('50,000 / mo'), cell('$20', 'right')],
        },
      ],
    })),
  },
  {
    id: 'social-links',
    title: 'Social Links',
    description: 'Icons linking to your profiles',
    category: 'Components',
    icon: glyph('@'),
    searchTerms: ['social', 'links', 'icons'],
    run: insert(() => ({
      type: 'emailSocialLinks',
      attrs: {
        links: {
          linkedin: 'https://www.linkedin.com/company/resend',
          twitter: 'https://x.com/resend',
          github: 'https://github.com/resend',
        },
      },
    })),
  },
  {
    id: 'unsubscribe-footer',
    title: 'Unsubscribe Footer',
    description: 'Opt-out notice with the unsubscribe link',
    category: 'Components',
    icon: glyph('✉'),
    searchTerms: ['footer', 'unsubscribe'],
    run: (editor, range) => {
      const chain = start(editor, range);
      chain
        .command(({ tr, state }) => {
          const section = state.doc.firstChild?.lastChild;
          if (!section) return false;
          let end = 0;
          state.doc.forEach((body, bodyOffset) => {
            end = bodyOffset + body.nodeSize - 2;
          });
          const nodes = unsubscribeFooter().map((json) =>
            state.schema.nodeFromJSON(json),
          );
          tr.insert(end, nodes);
          return true;
        })
        .scrollIntoView()
        .run();
    },
  },
  {
    id: 'html',
    title: 'HTML',
    description: 'Custom HTML, sent as is',
    category: 'Components',
    icon: glyph('</>'),
    searchTerms: ['html', 'code', 'raw'],
    run: insert(() => ({
      type: 'emailHtml',
      attrs: {
        html: '<p style="margin:0;padding:12px;border:1px dashed #a1a1aa">Custom HTML</p>',
      },
    })),
  },
  {
    id: 'variable',
    title: 'Variable',
    description: 'Insert a contact property',
    category: 'Data',
    icon: glyph('{ }'),
    searchTerms: ['variable', 'data', 'merge', 'property'],
    run: (editor, range) => {
      start(editor, range).insertContent('{{').run();
    },
  },
];

export const blockById = new Map(BLOCKS.map((block) => [block.id, block]));
