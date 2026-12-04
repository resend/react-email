import type * as React from 'react';
import { useContext } from 'react';
import { Img } from 'react-email';
import { CanvasMarkers } from './components';
import { blockWrapperStyle, type Style } from './styles';
import type {
  HtmlAttrs,
  SocialLinksAttrs,
  TableAttrs,
  TableCellAttrs,
  VariableAttrs,
} from './types';

export const SOCIAL_NETWORKS = [
  { value: 'linkedin', label: 'LinkedIn' },
  { value: 'twitter', label: 'X', icon: 'x' },
  { value: 'github', label: 'GitHub' },
  { value: 'discord', label: 'Discord' },
  { value: 'slack', label: 'Slack' },
  { value: 'instagram', label: 'Instagram' },
  { value: 'facebook', label: 'Facebook' },
  { value: 'youtube', label: 'YouTube' },
  { value: 'tiktok', label: 'TikTok' },
  { value: 'opencollective', label: 'Open Collective' },
  { value: 'patreon', label: 'Patreon' },
  { value: 'mastodon', label: 'Mastodon' },
  { value: 'bluesky', label: 'Bluesky' },
  { value: 'reddit', label: 'Reddit' },
  { value: 'pinterest', label: 'Pinterest' },
  { value: 'threads', label: 'Threads' },
].map((network) => ({
  ...network,
  icon: `https://resend.com/static/email/social-${network.icon ?? network.value}.png`,
}));

export function variableText({ id, fallback }: VariableAttrs) {
  if (!fallback || id.includes('|') || !id.endsWith('}}}')) return id;
  return `${id.slice(0, -3)}|${fallback}}}}`;
}

export function variableLabel(id: string) {
  return id.replace(/^\{+|\}+$/g, '');
}

function useMarker(kind: string) {
  return useContext(CanvasMarkers) ? { 'data-email': kind } : {};
}

function Wrapper({
  box,
  align,
  kind,
  children,
}: {
  box: HtmlAttrs | SocialLinksAttrs | TableAttrs;
  align?: string;
  kind: string;
  children: React.ReactNode;
}) {
  return (
    <table
      width="100%"
      border={0}
      cellPadding="0"
      cellSpacing="0"
      role="presentation"
      {...useMarker(kind)}
    >
      <tbody>
        <tr>
          <td
            align={(align ?? 'left') as 'left'}
            style={blockWrapperStyle(box) as React.CSSProperties}
          >
            {children}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

export function SocialLinksBlock({ attrs }: { attrs: SocialLinksAttrs }) {
  const links = SOCIAL_NETWORKS.filter((network) => attrs.links[network.value]);
  const size = attrs.iconSize;
  return (
    <Wrapper box={attrs} align={attrs.align} kind="social-links">
      <table
        border={0}
        cellPadding="0"
        cellSpacing="0"
        role="presentation"
        align={attrs.align === 'center' ? 'center' : undefined}
        style={
          attrs.align === 'right'
            ? { marginLeft: 'auto' }
            : attrs.align === 'center'
              ? { marginLeft: 'auto', marginRight: 'auto' }
              : undefined
        }
      >
        <tbody>
          <tr>
            {links.length === 0 ? (
              <td style={{ color: '#a1a1aa', fontSize: '12px' }}>
                Add a social link
              </td>
            ) : (
              links.map((network, index) => (
                <td
                  key={network.value}
                  style={{
                    width: `${size}px`,
                    paddingRight:
                      index === links.length - 1 ? '0' : `${attrs.gap}px`,
                  }}
                >
                  <a
                    href={attrs.links[network.value]}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    <Img
                      src={network.icon}
                      width={size}
                      height={size}
                      alt={network.label}
                    />
                  </a>
                </td>
              ))
            )}
          </tr>
        </tbody>
      </table>
    </Wrapper>
  );
}

export function HtmlBlock({ attrs }: { attrs: HtmlAttrs }) {
  return (
    <Wrapper box={attrs} kind="html">
      <div dangerouslySetInnerHTML={{ __html: attrs.html }} />
    </Wrapper>
  );
}

export const TABLE_STYLE: Style = {
  width: '100%',
  borderCollapse: 'collapse',
  tableLayout: 'fixed',
};

export function tableCellStyle(
  table: TableAttrs,
  cell: TableCellAttrs,
  rowIndex: number,
  cellIndex: number,
  rowCount: number,
): Style {
  const header =
    (table.headerRow && rowIndex === 0) ||
    (table.headerColumn && cellIndex === 0);
  const style: Style = {
    padding: `${table.cellPaddingY}px ${table.cellPaddingX}px`,
    verticalAlign: 'top',
    textAlign: cell.align ?? 'left',
  };
  if (header) style.fontWeight = '600';
  if (table.borders === 'all') {
    style.border = `1px solid ${table.borderColor}`;
  } else if (table.borders === 'horizontal' && rowIndex < rowCount - 1) {
    style.borderBottom = `1px solid ${table.borderColor}`;
  }
  if (header) style.backgroundColor = table.headerBackground;
  else if (table.striped && rowIndex % 2 === 1) {
    style.backgroundColor = table.stripeBackground;
  }
  return style;
}

export function TableBlock({
  attrs,
  children,
}: {
  attrs: TableAttrs;
  children: React.ReactNode;
}) {
  return (
    <Wrapper box={attrs} kind="table-wrapper">
      <table
        width="100%"
        border={0}
        cellPadding="0"
        cellSpacing="0"
        style={TABLE_STYLE as React.CSSProperties}
      >
        <tbody>{children}</tbody>
      </table>
    </Wrapper>
  );
}

export const extraCanvasCss = (scope: string) => `
${scope} [data-email="variable"]{display:inline-block;padding:0 6px;border-radius:6px;background:rgba(124,58,237,.1);color:#6d28d9;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.85em;line-height:1.5;white-space:nowrap;}
${scope} [data-email="variable"] small{opacity:.6;margin-left:4px;}
${scope} [data-email="variable"].ProseMirror-selectednode{outline:2px solid #7c3aed;}
${scope} [data-email="html-frame"]{display:block;width:100%;border:0;min-height:24px;}
${scope} [data-email="html-empty"]{padding:12px;border:1px dashed #d4d4d8;border-radius:6px;color:#71717a;font-size:13px;text-align:center;}
${scope} table[data-email="table"] td>p:first-child{margin-top:0;}
${scope} table[data-email="table"] td>p:last-child{margin-bottom:0;}
`;
