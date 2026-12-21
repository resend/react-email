import type { Extensions, JSONContent } from '@tiptap/core';
import { Editor, Extension } from '@tiptap/core';
import { generateJSON } from '@tiptap/html';
import { Fragment, type Node as PmNode, Slice } from '@tiptap/pm/model';
import { AllSelection, type Selection } from '@tiptap/pm/state';
import { Container as ReactEmailContainer, render } from 'react-email';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createPasteHandler } from '../core/create-paste-handler';
import { composeReactEmail } from '../core/serializer/compose-react-email';
import { EmailTheming } from '../plugins';
import { DEFAULT_STYLES } from '../utils/default-styles';
import {
  COLLABORATIVE_WRAP_DEBOUNCE_MS,
  Container,
  ContainerSelection,
} from './container';
import { StarterKit } from './index';

vi.mock('@/actions/ai', () => ({
  uploadImageViaAI: vi.fn(),
}));

const containerStyle = {
  ...DEFAULT_STYLES.container,
};

describe('Container Node', () => {
  it('renders React Email properly', async () => {
    const Component = Container.config.renderToReactEmail;
    expect(Component).toBeDefined();
    expect(
      await render(
        <Component
          node={{
            type: 'container',
            attrs: {},
          }}
          style={containerStyle}
          extension={Container}
        >
          Container content
        </Component>,
        { pretty: true },
      ),
    ).toMatchInlineSnapshot(`
      "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
      <!--$-->
      <table
        align="center"
        width="100%"
        border="0"
        cellpadding="0"
        cellspacing="0"
        role="presentation"
        style="width:100%">
        <tbody>
          <tr style="width:100%">
            <td>Container content</td>
          </tr>
        </tbody>
      </table>
      <!--/$-->
      "
    `);
  });

  it('renders with width and maxWidth from style', async () => {
    const Component = Container.config.renderToReactEmail;
    const html = await render(
      <Component
        node={{
          type: 'container',
          attrs: {},
        }}
        style={{ ...containerStyle, width: 600 }}
        extension={Container}
      >
        Content
      </Component>,
    );

    expect(html).toMatchInlineSnapshot(
      `"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><!--$--><table align="center" width="100%" border="0" cellPadding="0" cellSpacing="0" role="presentation" style="max-width:600px;width:100%"><tbody><tr style="width:100%"><td>Content</td></tr></tbody></table><!--/$-->"`,
    );
  });

  let editor: Editor | null = null;

  afterEach(() => {
    editor?.destroy();
    editor = null;
  });

  function createEditor(content: JSONContent) {
    editor = new Editor({
      content,
      extensions: [StarterKit],
    });
    editor.view.dispatch(editor.state.tr);
    return editor;
  }

  it('auto-inserts container node when editor initializes with plain content', () => {
    createEditor({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Hello' }],
        },
      ],
    });

    const json = editor!.getJSON();
    expect(json).toMatchInlineSnapshot(`
      {
        "content": [
          {
            "content": [
              {
                "attrs": {
                  "alignment": null,
                  "class": "",
                  "style": "",
                },
                "content": [
                  {
                    "text": "Hello",
                    "type": "text",
                  },
                ],
                "type": "paragraph",
              },
            ],
            "type": "container",
          },
        ],
        "type": "doc",
      }
    `);
  });

  it('preserves globalContent outside the container', () => {
    createEditor({
      type: 'doc',
      content: [
        {
          type: 'globalContent',
          attrs: {
            data: { theme: 'basic' },
          },
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Hello' }],
        },
      ],
    });

    const json = editor!.getJSON();

    expect(json).toMatchInlineSnapshot(`
      {
        "content": [
          {
            "attrs": {
              "data": {
                "theme": "basic",
              },
            },
            "type": "globalContent",
          },
          {
            "content": [
              {
                "attrs": {
                  "alignment": null,
                  "class": "",
                  "style": "",
                },
                "content": [
                  {
                    "text": "Hello",
                    "type": "text",
                  },
                ],
                "type": "paragraph",
              },
            ],
            "type": "container",
          },
        ],
        "type": "doc",
      }
    `);
  });

  it('renders container div with node-container class in editor HTML', () => {
    createEditor({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Hello' }],
        },
      ],
    });

    const html = editor!.getHTML();
    expect(html).toMatchInlineSnapshot(
      `"<div data-type="container" class="node-container"><p class="node-paragraph" style="">Hello</p></div>"`,
    );
  });

  it('does not duplicate the container when content already has one', () => {
    createEditor({
      type: 'doc',
      content: [
        {
          type: 'container',
          content: [
            {
              type: 'heading',
              attrs: { level: 1 },
              content: [{ type: 'text', text: 'Hello' }],
            },
          ],
        },
      ],
    });

    const json = editor!.getJSON();
    const rootContainers = json.content!.filter((n) => n.type === 'container');
    expect(rootContainers).toHaveLength(1);

    const container = rootContainers[0];
    for (const child of container.content!) {
      expect(child.type).not.toBe('container');
    }
  });

  function createEditorWithContent(content: JSONContent) {
    editor = new Editor({
      content,
      extensions: [StarterKit, EmailTheming],
    });
    editor.view.dispatch(editor.state.tr);
    return editor;
  }

  it('renders container element in serialized email output', async () => {
    const content: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'globalContent',
          attrs: {
            data: { theme: 'basic', css: '' },
          },
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Hello world' }],
        },
      ],
    };

    const ed = createEditorWithContent(content);
    const result = await composeReactEmail({ editor: ed, preview: '' });

    expect(result.html).toMatchInlineSnapshot(`
      "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
      <html dir="ltr" lang="en">
        <head>
          <meta content="width=device-width" name="viewport" />
          <meta content="text/html; charset=UTF-8" http-equiv="Content-Type" />
          <meta name="x-apple-disable-message-reformatting" />
          <meta content="IE=edge" http-equiv="X-UA-Compatible" />
          <meta name="x-apple-disable-message-reformatting" />
          <meta
            content="telephone=no,address=no,email=no,date=no,url=no"
            name="format-detection" />
          <style>
            @media (prefers-color-scheme: dark){li::marker{color:#c4c4c4}}
          </style>
          <style>
            @media (max-width:480px){.mobile-text{font-size:16px !important}}
          </style>
        </head>
        <body dir="ltr" lang="en" style="background-color:#ffffff">
          <!--$--><!--html--><!--head--><!--body-->
          <table
            border="0"
            width="100%"
            cellpadding="0"
            cellspacing="0"
            role="presentation"
            align="center">
            <tbody>
              <tr>
                <td
                  dir="ltr"
                  lang="en"
                  style="font-family:-apple-system, BlinkMacSystemFont, &#x27;Segoe UI&#x27;, &#x27;Roboto&#x27;, &#x27;Oxygen&#x27;, &#x27;Ubuntu&#x27;, &#x27;Cantarell&#x27;, &#x27;Fira Sans&#x27;, &#x27;Droid Sans&#x27;, &#x27;Helvetica Neue&#x27;, sans-serif;font-size:14px;min-height:100%;line-height:155%;background-color:#ffffff">
                  <div class="mobile-text">
                    <table
                      align="center"
                      width="100%"
                      border="0"
                      cellpadding="0"
                      cellspacing="0"
                      role="presentation"
                      style="max-width:600px;align:center;width:100%;color:#000000;background-color:#ffffff;border-radius:0px;border-color:#000000;line-height:155%;font-family:-apple-system, BlinkMacSystemFont, &#x27;Segoe UI&#x27;, &#x27;Roboto&#x27;, &#x27;Oxygen&#x27;, &#x27;Ubuntu&#x27;, &#x27;Cantarell&#x27;, &#x27;Fira Sans&#x27;, &#x27;Droid Sans&#x27;, &#x27;Helvetica Neue&#x27;, sans-serif">
                      <tbody>
                        <tr style="width:100%">
                          <td
                            style="padding-top:0px;padding-right:0px;padding-bottom:0px;padding-left:0px">
                            <p
                              style="margin:0;padding:0;font-size:1em;padding-top:0.5em;padding-bottom:0.5em;mso-margin-top-alt:0.5em;mso-margin-bottom-alt:0.5em">
                              Hello world
                            </p>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
          <!--/$-->
        </body>
      </html>
      "
    `);
  });

  describe('collaboration mode (simulated liveblocks)', () => {
    // Replays the real Liveblocks transaction pattern observed in production:
    //
    //  1. One y-sync$ replacing doc with a bare empty paragraph
    //     (TipTap normalises null → '' → schema `block+` gives one <p>)
    //  2. ~18 rapid-fire y-sync$ "stabilisation" transactions that each
    //     replace the doc with its current content
    //  3. One final y-sync$ delivering the real document content
    //  4. Two generic no-op transactions (Liveblocks cleanup)
    const STABILIZATION_ROUNDS = 18;

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    async function settle() {
      await vi.advanceTimersByTimeAsync(COLLABORATIVE_WRAP_DEBOUNCE_MS + 10);
    }

    function countTopLevelContainers(editorInstance: Editor) {
      return editorInstance
        .getJSON()
        .content!.filter((n) => n.type === 'container').length;
    }

    function createFakeLiveblocksExtension(getContent: (schema: any) => any) {
      let resolve: () => void;
      const promise = new Promise<void>((rslv) => {
        resolve = rslv;
      });
      return [
        Extension.create({
          name: 'liveblocksExtension',
          onCreate() {
            const { view } = this.editor;
            const { schema } = view.state;
            const finalContent = getContent(schema);

            const tr1 = view.state.tr.replaceWith(
              0,
              view.state.doc.content.size,
              schema.nodes.paragraph.create(),
            );
            tr1.setMeta('y-sync$', true);
            view.dispatch(tr1);

            // lots of updates that don't really change the document
            for (let i = 0; i < STABILIZATION_ROUNDS; i++) {
              const tr = view.state.tr.replaceWith(
                0,
                view.state.doc.content.size,
                view.state.doc,
              );
              tr.setMeta('y-sync$', true);
              view.dispatch(tr);
            }

            // some empty transactions also without the y-sync$
            view.dispatch(view.state.tr);
            view.dispatch(view.state.tr);

            const trFinal = view.state.tr.replaceWith(
              0,
              view.state.doc.content.size,
              finalContent,
            );
            trFinal.setMeta('y-sync$', true);
            view.dispatch(trFinal);

            resolve();
          },
        }),
        promise,
      ] as const;
    }

    it('wraps collaboration-synced content in a container', async () => {
      const [fakeLiveblocks, contentResolved] = createFakeLiveblocksExtension(
        (schema) =>
          schema.nodes.paragraph.create(
            null,
            schema.text('Hello from collaboration'),
          ),
      );

      editor = new Editor({
        extensions: [StarterKit, fakeLiveblocks],
      });

      await settle();
      await contentResolved;

      const json = editor!.getJSON();
      expect(json).toMatchInlineSnapshot(`
        {
          "content": [
            {
              "content": [
                {
                  "attrs": {
                    "alignment": null,
                    "class": "",
                    "style": "",
                  },
                  "content": [
                    {
                      "text": "Hello from collaboration",
                      "type": "text",
                    },
                  ],
                  "type": "paragraph",
                },
              ],
              "type": "container",
            },
          ],
          "type": "doc",
        }
      `);
    });

    it('does not duplicate container when collaboration syncs content with a container', async () => {
      const [fakeLiveblocks, contentResolved] = createFakeLiveblocksExtension(
        (schema) => {
          const paragraph = schema.nodes.paragraph.create(
            null,
            schema.text('Hello from collaboration'),
          );
          return schema.nodes.container.create(null, paragraph);
        },
      );

      editor = new Editor({
        extensions: [StarterKit, fakeLiveblocks],
      });

      await settle();
      await contentResolved;

      const json = editor!.getJSON();
      expect(json).toMatchInlineSnapshot(`
        {
          "content": [
            {
              "content": [
                {
                  "attrs": {
                    "alignment": null,
                    "class": "",
                    "style": "",
                  },
                  "content": [
                    {
                      "text": "Hello from collaboration",
                      "type": "text",
                    },
                  ],
                  "type": "paragraph",
                },
              ],
              "type": "container",
            },
          ],
          "type": "doc",
        }
      `);
    });

    it('wraps a doc that syncs with no content only after the first real edit', async () => {
      const [fakeLiveblocks, contentResolved] = createFakeLiveblocksExtension(
        (schema) => schema.nodes.paragraph.create(),
      );

      editor = new Editor({
        extensions: [StarterKit, fakeLiveblocks],
      });

      await settle();
      await contentResolved;

      expect(countTopLevelContainers(editor!)).toBe(0);

      editor!.commands.insertContent('Hello');
      await settle();

      expect(countTopLevelContainers(editor!)).toBe(1);
    });

    it('preserves globalContent outside the container when synced via collaboration', async () => {
      const [fakeLiveblocks, contentResolved] = createFakeLiveblocksExtension(
        (schema) => {
          const globalContent = schema.nodes.globalContent.create({
            data: { theme: 'basic' },
          });
          const paragraph = schema.nodes.paragraph.create(
            null,
            schema.text('Collab content'),
          );
          return [globalContent, paragraph];
        },
      );

      editor = new Editor({
        extensions: [StarterKit, fakeLiveblocks],
      });

      await settle();
      await contentResolved;

      const json = editor!.getJSON();
      expect(json).toMatchInlineSnapshot(`
        {
          "content": [
            {
              "attrs": {
                "data": {
                  "theme": "basic",
                },
              },
              "type": "globalContent",
            },
            {
              "content": [
                {
                  "attrs": {
                    "alignment": null,
                    "class": "",
                    "style": "",
                  },
                  "content": [
                    {
                      "text": "Collab content",
                      "type": "text",
                    },
                  ],
                  "type": "paragraph",
                },
              ],
              "type": "container",
            },
          ],
          "type": "doc",
        }
      `);
    });

    it('wraps multiple blocks synced via collaboration into a single container', async () => {
      const [fakeLiveblocks, contentResolved] = createFakeLiveblocksExtension(
        (schema) => {
          const heading = schema.nodes.heading.create(
            { level: 1 },
            schema.text('Title'),
          );
          const p1 = schema.nodes.paragraph.create(
            null,
            schema.text('First paragraph'),
          );
          const p2 = schema.nodes.paragraph.create(
            null,
            schema.text('Second paragraph'),
          );
          return [heading, p1, p2];
        },
      );

      editor = new Editor({
        extensions: [StarterKit, fakeLiveblocks],
      });

      await settle();
      await contentResolved;

      const json = editor!.getJSON();
      expect(json).toMatchInlineSnapshot(`
        {
          "content": [
            {
              "content": [
                {
                  "attrs": {
                    "alignment": null,
                    "class": "",
                    "level": 1,
                    "style": "",
                  },
                  "content": [
                    {
                      "text": "Title",
                      "type": "text",
                    },
                  ],
                  "type": "heading",
                },
                {
                  "attrs": {
                    "alignment": null,
                    "class": "",
                    "style": "",
                  },
                  "content": [
                    {
                      "text": "First paragraph",
                      "type": "text",
                    },
                  ],
                  "type": "paragraph",
                },
                {
                  "attrs": {
                    "alignment": null,
                    "class": "",
                    "style": "",
                  },
                  "content": [
                    {
                      "text": "Second paragraph",
                      "type": "text",
                    },
                  ],
                  "type": "paragraph",
                },
              ],
              "type": "container",
            },
          ],
          "type": "doc",
        }
      `);
    });

    it('does not duplicate container across multiple sequential y-sync$ updates', async () => {
      let resolveInit: () => void;
      let resolveUpdate: () => void;
      const initDone = new Promise<void>((r) => {
        resolveInit = r;
      });
      const updateDone = new Promise<void>((r) => {
        resolveUpdate = r;
      });

      const fakeLiveblocks = Extension.create({
        name: 'liveblocksExtension',
        onCreate() {
          const { view } = this.editor;
          const { schema } = view.state;

          // Full init pattern
          const tr1 = view.state.tr.replaceWith(
            0,
            view.state.doc.content.size,
            schema.nodes.paragraph.create(),
          );
          tr1.setMeta('y-sync$', true);
          view.dispatch(tr1);

          for (let i = 0; i < STABILIZATION_ROUNDS; i++) {
            const tr = view.state.tr.replaceWith(
              0,
              view.state.doc.content.size,
              view.state.doc,
            );
            tr.setMeta('y-sync$', true);
            view.dispatch(tr);
          }

          const p1 = schema.nodes.paragraph.create(
            null,
            schema.text('First sync'),
          );
          const trFinal = view.state.tr.replaceWith(
            0,
            view.state.doc.content.size,
            schema.nodes.container.create(null, p1),
          );
          trFinal.setMeta('y-sync$', true);
          view.dispatch(trFinal);

          view.dispatch(view.state.tr);
          view.dispatch(view.state.tr);

          resolveInit!();

          // A second user edits; Liveblocks delivers another y-sync$
          setTimeout(() => {
            const p2 = schema.nodes.paragraph.create(
              null,
              schema.text('Second sync'),
            );
            const trUpdate = view.state.tr.replaceWith(
              0,
              view.state.doc.content.size,
              schema.nodes.container.create(null, p2),
            );
            trUpdate.setMeta('y-sync$', true);
            view.dispatch(trUpdate);
            resolveUpdate!();
          }, 50);
        },
      });

      editor = new Editor({
        extensions: [StarterKit, fakeLiveblocks],
      });

      await vi.advanceTimersByTimeAsync(1);
      await initDone;
      let json = editor.getJSON();
      expect(json).toMatchInlineSnapshot(`
        {
          "content": [
            {
              "content": [
                {
                  "attrs": {
                    "alignment": null,
                    "class": "",
                    "style": "",
                  },
                  "content": [
                    {
                      "text": "First sync",
                      "type": "text",
                    },
                  ],
                  "type": "paragraph",
                },
              ],
              "type": "container",
            },
          ],
          "type": "doc",
        }
      `);

      await settle();
      await updateDone;
      json = editor.getJSON();
      expect(json).toMatchInlineSnapshot(`
        {
          "content": [
            {
              "content": [
                {
                  "attrs": {
                    "alignment": null,
                    "class": "",
                    "style": "",
                  },
                  "content": [
                    {
                      "text": "Second sync",
                      "type": "text",
                    },
                  ],
                  "type": "paragraph",
                },
              ],
              "type": "container",
            },
          ],
          "type": "doc",
        }
      `);
    });

    it('does not eagerly wrap before the first y-sync$ content arrives', async () => {
      const fakeLiveblocks = Extension.create({
        name: 'liveblocksExtension',
      });

      editor = new Editor({
        extensions: [StarterKit, fakeLiveblocks],
      });

      const json = editor!.getJSON();
      expect(json.content!.some((n) => n.type === 'container')).toBe(false);

      await settle();
      expect(countTopLevelContainers(editor!)).toBe(0);
    });

    it('does not wrap the transient containerless docs produced while sync is still streaming', async () => {
      const fakeLiveblocks = Extension.create({
        name: 'liveblocksExtension',
      });

      editor = new Editor({
        extensions: [StarterKit, fakeLiveblocks],
      });

      const { view } = editor;
      const { schema } = view.state;
      const dispatchSync = (content: any) => {
        const tr = view.state.tr.replaceWith(
          0,
          view.state.doc.content.size,
          content,
        );
        tr.setMeta('y-sync$', true);
        view.dispatch(tr);
      };

      const chunk1 = schema.nodes.paragraph.create(
        null,
        schema.text('First chunk'),
      );
      const chunk2 = schema.nodes.paragraph.create(
        null,
        schema.text('Second chunk'),
      );

      dispatchSync(chunk1);
      await vi.advanceTimersByTimeAsync(COLLABORATIVE_WRAP_DEBOUNCE_MS - 100);
      expect(countTopLevelContainers(editor!)).toBe(0);

      dispatchSync([chunk1, chunk2]);
      await vi.advanceTimersByTimeAsync(COLLABORATIVE_WRAP_DEBOUNCE_MS - 100);
      expect(countTopLevelContainers(editor!)).toBe(0);

      dispatchSync(schema.nodes.container.create(null, [chunk1, chunk2]));
      await settle();
      expect(countTopLevelContainers(editor!)).toBe(1);
    });

    it('does not arm the wrap from sync transactions that do not change the doc', async () => {
      const fakeLiveblocks = Extension.create({
        name: 'liveblocksExtension',
      });

      editor = new Editor({
        extensions: [StarterKit, fakeLiveblocks],
      });

      const { view } = editor;
      const noop = view.state.tr.replaceWith(
        0,
        view.state.doc.content.size,
        view.state.doc,
      );
      noop.setMeta('y-sync$', true);
      view.dispatch(noop);

      await settle();
      expect(countTopLevelContainers(editor!)).toBe(0);

      const { schema } = view.state;
      const late = view.state.tr.replaceWith(
        0,
        view.state.doc.content.size,
        schema.nodes.container.create(
          null,
          schema.nodes.paragraph.create(null, schema.text('Late content')),
        ),
      );
      late.setMeta('y-sync$', true);
      view.dispatch(late);

      await settle();
      expect(countTopLevelContainers(editor!)).toBe(1);
    });

    it('does not wrap a doc reduced to a bare empty paragraph until the next real edit', async () => {
      const fakeLiveblocks = Extension.create({
        name: 'liveblocksExtension',
      });

      editor = new Editor({
        extensions: [StarterKit, fakeLiveblocks],
      });

      const { view } = editor;
      const { schema } = view.state;
      const seed = view.state.tr.replaceWith(
        0,
        view.state.doc.content.size,
        schema.nodes.container.create(
          null,
          schema.nodes.paragraph.create(null, schema.text('Hi')),
        ),
      );
      seed.setMeta('y-sync$', true);
      view.dispatch(seed);

      const wipe = view.state.tr.replaceWith(
        0,
        view.state.doc.content.size,
        schema.nodes.paragraph.create(),
      );
      view.dispatch(wipe);

      await settle();
      expect(countTopLevelContainers(editor!)).toBe(0);

      editor!.commands.insertContent('Hello');
      await settle();
      expect(countTopLevelContainers(editor!)).toBe(1);
    });

    it('preserves multiple containers when the synced document has them', async () => {
      const [fakeLiveblocks, contentResolved] = createFakeLiveblocksExtension(
        (schema) => {
          const container1 = schema.nodes.container.create(null, [
            schema.nodes.paragraph.create(
              null,
              schema.text('well hello friends'),
            ),
          ]);
          const container2 = schema.nodes.container.create(
            null,
            schema.nodes.paragraph.create(),
          );
          const container3 = schema.nodes.container.create(
            null,
            schema.nodes.paragraph.create(),
          );
          return [container1, container2, container3];
        },
      );

      editor = new Editor({
        extensions: [StarterKit, fakeLiveblocks],
      });

      await settle();
      await contentResolved;

      const json = editor!.getJSON();
      const containers = json.content!.filter((n) => n.type === 'container');
      expect(containers).toHaveLength(3);
      for (const container of containers) {
        for (const child of container.content!) {
          expect(child.type).not.toBe('container');
        }
      }
    });
  });

  function createEmptyEditor() {
    editor = new Editor({ extensions: [StarterKit] });
    editor.view.dispatch(editor.state.tr);
    return editor;
  }

  it('parses Container component HTML as a container node', async () => {
    const ed = createEmptyEditor();

    ed.commands.setContent(
      await render(
        <ReactEmailContainer>
          well hello friendsssssssssss{' '}
          <a href="httsp://react.email">click this</a>
        </ReactEmailContainer>,
      ),
    );

    expect(ed.getJSON()).toMatchInlineSnapshot(`
      {
        "content": [
          {
            "content": [
              {
                "attrs": {
                  "alignment": null,
                  "class": "",
                  "style": "",
                },
                "content": [
                  {
                    "text": "well hello friendsssssssssss ",
                    "type": "text",
                  },
                  {
                    "marks": [
                      {
                        "attrs": {
                          "class": "",
                          "href": "httsp://react.email",
                          "rel": "noopener noreferrer nofollow",
                          "ses:no-track": null,
                          "style": "",
                          "target": "_blank",
                          "title": null,
                        },
                        "type": "link",
                      },
                    ],
                    "text": "click this",
                    "type": "text",
                  },
                ],
                "type": "paragraph",
              },
            ],
            "type": "container",
          },
        ],
        "type": "doc",
      }
    `);
  });

  function pressSelectAll(instance: Editor) {
    instance.view.dom.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true }),
    );
  }

  const paragraph = (text: string): JSONContent => ({
    type: 'paragraph',
    content: [{ type: 'text', text }],
  });

  function createBody(...content: JSONContent[]) {
    return new Editor({
      content: {
        type: 'doc',
        content: [
          { type: 'globalContent', attrs: { data: { theme: 'basic' } } },
          { type: 'container', content },
        ],
      },
      extensions: [StarterKit],
    });
  }

  function boundsOf(instance: Editor, depth: number) {
    const { $from } = instance.state.selection;
    return { from: $from.start(depth), to: $from.end(depth) };
  }

  function selectionOf(instance: Editor) {
    const { from, to } = instance.state.selection;
    return { from, to };
  }

  it('selects the whole body on Mod-a, atoms at its edges included, not the document', () => {
    const instance = createBody(
      { type: 'horizontalRule' },
      paragraph('First'),
      paragraph('Second'),
      { type: 'horizontalRule' },
    );
    // No focus: happy-dom cannot hold a DOM range that starts before an <hr>.
    let firstText = 0;
    instance.state.doc.descendants((node, pos) => {
      if (node.isText && node.text === 'First') {
        firstText = pos;
      }
    });
    instance.commands.setTextSelection(firstText);

    pressSelectAll(instance);

    expect(instance.state.selection).not.toBeInstanceOf(AllSelection);
    expect(selectionOf(instance)).toEqual(boundsOf(instance, 1));

    instance.commands.deleteSelection();

    expect(instance.getJSON().content).toMatchObject([
      { type: 'globalContent', attrs: { data: { theme: 'basic' } } },
      { type: 'container', content: [{ type: 'paragraph' }] },
    ]);
    instance.destroy();
  });

  it('keeps the body selected through later changes, so bold then italic apply to all of it', () => {
    const instance = createBody(paragraph('First'), paragraph('Second'));
    instance.commands.focus('start');
    pressSelectAll(instance);

    instance.commands.toggleBold();
    // An edit elsewhere.
    instance.view.dispatch(instance.state.tr.insertText('!', 4));
    instance.commands.toggleItalic();

    expect(selectionOf(instance)).toEqual(boundsOf(instance, 1));
    const marks: string[][] = [];
    instance.state.doc.descendants((node) => {
      if (node.isText) {
        marks.push(node.marks.map((mark) => mark.type.name).sort());
      }
    });
    expect(marks).toEqual([
      ['bold', 'italic'],
      ['bold', 'italic'],
    ]);
    expect(instance.state.doc.textContent).toBe('F!irstSecond');
    instance.destroy();
  });

  it('replaces the body, not the container, when the selection is typed over, deleted or pasted over', () => {
    const instance = createBody({ type: 'horizontalRule' }, paragraph('Old'));
    instance.commands.setTextSelection(4);
    pressSelectAll(instance);
    const bodyOf = (tr: { doc: PmNode }) => tr.doc.child(1).toJSON();

    // Transactions are inspected before plugins can repair the document.
    expect(bodyOf(instance.state.tr.deleteSelection())).toMatchObject({
      type: 'container',
      content: [{ type: 'paragraph' }],
    });
    expect(bodyOf(instance.state.tr.insertText('New'))).toMatchObject({
      type: 'container',
      content: [paragraph('New')],
    });
    expect(
      bodyOf(
        instance.state.tr.replaceSelection(
          new Slice(
            Fragment.from([
              instance.schema.nodeFromJSON(paragraph('A')),
              instance.schema.nodeFromJSON(paragraph('B')),
            ]),
            0,
            0,
          ),
        ),
      ),
    ).toMatchObject({
      type: 'container',
      content: [paragraph('A'), paragraph('B')],
    });

    instance.view.dom.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    expect(instance.getJSON().content).toMatchObject([
      { type: 'globalContent', attrs: { data: { theme: 'basic' } } },
      { type: 'container', content: [{ type: 'paragraph' }] },
    ]);
    expect(instance.state.selection.$from.parent.type.name).toBe('paragraph');
    instance.destroy();
  });

  it('keeps a pasted list whole when it replaces the selected body', () => {
    const instance = createBody(paragraph('First'), paragraph('Second'));
    instance.commands.focus('start');
    pressSelectAll(instance);

    instance.view.pasteHTML('<ul><li>one</li><li>two</li></ul>');

    const body = (instance.getJSON() as JSONContent).content?.[1];
    const [list] = body?.content ?? [];
    expect(list?.type).toBe('bulletList');
    expect(list?.content).toHaveLength(2);
    instance.destroy();
  });

  it('copies the body as closed blocks, with no container wrapper on the clipboard', () => {
    const instance = createBody(paragraph('Only'));
    instance.commands.focus('start');
    pressSelectAll(instance);

    const slice = instance.state.selection.content();
    expect([slice.openStart, slice.openEnd]).toEqual([0, 0]);
    expect(slice.content.childCount).toBe(1);
    const { dom } = instance.view.serializeForClipboard(slice);
    expect(dom.innerHTML).not.toContain('data-type="container"');
    expect(dom.innerHTML).toContain('data-pm-slice="0 0 []"');
    instance.destroy();
  });

  it('falls back to a cursor when the selected container is removed, instead of moving to a sibling', () => {
    // Nested or split documents can hold more than one container.
    const instance = new Editor({
      content: {
        type: 'doc',
        content: [
          { type: 'globalContent', attrs: { data: { theme: 'basic' } } },
          { type: 'container', content: [paragraph('First body')] },
          { type: 'container', content: [paragraph('Second body')] },
        ],
      },
      extensions: [StarterKit],
    });
    instance.commands.setTextSelection(3);
    pressSelectAll(instance);
    const { $from } = instance.state.selection;
    expect(instance.state.selection).toBeInstanceOf(ContainerSelection);

    const tr = instance.state.tr.delete($from.before(), $from.after());

    expect(tr.selection).not.toBeInstanceOf(ContainerSelection);
    expect(tr.selection.empty).toBe(true);
    instance.destroy();
  });

  it('lets a code block select itself first, then selects the body', () => {
    const instance = createBody(paragraph('Before'), {
      type: 'codeBlock',
      content: [{ type: 'text', text: 'const a = 1;' }],
    });
    instance.commands.focus('end');

    pressSelectAll(instance);
    expect(selectionOf(instance)).toEqual(boundsOf(instance, 2));
    expect(instance.state.selection.$from.parent.type.name).toBe('codeBlock');

    pressSelectAll(instance);
    expect(selectionOf(instance)).toEqual(boundsOf(instance, 1));
    expect(instance.state.selection).not.toBeInstanceOf(AllSelection);
    instance.destroy();
  });

  it('lets a column select itself first', () => {
    const instance = createBody({
      type: 'twoColumns',
      content: [
        { type: 'columnsColumn', content: [paragraph('Left')] },
        { type: 'columnsColumn', content: [paragraph('Right')] },
      ],
    });
    instance.commands.focus('end');

    pressSelectAll(instance);

    expect(selectionOf(instance)).toEqual(boundsOf(instance, 3));
    expect(instance.state.selection.$from.node(3).type.name).toBe(
      'columnsColumn',
    );
    instance.destroy();
  });

  function email(theme: string, texts: string[]): JSONContent {
    return {
      type: 'doc',
      content: [
        { type: 'globalContent', attrs: { data: { theme } } },
        { type: 'container', content: texts.map(paragraph) },
      ],
    };
  }

  function createPastingEditor(
    content: JSONContent,
    extensions: Extensions = [StarterKit],
  ) {
    return new Editor({
      content,
      extensions,
      editorProps: { handlePaste: createPasteHandler({ extensions }) },
    });
  }

  function clipboardOf(
    source: Editor,
    selection: Selection = new AllSelection(source.state.doc),
  ) {
    const { dom, text } = source.view.serializeForClipboard(
      selection.content(),
    );
    return { html: dom.innerHTML, text };
  }

  function pasteInto(
    target: Editor,
    clipboard: { html: string; text: string },
    position: 'end' | number = 'end',
  ) {
    const data: Record<string, string> = {
      'text/html': clipboard.html,
      'text/plain': clipboard.text,
    };
    const event = {
      clipboardData: { getData: (type: string) => data[type] ?? '' },
      preventDefault: () => {},
    } as unknown as ClipboardEvent;
    target.commands.focus(position);
    target.view.pasteHTML(clipboard.html, event);
  }

  function dragSelectionTo(target: Editor, pos: number) {
    const { view } = target;
    view.dragging = { slice: target.state.selection.content(), move: true };
    view.posAtCoords = () => ({ pos, inside: -1 });
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: {} });
    view.dom.dispatchEvent(drop);
  }

  const bodyOf = (editor: Editor) => editor.getJSON().content?.[1];

  it('pastes a whole-document copy as plain blocks', () => {
    const source = createPastingEditor(
      email('minimal', ['Weekly update', 'Item']),
    );
    const target = createPastingEditor(email('basic', ['Intro']));

    pasteInto(target, clipboardOf(source));

    expect(target.getJSON().content).toMatchObject([
      { type: 'globalContent', attrs: { data: { theme: 'basic' } } },
      {
        type: 'container',
        content: [
          paragraph('Intro'),
          paragraph('Weekly update'),
          paragraph('Item'),
        ],
      },
    ]);
    source.destroy();
    target.destroy();
  });

  it('pastes a whole-document copy as plain blocks in an editor without the theme node', () => {
    // Here the container div carries a closed data-pm-slice ("0 0").
    const extensions = [StarterKit.configure({ GlobalContent: false })];
    const containerOf = (texts: string[]): JSONContent => ({
      type: 'doc',
      content: [{ type: 'container', content: texts.map(paragraph) }],
    });
    const source = createPastingEditor(
      containerOf(['Copied', 'Second']),
      extensions,
    );
    const target = createPastingEditor(containerOf(['Intro']), extensions);

    pasteInto(target, clipboardOf(source));

    expect(target.getJSON().content).toMatchObject([
      {
        type: 'container',
        content: [paragraph('Intro'), paragraph('Copied'), paragraph('Second')],
      },
    ]);
    source.destroy();
    target.destroy();
  });

  it('pastes paragraphs copied in the body into the paragraph under the cursor', () => {
    const source = createPastingEditor(email('minimal', ['First', 'Second']));
    source.commands.setTextSelection({ from: 3, to: 16 });
    const target = createPastingEditor(
      email('basic', ['Hello world', 'Outro']),
    );

    // At "Hello |world".
    pasteInto(target, clipboardOf(source, source.state.selection), 9);

    expect(target.getJSON().content?.[1]).toMatchObject({
      type: 'container',
      content: [
        paragraph('Hello First'),
        paragraph('Secondworld'),
        paragraph('Outro'),
      ],
    });
    target.commands.insertContent('|');
    expect(target.state.doc.textContent).toContain('Second|world');
    source.destroy();
    target.destroy();
  });

  it('keeps one container when body paragraphs are pasted at the start of a paragraph', () => {
    const source = createPastingEditor(email('minimal', ['First', 'Second']));
    source.commands.setTextSelection({ from: 3, to: 16 });
    const target = createPastingEditor(
      email('basic', ['Hello world', 'Outro']),
    );

    pasteInto(target, clipboardOf(source, source.state.selection), 3);

    expect(bodyOf(target)).toMatchObject({
      type: 'container',
      content: [
        paragraph('First'),
        paragraph('SecondHello world'),
        paragraph('Outro'),
      ],
    });
    source.destroy();
    target.destroy();
  });

  it('keeps one container when body text is dragged to the start of a paragraph', () => {
    const target = createPastingEditor(
      email('basic', ['First', 'Second', 'Target']),
    );
    target.commands.setTextSelection({ from: 5, to: 13 });

    dragSelectionTo(target, 18);

    expect(bodyOf(target)).toMatchObject({
      type: 'container',
      content: [paragraph('Fiond'), paragraph('rst'), paragraph('SecTarget')],
    });
    target.destroy();
  });

  it('keeps the text after the cursor out of a button that ends the copy', () => {
    const source = createPastingEditor({
      type: 'doc',
      content: [
        { type: 'globalContent', attrs: { data: { theme: 'minimal' } } },
        {
          type: 'container',
          content: [
            paragraph('Intro'),
            { type: 'button', content: [{ type: 'text', text: 'Click' }] },
            paragraph('After'),
          ],
        },
      ],
    });
    source.commands.setTextSelection({ from: 3, to: 15 });
    const target = createPastingEditor(
      email('basic', ['Hello world', 'Outro']),
    );

    pasteInto(target, clipboardOf(source, source.state.selection), 9);

    const texts: string[] = [];
    target.state.doc.descendants((node) => {
      if (node.isTextblock) {
        texts.push(`${node.type.name}:${node.textContent}`);
      }
    });
    expect(texts).toEqual([
      'paragraph:Hello Intro',
      'button:Click',
      'paragraph:world',
      'paragraph:Outro',
    ]);
    source.destroy();
    target.destroy();
  });

  it('still parses the container and the theme of a whole document from HTML', () => {
    const json = generateJSON(
      '<div data-type="globalContent"></div><div data-type="container"><p>Loaded</p></div>',
      [StarterKit],
    );

    expect(json.content).toMatchObject([
      { type: 'globalContent' },
      { type: 'container', content: [paragraph('Loaded')] },
    ]);
  });

  it('parses the container table below the Body wrapper table of a sent email', () => {
    const json = generateJSON(
      '<table role="presentation" width="100%"><tbody><tr><td><table role="presentation" style="max-width:600px"><tbody><tr><td><p>Imported</p></td></tr></tbody></table></td></tr></tbody></table>',
      [StarterKit],
    );

    const containers: JSONContent[] = [];
    const collect = (node: JSONContent) => {
      if (node.type === 'container') {
        containers.push(node);
      }
      node.content?.forEach(collect);
    };
    collect(json);

    expect(containers).toHaveLength(1);
    expect(containers[0]).toMatchObject({ content: [paragraph('Imported')] });
  });

  it('does not parse a table without max-width as a container', () => {
    const ed = createEmptyEditor();

    ed.commands.setContent(
      '<table align="center" width="100%" border="0" cellpadding="0" cellspacing="0" role="presentation"><tbody><tr style="width: 100%"><td><p>Hello world</p></td></tr></tbody></table>',
    );

    expect(ed.getJSON()).toMatchInlineSnapshot(`
        {
          "content": [
            {
              "content": [
                {
                  "attrs": {
                    "align": "center",
                    "alignment": "center",
                    "border": "0",
                    "cellpadding": "0",
                    "cellspacing": "0",
                    "class": "",
                    "data-id": null,
                    "dir": null,
                    "height": null,
                    "id": null,
                    "lang": null,
                    "style": "",
                    "title": null,
                    "width": "100%",
                  },
                  "content": [
                    {
                      "attrs": {
                        "align": null,
                        "alignment": null,
                        "bgcolor": null,
                        "class": "",
                        "colspan": null,
                        "data-id": null,
                        "dir": null,
                        "height": null,
                        "id": null,
                        "lang": null,
                        "rowspan": null,
                        "style": "width: 100%",
                        "title": null,
                        "valign": null,
                        "width": null,
                      },
                      "content": [
                        {
                          "attrs": {
                            "align": null,
                            "alignment": null,
                            "bgcolor": null,
                            "class": "",
                            "colspan": null,
                            "data-id": null,
                            "dir": null,
                            "height": null,
                            "id": null,
                            "lang": null,
                            "rowspan": null,
                            "style": "",
                            "title": null,
                            "valign": null,
                            "width": null,
                          },
                          "content": [
                            {
                              "attrs": {
                                "alignment": null,
                                "class": "",
                                "style": "",
                              },
                              "content": [
                                {
                                  "text": "Hello world",
                                  "type": "text",
                                },
                              ],
                              "type": "paragraph",
                            },
                          ],
                          "type": "tableCell",
                        },
                      ],
                      "type": "tableRow",
                    },
                  ],
                  "type": "table",
                },
                {
                  "attrs": {
                    "alignment": null,
                    "class": "",
                    "style": "",
                  },
                  "type": "paragraph",
                },
              ],
              "type": "container",
            },
          ],
          "type": "doc",
        }
      `);
  });

  it('does not parse a table with multiple rows as a container', () => {
    const ed = createEmptyEditor();

    ed.commands.setContent(
      '<table role="presentation" style="max-width: 37.5em"><tbody><tr><td><p>Row 1</p></td></tr><tr><td><p>Row 2</p></td></tr></tbody></table>',
    );

    expect(ed.getJSON()).toMatchInlineSnapshot(`
        {
          "content": [
            {
              "content": [
                {
                  "attrs": {
                    "align": null,
                    "alignment": null,
                    "border": null,
                    "cellpadding": null,
                    "cellspacing": null,
                    "class": "",
                    "data-id": null,
                    "dir": null,
                    "height": null,
                    "id": null,
                    "lang": null,
                    "style": "max-width: 37.5em",
                    "title": null,
                    "width": null,
                  },
                  "content": [
                    {
                      "attrs": {
                        "align": null,
                        "alignment": null,
                        "bgcolor": null,
                        "class": "",
                        "colspan": null,
                        "data-id": null,
                        "dir": null,
                        "height": null,
                        "id": null,
                        "lang": null,
                        "rowspan": null,
                        "style": "",
                        "title": null,
                        "valign": null,
                        "width": null,
                      },
                      "content": [
                        {
                          "attrs": {
                            "align": null,
                            "alignment": null,
                            "bgcolor": null,
                            "class": "",
                            "colspan": null,
                            "data-id": null,
                            "dir": null,
                            "height": null,
                            "id": null,
                            "lang": null,
                            "rowspan": null,
                            "style": "",
                            "title": null,
                            "valign": null,
                            "width": null,
                          },
                          "content": [
                            {
                              "attrs": {
                                "alignment": null,
                                "class": "",
                                "style": "",
                              },
                              "content": [
                                {
                                  "text": "Row 1",
                                  "type": "text",
                                },
                              ],
                              "type": "paragraph",
                            },
                          ],
                          "type": "tableCell",
                        },
                      ],
                      "type": "tableRow",
                    },
                    {
                      "attrs": {
                        "align": null,
                        "alignment": null,
                        "bgcolor": null,
                        "class": "",
                        "colspan": null,
                        "data-id": null,
                        "dir": null,
                        "height": null,
                        "id": null,
                        "lang": null,
                        "rowspan": null,
                        "style": "",
                        "title": null,
                        "valign": null,
                        "width": null,
                      },
                      "content": [
                        {
                          "attrs": {
                            "align": null,
                            "alignment": null,
                            "bgcolor": null,
                            "class": "",
                            "colspan": null,
                            "data-id": null,
                            "dir": null,
                            "height": null,
                            "id": null,
                            "lang": null,
                            "rowspan": null,
                            "style": "",
                            "title": null,
                            "valign": null,
                            "width": null,
                          },
                          "content": [
                            {
                              "attrs": {
                                "alignment": null,
                                "class": "",
                                "style": "",
                              },
                              "content": [
                                {
                                  "text": "Row 2",
                                  "type": "text",
                                },
                              ],
                              "type": "paragraph",
                            },
                          ],
                          "type": "tableCell",
                        },
                      ],
                      "type": "tableRow",
                    },
                  ],
                  "type": "table",
                },
                {
                  "attrs": {
                    "alignment": null,
                    "class": "",
                    "style": "",
                  },
                  "type": "paragraph",
                },
              ],
              "type": "container",
            },
          ],
          "type": "doc",
        }
      `);
  });

  it('does not parse a table with multiple cells as a container', () => {
    const ed = createEmptyEditor();

    ed.commands.setContent(
      '<table role="presentation" style="max-width: 37.5em"><tbody><tr><td><p>Cell 1</p></td><td><p>Cell 2</p></td></tr></tbody></table>',
    );

    expect(ed.getJSON()).toMatchInlineSnapshot(`
        {
          "content": [
            {
              "content": [
                {
                  "attrs": {
                    "align": null,
                    "alignment": null,
                    "border": null,
                    "cellpadding": null,
                    "cellspacing": null,
                    "class": "",
                    "data-id": null,
                    "dir": null,
                    "height": null,
                    "id": null,
                    "lang": null,
                    "style": "max-width: 37.5em",
                    "title": null,
                    "width": null,
                  },
                  "content": [
                    {
                      "attrs": {
                        "align": null,
                        "alignment": null,
                        "bgcolor": null,
                        "class": "",
                        "colspan": null,
                        "data-id": null,
                        "dir": null,
                        "height": null,
                        "id": null,
                        "lang": null,
                        "rowspan": null,
                        "style": "",
                        "title": null,
                        "valign": null,
                        "width": null,
                      },
                      "content": [
                        {
                          "attrs": {
                            "align": null,
                            "alignment": null,
                            "bgcolor": null,
                            "class": "",
                            "colspan": null,
                            "data-id": null,
                            "dir": null,
                            "height": null,
                            "id": null,
                            "lang": null,
                            "rowspan": null,
                            "style": "",
                            "title": null,
                            "valign": null,
                            "width": null,
                          },
                          "content": [
                            {
                              "attrs": {
                                "alignment": null,
                                "class": "",
                                "style": "",
                              },
                              "content": [
                                {
                                  "text": "Cell 1",
                                  "type": "text",
                                },
                              ],
                              "type": "paragraph",
                            },
                          ],
                          "type": "tableCell",
                        },
                        {
                          "attrs": {
                            "align": null,
                            "alignment": null,
                            "bgcolor": null,
                            "class": "",
                            "colspan": null,
                            "data-id": null,
                            "dir": null,
                            "height": null,
                            "id": null,
                            "lang": null,
                            "rowspan": null,
                            "style": "",
                            "title": null,
                            "valign": null,
                            "width": null,
                          },
                          "content": [
                            {
                              "attrs": {
                                "alignment": null,
                                "class": "",
                                "style": "",
                              },
                              "content": [
                                {
                                  "text": "Cell 2",
                                  "type": "text",
                                },
                              ],
                              "type": "paragraph",
                            },
                          ],
                          "type": "tableCell",
                        },
                      ],
                      "type": "tableRow",
                    },
                  ],
                  "type": "table",
                },
                {
                  "attrs": {
                    "alignment": null,
                    "class": "",
                    "style": "",
                  },
                  "type": "paragraph",
                },
              ],
              "type": "container",
            },
          ],
          "type": "doc",
        }
      `);
  });

  it('does not apply reset margin/padding to the container when using center alignment', async () => {
    const content: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'globalContent',
          attrs: {
            data: {
              theme: 'basic',
              css: '',
              styles: [
                {
                  id: 'container',
                  title: 'Content',
                  classReference: 'container',
                  inputs: [
                    {
                      label: 'Align',
                      type: 'select',
                      value: 'center',
                      options: {
                        left: 'Left',
                        center: 'Center',
                        right: 'Right',
                      },
                      prop: 'align',
                      classReference: 'container',
                    },
                    {
                      label: 'Width',
                      type: 'number',
                      value: 600,
                      unit: 'px',
                      prop: 'width',
                      classReference: 'container',
                    },
                  ],
                },
              ],
            },
          },
        },
        {
          type: 'container',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Centered content' }],
            },
          ],
        },
      ],
    };

    const ed = createEditorWithContent(content);
    const result = await composeReactEmail({ editor: ed, preview: '' });

    expect(result.html).toMatchInlineSnapshot(`
      "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
      <html dir="ltr" lang="en">
        <head>
          <meta content="width=device-width" name="viewport" />
          <meta content="text/html; charset=UTF-8" http-equiv="Content-Type" />
          <meta name="x-apple-disable-message-reformatting" />
          <meta content="IE=edge" http-equiv="X-UA-Compatible" />
          <meta name="x-apple-disable-message-reformatting" />
          <meta
            content="telephone=no,address=no,email=no,date=no,url=no"
            name="format-detection" />
          <style>
            @media (prefers-color-scheme: dark){li::marker{color:#c4c4c4}}
          </style>
          <style>
            @media (max-width:480px){.mobile-text{font-size:16px !important}}
          </style>
        </head>
        <body dir="ltr" lang="en">
          <!--$--><!--html--><!--head--><!--body-->
          <table
            border="0"
            width="100%"
            cellpadding="0"
            cellspacing="0"
            role="presentation"
            align="center">
            <tbody>
              <tr>
                <td
                  dir="ltr"
                  lang="en"
                  style="font-family:-apple-system, BlinkMacSystemFont, &#x27;Segoe UI&#x27;, &#x27;Roboto&#x27;, &#x27;Oxygen&#x27;, &#x27;Ubuntu&#x27;, &#x27;Cantarell&#x27;, &#x27;Fira Sans&#x27;, &#x27;Droid Sans&#x27;, &#x27;Helvetica Neue&#x27;, sans-serif;font-size:14px;min-height:100%;line-height:155%">
                  <div class="mobile-text">
                    <table
                      align="center"
                      width="100%"
                      border="0"
                      cellpadding="0"
                      cellspacing="0"
                      role="presentation"
                      style="max-width:600px;align:center;width:100%;font-family:-apple-system, BlinkMacSystemFont, &#x27;Segoe UI&#x27;, &#x27;Roboto&#x27;, &#x27;Oxygen&#x27;, &#x27;Ubuntu&#x27;, &#x27;Cantarell&#x27;, &#x27;Fira Sans&#x27;, &#x27;Droid Sans&#x27;, &#x27;Helvetica Neue&#x27;, sans-serif">
                      <tbody>
                        <tr style="width:100%">
                          <td>
                            <p
                              style="margin:0;padding:0;font-size:1em;padding-top:0.5em;padding-bottom:0.5em;mso-margin-top-alt:0.5em;mso-margin-bottom-alt:0.5em">
                              Centered content
                            </p>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
          <!--/$-->
        </body>
      </html>
      "
    `);
  });

  it('does not apply reset margin/padding to the container when using left alignment', async () => {
    const content: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'globalContent',
          attrs: {
            data: {
              theme: 'basic',
              css: '',
              styles: [
                {
                  id: 'container',
                  title: 'Content',
                  classReference: 'container',
                  inputs: [
                    {
                      label: 'Align',
                      type: 'select',
                      value: 'left',
                      options: {
                        left: 'Left',
                        center: 'Center',
                        right: 'Right',
                      },
                      prop: 'align',
                      classReference: 'container',
                    },
                    {
                      label: 'Width',
                      type: 'number',
                      value: 600,
                      unit: 'px',
                      prop: 'width',
                      classReference: 'container',
                    },
                  ],
                },
              ],
            },
          },
        },
        {
          type: 'container',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Left-aligned content' }],
            },
          ],
        },
      ],
    };

    const ed = createEditorWithContent(content);
    const result = await composeReactEmail({ editor: ed, preview: '' });

    expect(result.html).toMatchInlineSnapshot(`
      "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
      <html dir="ltr" lang="en">
        <head>
          <meta content="width=device-width" name="viewport" />
          <meta content="text/html; charset=UTF-8" http-equiv="Content-Type" />
          <meta name="x-apple-disable-message-reformatting" />
          <meta content="IE=edge" http-equiv="X-UA-Compatible" />
          <meta name="x-apple-disable-message-reformatting" />
          <meta
            content="telephone=no,address=no,email=no,date=no,url=no"
            name="format-detection" />
          <style>
            @media (prefers-color-scheme: dark){li::marker{color:#c4c4c4}}
          </style>
          <style>
            @media (max-width:480px){.mobile-text{font-size:16px !important}}
          </style>
        </head>
        <body dir="ltr" lang="en">
          <!--$--><!--html--><!--head--><!--body-->
          <table
            border="0"
            width="100%"
            cellpadding="0"
            cellspacing="0"
            role="presentation"
            align="center">
            <tbody>
              <tr>
                <td
                  dir="ltr"
                  lang="en"
                  style="font-family:-apple-system, BlinkMacSystemFont, &#x27;Segoe UI&#x27;, &#x27;Roboto&#x27;, &#x27;Oxygen&#x27;, &#x27;Ubuntu&#x27;, &#x27;Cantarell&#x27;, &#x27;Fira Sans&#x27;, &#x27;Droid Sans&#x27;, &#x27;Helvetica Neue&#x27;, sans-serif;font-size:14px;min-height:100%;line-height:155%">
                  <div class="mobile-text">
                    <table
                      align="left"
                      width="100%"
                      border="0"
                      cellpadding="0"
                      cellspacing="0"
                      role="presentation"
                      style="max-width:600px;align:left;width:100%;font-family:-apple-system, BlinkMacSystemFont, &#x27;Segoe UI&#x27;, &#x27;Roboto&#x27;, &#x27;Oxygen&#x27;, &#x27;Ubuntu&#x27;, &#x27;Cantarell&#x27;, &#x27;Fira Sans&#x27;, &#x27;Droid Sans&#x27;, &#x27;Helvetica Neue&#x27;, sans-serif">
                      <tbody>
                        <tr style="width:100%">
                          <td>
                            <p
                              style="margin:0;padding:0;font-size:1em;padding-top:0.5em;padding-bottom:0.5em;mso-margin-top-alt:0.5em;mso-margin-bottom-alt:0.5em">
                              Left-aligned content
                            </p>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
          <!--/$-->
        </body>
      </html>
      "
    `);
  });

  it('wraps content inside a container in the serialized output', async () => {
    const content: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'globalContent',
          attrs: {
            data: { theme: 'basic', css: '' },
          },
        },
        {
          type: 'container',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Inside container' }],
            },
          ],
        },
      ],
    };

    const ed = createEditorWithContent(content);
    const result = await composeReactEmail({ editor: ed, preview: '' });

    expect(result.html).toMatchInlineSnapshot(`
      "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
      <html dir="ltr" lang="en">
        <head>
          <meta content="width=device-width" name="viewport" />
          <meta content="text/html; charset=UTF-8" http-equiv="Content-Type" />
          <meta name="x-apple-disable-message-reformatting" />
          <meta content="IE=edge" http-equiv="X-UA-Compatible" />
          <meta name="x-apple-disable-message-reformatting" />
          <meta
            content="telephone=no,address=no,email=no,date=no,url=no"
            name="format-detection" />
          <style>
            @media (prefers-color-scheme: dark){li::marker{color:#c4c4c4}}
          </style>
          <style>
            @media (max-width:480px){.mobile-text{font-size:16px !important}}
          </style>
        </head>
        <body dir="ltr" lang="en" style="background-color:#ffffff">
          <!--$--><!--html--><!--head--><!--body-->
          <table
            border="0"
            width="100%"
            cellpadding="0"
            cellspacing="0"
            role="presentation"
            align="center">
            <tbody>
              <tr>
                <td
                  dir="ltr"
                  lang="en"
                  style="font-family:-apple-system, BlinkMacSystemFont, &#x27;Segoe UI&#x27;, &#x27;Roboto&#x27;, &#x27;Oxygen&#x27;, &#x27;Ubuntu&#x27;, &#x27;Cantarell&#x27;, &#x27;Fira Sans&#x27;, &#x27;Droid Sans&#x27;, &#x27;Helvetica Neue&#x27;, sans-serif;font-size:14px;min-height:100%;line-height:155%;background-color:#ffffff">
                  <div class="mobile-text">
                    <table
                      align="center"
                      width="100%"
                      border="0"
                      cellpadding="0"
                      cellspacing="0"
                      role="presentation"
                      style="max-width:600px;align:center;width:100%;color:#000000;background-color:#ffffff;border-radius:0px;border-color:#000000;line-height:155%;font-family:-apple-system, BlinkMacSystemFont, &#x27;Segoe UI&#x27;, &#x27;Roboto&#x27;, &#x27;Oxygen&#x27;, &#x27;Ubuntu&#x27;, &#x27;Cantarell&#x27;, &#x27;Fira Sans&#x27;, &#x27;Droid Sans&#x27;, &#x27;Helvetica Neue&#x27;, sans-serif">
                      <tbody>
                        <tr style="width:100%">
                          <td
                            style="padding-top:0px;padding-right:0px;padding-bottom:0px;padding-left:0px">
                            <p
                              style="margin:0;padding:0;font-size:1em;padding-top:0.5em;padding-bottom:0.5em;mso-margin-top-alt:0.5em;mso-margin-bottom-alt:0.5em">
                              Inside container
                            </p>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
          <!--/$-->
        </body>
      </html>
      "
    `);
  });
});
