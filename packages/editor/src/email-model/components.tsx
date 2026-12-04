import * as React from 'react';
import { Button, Column, Container, Hr, Img, Row, Section } from 'react-email';
import {
  blockWrapperStyle,
  buttonStyle,
  columnStyle,
  containerStyle,
  dividerStyle,
  imageStyle,
  rowTableStyle,
  rowWidth,
  type Style,
  sectionStyle,
} from './styles';
import type {
  Box,
  ButtonAttrs,
  ColumnAttrs,
  DividerAttrs,
  EmailTheme,
  ImageAttrs,
  RowAttrs,
  SectionAttrs,
} from './types';

type Children = { children?: React.ReactNode };

export const CanvasMarkers = React.createContext(false);

function useMarker(kind: string) {
  return React.useContext(CanvasMarkers) ? { 'data-email': kind } : {};
}

function hasPadding(box: Partial<Box>) {
  return Boolean(
    box.paddingTop || box.paddingRight || box.paddingBottom || box.paddingLeft,
  );
}

export function ContentContainer({
  theme,
  children,
}: Children & { theme: EmailTheme }) {
  return (
    <Container
      align={theme.align}
      width={theme.width}
      style={
        React.useContext(CanvasMarkers)
          ? {
              ...containerStyle(theme),
              backgroundColor: theme.contentBackgroundColor,
            }
          : containerStyle(theme)
      }
      {...useMarker('container')}
    >
      {children}
    </Container>
  );
}

export function SectionShell({
  attrs,
  children,
}: Children & { attrs: SectionAttrs }) {
  return (
    <Section style={sectionStyle(attrs)} {...useMarker('section')}>
      {children}
    </Section>
  );
}

export function RowShell({
  attrs,
  columns,
  children,
}: Children & { attrs: RowAttrs; columns: Pick<ColumnAttrs, 'width'>[] }) {
  const width = rowWidth(columns);
  const rowMarker = useMarker('row');
  const wrapperMarker = useMarker('row-wrapper');
  const row = (
    <Row
      align={attrs.align}
      width={width ?? '100%'}
      style={rowTableStyle(width)}
      {...rowMarker}
    >
      {children}
    </Row>
  );
  if (!hasPadding(attrs)) return row;
  return (
    <Section style={blockWrapperStyle(attrs)} {...wrapperMarker}>
      {row}
    </Section>
  );
}

export function ColumnShell({
  attrs,
  children,
}: Children & { attrs: ColumnAttrs }) {
  return (
    <Column
      width={attrs.width ?? undefined}
      valign={attrs.verticalAlign}
      style={columnStyle(attrs)}
    >
      {children}
    </Column>
  );
}

function AlignedBlock({
  box,
  align,
  kind,
  children,
}: Children & { box: Partial<Box>; align: string; kind: string }) {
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
            align={align as 'left'}
            style={{
              ...blockWrapperStyle(box),
              ...(align === 'left' ? {} : { textAlign: align as 'center' }),
            }}
          >
            {children}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

export function ImageBlock({
  attrs,
  themed,
}: {
  attrs: ImageAttrs;
  themed?: Style;
}) {
  const margin =
    attrs.align === 'center'
      ? { marginLeft: 'auto', marginRight: 'auto' }
      : attrs.align === 'right'
        ? { marginLeft: 'auto' }
        : {};
  const image = (
    <Img
      src={attrs.src}
      alt={attrs.alt}
      width={attrs.width ?? undefined}
      height={attrs.height ?? undefined}
      style={{ ...themed, ...imageStyle(attrs), ...margin }}
    />
  );
  const marker = useMarker('image');
  const linked = attrs.href ? (
    <a
      href={attrs.href}
      target="_blank"
      style={{ display: 'block' }}
      {...marker}
    >
      {image}
    </a>
  ) : null;
  if (attrs.align === 'left' && !hasPadding(attrs)) {
    return linked ?? React.cloneElement(image, marker);
  }
  return (
    <AlignedBlock box={attrs} align={attrs.align} kind="image">
      {linked ?? image}
    </AlignedBlock>
  );
}

export function ButtonBlock({
  attrs,
  themed,
  children,
}: Children & { attrs: ButtonAttrs; themed?: Style }) {
  return (
    <AlignedBlock box={attrs} align={attrs.align} kind="button">
      <Button
        className="email-button"
        href={attrs.href}
        style={{ ...themed, ...buttonStyle(attrs) }}
      >
        {children}
      </Button>
    </AlignedBlock>
  );
}

export function DividerBlock({ attrs }: { attrs: DividerAttrs }) {
  return (
    <AlignedBlock box={attrs} align="left" kind="divider">
      <Hr style={dividerStyle(attrs)} />
    </AlignedBlock>
  );
}
