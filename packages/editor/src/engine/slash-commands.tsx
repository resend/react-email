import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Button, Heading, Hr, Text } from 'react-email';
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

// Each item inserts the markup its React Email component renders, so a new
// component needs a line here and nothing in the schema.
const insert = (
  item: SlashCommandItem,
  element: ReactElement,
): SlashCommandItem => ({
  ...item,
  command: ({ editor, range }) => {
    editor
      .chain()
      .focus()
      .deleteRange(range)
      .insertContent(htmlToJson(renderToStaticMarkup(element)).content ?? [])
      .run();
  },
});

export const slashCommands: SlashCommandItem[] = [
  insert(TEXT, <Text />),
  insert(H1, <Heading as="h1" />),
  insert(H2, <Heading as="h2" />),
  insert(H3, <Heading as="h3" />),
  insert(BUTTON, <Button href="#">Button</Button>),
  insert(DIVIDER, <Hr />),
];
