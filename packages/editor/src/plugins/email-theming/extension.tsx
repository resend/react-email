import type { Editor, JSONContent } from '@tiptap/core';
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import type * as React from 'react';
import { Body, Head, Html, Preview } from 'react-email';
import type { SerializerPlugin } from '../../core/serializer/serializer-plugin';
import { getGlobalContent } from '../../extensions/global-content';
import { DARK_MODE_CSS } from '../../utils/dark-mode';
import {
  getMobileFontSizeCss,
  MOBILE_TEXT_CLASS,
} from '../../utils/mobile-font-size';
import {
  injectGlobalPlainCss,
  injectThemeCss,
  mergeCssJs,
  transformToCssJs,
} from './css-transforms';
import { getWebFontUrls } from './fonts';
import {
  inferThemeFromPanelStyles,
  normalizeThemePanelStyles,
} from './normalization';
import { isThemeConfig, themeStylesToPanelOverrides } from './theme-config';
import {
  DEFAULT_INBOX_FONT_SIZE_PX,
  EDITOR_THEMES,
  getThemeBodyFontSizePx,
  RESET_THEMES,
} from './themes';
import type {
  CssJs,
  EditorTheme,
  EditorThemeInput,
  KnownThemeComponents,
  PanelGroup,
} from './types';

/**
 * Maps a document node (type + attrs) to the theme component key used for style lookup.
 * Centralizes all node-type → theme-component knowledge.
 */
export function getThemeComponentKey(
  nodeType: string,
  depth: number,
  attrs: Record<string, unknown> = {},
): KnownThemeComponents | null {
  switch (nodeType) {
    case 'paragraph':
      if (depth > 0) {
        return 'listParagraph';
      }
      return 'paragraph';
    case 'heading': {
      const level = attrs.level as number | undefined;
      return `h${level ?? 1}` as KnownThemeComponents;
    }
    case 'blockquote':
      return 'blockquote';
    case 'button':
      return 'button';
    case 'container':
      return 'container';
    case 'section':
      return 'section';
    case 'footer':
      return 'footer';
    case 'image':
      return 'image';
    case 'youtube':
    case 'twitter':
      return 'image';
    case 'orderedList':
    case 'bulletList':
      if (depth > 0) {
        return 'nestedList';
      }
      return 'list';
    case 'listItem':
      return 'listItem';
    case 'codeBlock':
      return 'codeBlock';
    case 'code':
      return 'inlineCode';
    case 'link':
      return 'link';
    case 'horizontalRule':
      return 'hr';
    default:
      return null;
  }
}

// shortcut: link, inlineCode and items of a nested list resolve against one static parent so mixed explicit sizes there still compound, resolve per node in the serializer when that matters
const FONT_SIZE_PARENTS: Partial<
  Record<KnownThemeComponents, KnownThemeComponents>
> = {
  listItem: 'list',
  nestedList: 'listItem',
};

/**
 * Returns merged theme styles (reset + panel styles) for the given editor.
 * Use when you have editor access and need the full CssJs map.
 */
export function getMergedCssJs(
  theme: EditorTheme,
  panelStyles: PanelGroup[] | undefined,
): CssJs {
  const panels: PanelGroup[] =
    normalizeThemePanelStyles(theme, panelStyles) ?? EDITOR_THEMES[theme];
  const parsed = transformToCssJs(panels, DEFAULT_INBOX_FONT_SIZE_PX);
  const merged = mergeCssJs(RESET_THEMES[theme], parsed);

  const explicitPx = new Map<KnownThemeComponents, number>();
  for (const group of panels) {
    for (const input of group.inputs) {
      if (
        input.prop === 'fontSize' &&
        input.unit &&
        typeof input.value === 'number' &&
        input.classReference
      ) {
        explicitPx.set(input.classReference, input.value);
      } else if (input.prop === 'fontSize' && input.classReference) {
        explicitPx.delete(input.classReference);
      }
    }
  }

  const getEffectivePx = (key: KnownThemeComponents): number => {
    const explicit = explicitPx.get(key);
    if (explicit !== undefined) {
      return explicit;
    }
    if (key === 'body') {
      return getThemeBodyFontSizePx(theme);
    }
    const ratio = /^([\d.]+)em$/.exec(
      String(RESET_THEMES[theme][key]?.fontSize),
    );
    return (
      getEffectivePx(FONT_SIZE_PARENTS[key] ?? 'body') *
      (ratio ? Number.parseFloat(ratio[1]) : 1)
    );
  };

  for (const [key, px] of explicitPx) {
    if (key === 'body') {
      continue;
    }
    const parentPx = getEffectivePx(FONT_SIZE_PARENTS[key] ?? 'body');
    if (parentPx > 0) {
      merged[key].fontSize = `${px / parentPx}em`;
    }
    if (key === 'codeBlock' && merged.codeTag?.fontSize) {
      merged.codeTag = { ...merged.codeTag, fontSize: '1em' };
    }
  }

  // Outlook does not inherit the <body> font into tables, so repeat it on the container table.
  if (merged.body?.fontFamily && !merged.container?.fontFamily) {
    merged.container = {
      ...merged.container,
      fontFamily: merged.body.fontFamily,
    };
  }

  return merged;
}

