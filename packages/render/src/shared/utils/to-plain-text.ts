import {
  compile,
  convert,
  type HtmlToTextOptions,
  type SelectorDefinition,
} from 'html-to-text';

export const plainTextSelectors: SelectorDefinition[] = [
  { selector: 'img', format: 'skip' },
  { selector: 'title', format: 'skip' },
  { selector: '[data-skip-in-text=true]', format: 'skip' },
  {
    selector: 'a',
    options: { linkBrackets: false, hideLinkHrefIfSameAsText: true },
  },
  { selector: '[data-text-format="dataTable"]', format: 'dataTable' },
  // html-to-text keeps cells inline, which glues together the side-by-side
  // content of layout tables like Row/Column
  ...['td', 'th'].map(
    (selector): SelectorDefinition => ({
      selector,
      format: 'block',
      options: { leadingLineBreaks: 1, trailingLineBreaks: 1 },
    }),
  ),
];

let convertWithDefaults: ReturnType<typeof compile> | undefined;

export function toPlainText(html: string, options?: HtmlToTextOptions) {
  if (!options) {
    convertWithDefaults ??= compile({
      wordwrap: false,
      selectors: [...plainTextSelectors],
    });
    return convertWithDefaults(html);
  }

  return convert(html, {
    wordwrap: false,
    ...options,
    selectors: [...plainTextSelectors, ...(options.selectors ?? [])],
  });
}
