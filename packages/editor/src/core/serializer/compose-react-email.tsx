import type { Editor, JSONContent } from '@tiptap/core';
import type { MarkType, Schema } from '@tiptap/pm/model';
import { Fragment } from 'react';
import { pretty, render, toPlainText } from 'react-email';
import { resolveOutlookMaxWidthMarkers } from '../../utils/outlook-max-width';
import { inlineCssToJs } from '../../utils/styles';
import { DefaultBaseTemplate } from './default-base-template';
import { EmailMark } from './email-mark';
import { EmailNode } from './email-node';
import type { SerializerPlugin } from './serializer-plugin';

const KEEP_LONE_EMPTY_PARAGRAPH = new Set(['listItem', 'div']);

const REPEATED_SPACES = / {2,}/g;
const KEPT_SPACE = '\uFDD0';

function keepRepeatedSpaces(text: string) {
  return text.replace(
    REPEATED_SPACES,
    (spaces) => `${KEPT_SPACE.repeat(spaces.length - 1)} `,
  );
}

const NODES_WITH_INCREMENTED_CHILD_DEPTH = new Set([
  'bulletList',
  'orderedList',
]);

/**
 * ProseMirror assigns each mark type a numeric `rank` at schema compile time; the public
 * `MarkType` typings omit it, but it exists at runtime (see prosemirror-model `MarkType.compile`).
 */
type MarkTypeWithRank = MarkType & { rank: number };

function getMarkRank(schema: Schema, markName: string): number {
  const markType = schema.marks[markName] as MarkTypeWithRank | undefined;
  return markType?.rank ?? Number.MAX_SAFE_INTEGER;
}

/** Sort marks by schema rank (Tiptap extension priority → ProseMirror order). */
function sortMarksBySchema(
  marks: NonNullable<JSONContent['marks']>,
  schema: Schema,
): NonNullable<JSONContent['marks']> {
  return [...marks].sort(
    (a, b) => getMarkRank(schema, b.type) - getMarkRank(schema, a.type),
  );
}

interface ComposeReactEmailResult {
  /**
   * Prettier-formatted HTML, suitable for displaying in a source-code view.
   * Equal to `unformattedHtml` when `pretty` is `false`.
   */
  html: string;
  /** Plain-text version of the email body. */
  text: string;
  /**
   * Unformatted HTML as produced by `render()` before `pretty()` runs.
   * Use this when persisting or sending the email — Prettier indentation
   * can inflate the byte size by 5–10× on deeply-nested table layouts
   * (e.g. exports from Stripo, Mailchimp), and adds nothing for clients
   * that parse HTML to render it.
   */
  unformattedHtml: string;
}

export const composeReactEmail = async ({
  editor,
  preview,
  previewMode = false,
  pretty: shouldPrettify = true,
}: {
  editor: Editor;
  preview?: string;
  previewMode?: boolean;
  /**
   * Run Prettier on the rendered HTML to produce `html`. Defaults to `true`.
   * Set to `false` when only `unformattedHtml` is needed: it skips the
   * Prettier pass, which is slow on large emails and overflows the call
   * stack on very deeply nested layouts.
   */
  pretty?: boolean;
}): Promise<ComposeReactEmailResult> => {
  const data = editor.getJSON();
  const extensions = editor.extensionManager.extensions;

  const serializerPlugin = extensions
    .map(
      (ext) =>
        (ext as { options?: { serializerPlugin?: SerializerPlugin } }).options
          ?.serializerPlugin,
    )
    .filter((p) => Boolean(p))
    .at(-1);

  const typeToExtensionMap = Object.fromEntries(
    extensions.map((extension) => [extension.name, extension]),
  );

  function parseContent(
    _content: JSONContent[] | undefined,
    depth = 0,
    parentType?: string,
  ) {
    let content = _content;
    if (!content) {
      return;
    }

    // Drop empty paragraphs that exist only as editing affordances (the
    // TrailingNode filler after a trailing table/section, the schema filler
    // in an empty cell); blank lines between paragraphs still render.
    content = content.filter((node, index, nodes) => {
      if (node.type !== 'paragraph' || node.content?.length) {
        return true;
      }
      if (
        index !== nodes.length - 1 ||
        (index === 0 &&
          parentType !== undefined &&
          KEEP_LONE_EMPTY_PARAGRAPH.has(parentType))
      ) {
        return true;
      }
      const previousNode = nodes[index - 1];
      return previousNode ? previousNode.type === 'paragraph' : false;
    });

    return content.map((node: JSONContent, index: number) => {
      const style = serializerPlugin?.getNodeStyles(node, depth, editor) ?? {};

      const inlineStyles = inlineCssToJs(node.attrs?.style);

      if (!node.type) {
        return null;
      }

      const emailNode = typeToExtensionMap[node.type];
      if (!emailNode || !(emailNode instanceof EmailNode)) {
        return null;
      }

      const NodeComponent = emailNode.config.renderToReactEmail;
      const childDepth = NODES_WITH_INCREMENTED_CHILD_DEPTH.has(node.type)
        ? depth + 1
        : depth;

      let renderedNode: React.ReactNode = node.text ? (
        keepRepeatedSpaces(node.text)
      ) : (
        <NodeComponent
          node={
            node.type === 'table' && inlineStyles.width && !node.attrs?.width
              ? {
                  ...node,
                  attrs: { ...node.attrs, width: inlineStyles.width },
                }
              : node
          }
          style={style}
          extension={emailNode}
        >
          {parseContent(node.content, childDepth, node.type)}
        </NodeComponent>
      );
      if (node.marks) {
        for (const mark of sortMarksBySchema(node.marks, editor.schema)) {
          const emailMark = typeToExtensionMap[mark.type];
          if (emailMark instanceof EmailMark) {
            const MarkComponent = emailMark.config.renderToReactEmail;
            const markStyle =
              serializerPlugin?.getNodeStyles(
                {
                  type: mark.type,
                  attrs: mark.attrs ?? {},
                },
                depth,
                editor,
              ) ?? {};
            renderedNode = (
              <MarkComponent
                mark={mark}
                node={node}
                style={markStyle}
                extension={emailMark}
              >
                {renderedNode}
              </MarkComponent>
            );
          }
        }
      }

      return <Fragment key={index}>{renderedNode}</Fragment>;
    });
  }

  const BaseTemplate = serializerPlugin?.BaseTemplate ?? DefaultBaseTemplate;

  const parsedContent = parseContent(data.content);
  const renderedHtml = await render(
    <BaseTemplate
      previewText={preview}
      editor={editor}
      previewMode={previewMode}
    >
      {parsedContent}
    </BaseTemplate>,
  );
  const unformattedHtml = resolveOutlookMaxWidthMarkers(renderedHtml);

  const unformattedHtml = renderedHtml.replaceAll(KEPT_SPACE, '&nbsp;');

  const [prettyHtml, text] = await Promise.all([
    shouldPrettify ? pretty(unformattedHtml) : unformattedHtml,
    toPlainText(renderedHtml.replaceAll(KEPT_SPACE, ' ')),
  ]);

  return { html: prettyHtml, text, unformattedHtml };
};