/** Every `font-family` the email uses: theme components and any `fontFamily` mark attribute. */
function getUsedFontFamilies(
  editor: Editor,
  mergedStyles: CssJs,
): Set<unknown> {
  const fonts = new Set<unknown>(
    Object.values(mergedStyles).map((style) => style?.fontFamily),
  );
  editor.state.doc.descendants((node) => {
    for (const mark of node.marks) {
      fonts.add(mark.attrs.fontFamily);
    }
  });
  return fonts;
}

/**
 * Node types and theme component keys that should receive the universal
 * `reset` CSS (e.g. `margin: 0; padding: 0`) layered underneath their own
 * theme styles. Shared between `getResolvedNodeStyles` (email serializer)
 * and `injectThemeCss` (editor preview) so both surfaces stay in sync.
 *
 * Includes both raw tiptap node names (e.g. `tableCell`) and theme
 * component keys (e.g. `list`) because the serializer matches against both.
 *
 * `bulletList` and `orderedList` are intentionally omitted: their elements
 * already carry the shared `node-list` class, so the `list` reset rule
 * covers them without forcing the dedicated `.node-bulletList` /
 * `.node-orderedList` rules to redundantly emit `margin: 0; padding: 0`.
 */
export const RESET_NODE_TYPES = new Set<string>([
  'body',
  'button',
  'columns',
  'div',
  'h1',
  'h2',
  'h3',
  'list',
  'listItem',
  'listParagraph',
  'nestedList',
  'table',
  'paragraph',
  'tableCell',
  'tableHeader',
  'tableRow',
  'youtube',
]);

/**
 * Returns resolved React.CSSProperties for a node when you already have merged CssJs
 * (e.g. in the serializer where there is no editor). Centralizes which theme keys
 * apply to which node type.
 */
export function getResolvedNodeStyles(
  node: JSONContent,
  depth: number,
  mergedCssJs: CssJs,
): React.CSSProperties {
  const key = getThemeComponentKey(node.type ?? '', depth, node.attrs ?? {});
  if (!key) {
    if (RESET_NODE_TYPES.has(node.type ?? '')) {
      return mergedCssJs.reset ?? {};
    }
    return {};
  }
  const component = mergedCssJs[key] ?? {};
  const shouldReset =
    RESET_NODE_TYPES.has(key) || RESET_NODE_TYPES.has(node.type ?? '');
  if (shouldReset) {
    const reset = mergedCssJs.reset ?? {};
    return { ...reset, ...component };
  }
  return { ...component };
}

export function stylesToCss(
  styles: PanelGroup[],
  theme: EditorTheme,
): Record<KnownThemeComponents, React.CSSProperties> {
  return getMergedCssJs(theme, styles);
}

function resolveThemeConfig(config: EditorThemeInput): {
  baseTheme: EditorTheme;
  panels: PanelGroup[] | undefined;
} {
  if (!isThemeConfig(config)) {
    return { baseTheme: config, panels: undefined };
  }
  const baseTheme: EditorTheme = config.extends ?? 'minimal';
  const basePanels = EDITOR_THEMES[baseTheme];
  const panels = themeStylesToPanelOverrides(config.styles, basePanels);
  return { baseTheme, panels };
}

export function getEmailTheming(editor: Editor) {
  const theme = getEmailTheme(editor);
  const normalizedStyles =
    normalizeThemePanelStyles(theme, getEmailStyles(editor)) ??
    EDITOR_THEMES[theme];

  return {
    styles: normalizedStyles,
    theme,
    css: getEmailCss(editor),
  };
}

export function useEmailTheming(editor: Editor | null) {
  return useEditorState({
    editor,
    selector({ editor: ed }) {
      if (!ed) {
        return null;
      }
      return getEmailTheming(ed);
    },
  });
}

function getEmailStyles(editor: Editor) {
  return getGlobalContent('styles', editor) as PanelGroup[] | null;
}

/**
 * Sets the global panel styles on the editor document.
 * Persists into the `GlobalContent` node under the `'styles'` key.
 */
export function setGlobalStyles(editor: Editor, styles: PanelGroup[]): boolean {
  return editor.commands.setGlobalContent('styles', styles);
}

/**
 * Sets the current email theme on the editor document.
 * Persists into the `GlobalContent` node under the `'theme'` key.
 */
export function setCurrentTheme(editor: Editor, theme: EditorTheme): boolean {
  return editor.commands.setGlobalContent('theme', theme);
}

/**
 * Sets the global CSS string injected into the email `<head>`.
 * Persists into the `GlobalContent` node under the `'css'` key.
 */
export function setGlobalCssInjected(editor: Editor, css: string): boolean {
  return editor.commands.setGlobalContent('css', css);
}

