import type { HtmlNode } from './parse';

const elementsByDisplay = {
  none: 'area base basefont datalist head link meta noembed noframes rp style title',
  block:
    'address article aside blockquote body center dd details dialog dir div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr html legend main menu nav ol optgroup option p param pre search section source summary track ul',
  'inline-block':
    'audio button input marquee meter object progress select video',
  contents: 'slot',
  'list-item': 'li',
  ruby: 'ruby',
  'ruby-text': 'rt',
  table: 'table',
  'table-caption': 'caption',
  'table-cell': 'td th',
  'table-column': 'col',
  'table-column-group': 'colgroup',
  'table-footer-group': 'tfoot',
  'table-header-group': 'thead',
  'table-row': 'tr',
  'table-row-group': 'tbody',
};

const displayByElement = new Map(
  Object.entries(elementsByDisplay).flatMap(([display, elements]) =>
    elements.split(' ').map((element): [string, string] => [element, display]),
  ),
);

export function getDisplay(element: HtmlNode) {
  if (element.fullName.startsWith('svg:')) {
    return element.name === 'svg' ? 'inline-block' : 'block';
  }
  if (element.rawName !== element.name) {
    return 'inline';
  }
  return displayByElement.get(element.name) ?? 'inline';
}
