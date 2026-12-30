import type { Editor } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { getGlobalContent } from '../../extensions/global-content';
import { getEmailTheming, getMergedCssJs } from './extension';
import { inferThemeFromPanelStyles } from './normalization';
import { isThemeConfig } from './theme-config';
import type { CssJs, EditorTheme, EditorThemeInput, PanelGroup } from './types';

export function getEmailStyles(editor: Editor) {
  return getGlobalContent('styles', editor) as PanelGroup[] | null;
}

export function getEmailTheme(editor: Editor): EditorTheme {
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

const editorCssJs = new WeakMap<
  ProseMirrorNode,
  Partial<Record<EditorTheme, CssJs>>
>();

/**
 * Returns the merged theme styles for the editor's current document.
 * They are resolved once per document, so this is cheap to call for every node.
 */
export function getEditorCssJs(editor: Editor): CssJs {
  const { doc } = editor.state;
  const theme = getEmailTheme(editor);

  let cssJsByTheme = editorCssJs.get(doc);
  if (!cssJsByTheme) {
    cssJsByTheme = {};
    editorCssJs.set(doc, cssJsByTheme);
  }

  cssJsByTheme[theme] ??= getMergedCssJs(theme, getEmailTheming(editor).styles);
  return cssJsByTheme[theme];
}