function getEmailTheme(editor: Editor): EditorTheme {
  const extensionOptions = (
    editor.extensionManager.extensions.find(
      (extension) => extension.name === 'theming',
    ) as { options?: { theme?: EditorThemeInput } }
  )?.options?.theme;

  if (isThemeConfig(extensionOptions)) {
    return extensionOptions.extends ?? 'minimal';
  }

  if (extensionOptions === 'basic' || extensionOptions === 'minimal') {
    return extensionOptions;
  }

  const globalTheme = getGlobalContent('theme', editor) as EditorTheme | null;
  if (globalTheme === 'basic' || globalTheme === 'minimal') {
    return globalTheme;
  }

  const inferredTheme = inferThemeFromPanelStyles(getEmailStyles(editor));
  if (inferredTheme) {
    return inferredTheme;
  }

  return 'basic';
}

function getEmailCss(editor: Editor) {
  return getGlobalContent('css', editor) as string | null;
}

export const EmailTheming = Extension.create<{
  theme?: EditorThemeInput;
  serializerPlugin: SerializerPlugin;
}>({
  name: 'theming',

  addOptions() {
    return {
      theme: undefined as EditorThemeInput | undefined,
      serializerPlugin: {
        getNodeStyles(node, depth, editor): React.CSSProperties {
          const theming = getEmailTheming(editor);

          return getResolvedNodeStyles(
            node,
            depth,
            getMergedCssJs(theming.theme, theming.styles),
          );
        },
        BaseTemplate({ previewText, children, editor, previewMode = false }) {
          const { css: globalCss, styles, theme } = getEmailTheming(editor);
          const mergedStyles = getMergedCssJs(theme, styles);
          const mobileCss = getMobileFontSizeCss(mergedStyles.body?.fontSize);
          const webFontUrls = getWebFontUrls(
            getUsedFontFamilies(editor, mergedStyles),
          );

          return (
            <Html>
              <Head>
                <meta content="width=device-width" name="viewport" />
                <meta content="IE=edge" httpEquiv="X-UA-Compatible" />
                <meta name="x-apple-disable-message-reformatting" />
                <meta
                  content="telephone=no,address=no,email=no,date=no,url=no"
                  name="format-detection"
                />

                {webFontUrls.map((href) => (
                  <link href={href} key={href} rel="stylesheet" />
                ))}
                {!previewMode && <style>{DARK_MODE_CSS}</style>}
                {mobileCss && <style>{mobileCss}</style>}
                {globalCss && <style>{globalCss}</style>}
              </Head>
              {previewText && previewText !== '' && (
                <Preview>{previewText}</Preview>
              )}

              <Body style={mergedStyles.body}>
                {mobileCss ? (
                  <div className={MOBILE_TEXT_CLASS}>{children}</div>
                ) : (
                  children
                )}
              </Body>
            </Html>
          );
        },
      } satisfies SerializerPlugin,
    };
  },

  addProseMirrorPlugins() {
    const { editor } = this;
    const scopeId = `tiptap-theme-${Math.random().toString(36).slice(2, 10)}`;
    const scopeAttribute = 'data-editor-theme-scope';
    const scopeSelector = `.tiptap.ProseMirror[${scopeAttribute}="${scopeId}"]`;
    const themeStyleId = `${scopeId}-theme`;
    const globalStyleId = `${scopeId}-global`;

    return [
      new Plugin({
        key: new PluginKey('themingStyleInjector'),
        view(view) {
          let prevStyles: PanelGroup[] | null = null;
          let prevTheme: EditorTheme | null = null;
          let prevCss: string | null = null;
          let seededFromConfig = false;

          view.dom.setAttribute(scopeAttribute, scopeId);

          const sync = () => {
            if (!seededFromConfig) {
              seededFromConfig = true;
              const extensionTheme = (
                editor.extensionManager.extensions.find(
                  (ext) => ext.name === 'theming',
                ) as { options?: { theme?: EditorThemeInput } }
              )?.options?.theme;

              if (isThemeConfig(extensionTheme)) {
                const { baseTheme, panels } =
                  resolveThemeConfig(extensionTheme);
                if (panels && !getGlobalContent('styles', editor)) {
                  editor.commands.setGlobalContent('styles', panels);
                }
                if (!getGlobalContent('theme', editor)) {
                  editor.commands.setGlobalContent('theme', baseTheme);
                }
              }
            }

            const theme = getEmailTheme(editor);
            const styles = getEmailStyles(editor);
            const resolvedStyles = styles ?? EDITOR_THEMES[theme];
            const css = getEmailCss(editor);

            if (styles !== prevStyles || theme !== prevTheme) {
              prevStyles = styles as PanelGroup[] | null;
              prevTheme = theme;
              const mergedCssJs = getMergedCssJs(theme, resolvedStyles);
              injectThemeCss(mergedCssJs, {
                scopeSelector,
                styleId: themeStyleId,
              });
            }

            if (css !== prevCss) {
              prevCss = css;
              injectGlobalPlainCss(css, {
                scopeSelector,
                styleId: globalStyleId,
              });
            }
          };

          sync();

          return {
            update: sync,
            destroy() {
              document.getElementById(themeStyleId)?.remove();
              document.getElementById(globalStyleId)?.remove();
              view.dom.removeAttribute(scopeAttribute);
            },
          };
        },
      }),
    ];
  },
});
