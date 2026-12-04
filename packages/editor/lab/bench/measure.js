// Runs inside the page. Collects the measurements behind the 8 fidelity checks
// plus every layout and text box relative to the email container.
window.__measure = (scope, kind) => {
  const q = (sel) => Array.from(scope.querySelectorAll(sel));
  const legacyCanvas = kind === 'legacy-canvas';
  const container = legacyCanvas
    ? scope.querySelector('[data-type="container"]')
    : (scope.querySelector('[data-email="container"]') ??
      q('table').find((t) => /max-width/.test(t.getAttribute('style') ?? '')));
  const origin = container.getBoundingClientRect();
  const box = (el) => {
    const r = el.getBoundingClientRect();
    return {
      x: +(r.left - origin.left).toFixed(1),
      y: +(r.top - origin.top).toFixed(1),
      w: +r.width.toFixed(1),
      h: +r.height.toFixed(1),
    };
  };
  const columns = legacyCanvas
    ? q('[data-type="column"]')
    : q('td[data-id="__react-email-column"]');
  const rows = legacyCanvas
    ? q('[data-type="two-columns"]')
    : Array.from(new Set(columns.map((c) => c.closest('table'))));
  const h1 = scope.querySelector('h1');
  const h3 = scope.querySelector('h3');
  const style = (el) => getComputedStyle(el);
  const fontLoaded = (family) =>
    Array.from(document.fonts).some(
      (f) => f.family.replace(/['"]/g, '') === family && f.status === 'loaded',
    );
  const usesFamily = (el, family) =>
    style(el).fontFamily.replace(/['"]/g, '').split(',')[0].trim() === family;
  const firstInColumn = (column) => column.querySelector('img, h1, h2, h3, p');
  const texts = q('h1, h2, h3, p, img, a').filter((el) =>
    container.contains(el),
  );
  return {
    containerWidth: box(container).w,
    rowGap:
      rows.length > 1
        ? +(box(rows[1]).y - (box(rows[0]).y + box(rows[0]).h)).toFixed(1)
        : null,
    columnWidths: columns.slice(0, 2).map((c) => box(c).w),
    columnVerticalAlign: columns.slice(0, 2).map((c) => style(c).verticalAlign),
    columnContentTops: columns
      .slice(0, 2)
      .map((c) => box(firstInColumn(c)).y - box(c).y),
    serifLoaded: fontLoaded('Instrument Serif'),
    h1UsesSerif: usesFamily(h1, 'Instrument Serif'),
    h3Height: box(h3).h,
    h3Lines: Math.round(box(h3).h / Number.parseFloat(style(h3).lineHeight)),
    headingWeights: [style(h1).fontWeight, style(h3).fontWeight],
    boxes: texts.map((el) => ({ tag: el.tagName.toLowerCase(), ...box(el) })),
  };
};
