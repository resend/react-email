import type { EmailTheme } from './types';

export const MOBILE_BREAKPOINT = 480;
export const MOBILE_BODY_SIZE = 16;
export const MOBILE_HEADING_CAP = 36;
export const MOBILE_SIDE_PADDING = 16;
const SIDE_PADDING_LIMIT = 24;
const FLUID_IMAGE_MIN = 120;
const SCALED_TEXT_LIMIT = 18;

const round = (value: number) => Math.round(value * 100) / 100;

export function mobileFontSize(size: number, base: number) {
  if (size <= SCALED_TEXT_LIMIT) {
    return round(size * Math.max(1, MOBILE_BODY_SIZE / base));
  }
  return Math.min(size, MOBILE_HEADING_CAP);
}

function styleValue(style: string, prop: string) {
  return new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, 'i').exec(style)?.[1];
}

function pixels(value: string | undefined) {
  const match = value ? /^(-?[\d.]+)px$/.exec(value.trim()) : null;
  return match ? Number(match[1]) : null;
}

function sidePadding(style: string) {
  let left = pixels(styleValue(style, 'padding-left')) ?? 0;
  let right = pixels(styleValue(style, 'padding-right')) ?? 0;
  const shorthand = styleValue(style, 'padding')?.trim().split(/\s+/);
  if (shorthand?.length) {
    const [shortRight, shortLeft] =
      shorthand.length === 1
        ? [shorthand[0], shorthand[0]]
        : shorthand.length === 2 || shorthand.length === 3
          ? [shorthand[1], shorthand[1]]
          : [shorthand[1], shorthand[3]];
    left = Math.max(left, pixels(shortLeft) ?? 0);
    right = Math.max(right, pixels(shortRight) ?? 0);
  }
  return Math.min(left, right);
}

function attribute(attrs: string, name: string) {
  return new RegExp(`\\s${name}="([^"]*)"`).exec(attrs)?.[1];
}

function setAttribute(attrs: string, name: string, value: string) {
  const pattern = new RegExp(`\\s${name}="[^"]*"`);
  return pattern.test(attrs)
    ? attrs.replace(pattern, ` ${name}="${value}"`)
    : `${attrs} ${name}="${value}"`;
}

function fluidImageStyle(style: string, width: number) {
  const kept = style
    .split(';')
    .filter(
      (rule) => rule.trim() && !/^\s*(max-width|width|height)\s*:/i.test(rule),
    );
  return [...kept, 'width:100%', `max-width:${width}px`, 'height:auto'].join(
    ';',
  );
}

export function withMobileRules(html: string, theme: EmailTheme) {
  const sizes = new Map<string, number>();
  const used = new Set<string>();
  const body = html.replace(
    /<([a-zA-Z][a-zA-Z0-9]*)(\s[^<>]*?)?(\/?)>/g,
    (tag, name: string, rawAttrs: string | undefined, selfClose: string) => {
      let attrs = rawAttrs ?? '';
      const lower = name.toLowerCase();
      if (['html', 'head', 'meta', 'style', 'body', 'link'].includes(lower)) {
        return tag;
      }
      let style = attribute(attrs, 'style') ?? '';
      const classes = (attribute(attrs, 'class') ?? '')
        .split(/\s+/)
        .filter(Boolean);
      const size = pixels(styleValue(style, 'font-size'));
      if (size != null) {
        const mobile = mobileFontSize(size, theme.fontSize);
        if (mobile !== size) {
          const key = `m-f${String(size).replace('.', '_')}`;
          sizes.set(key, mobile);
          classes.push(key);
        }
      }
      if (sidePadding(style) > SIDE_PADDING_LIMIT) {
        classes.push('m-px');
        used.add('m-px');
      }
      if (lower === 'img') {
        const width = Number(attribute(attrs, 'width'));
        if (width > FLUID_IMAGE_MIN) {
          style = fluidImageStyle(style, width);
          attrs = setAttribute(attrs, 'style', style);
        } else if (!attribute(attrs, 'width')) {
          classes.push('m-img');
          used.add('m-img');
        }
      }
      const dataId = attribute(attrs, 'data-id');
      if (dataId === '__react-email-column') {
        classes.push('m-col');
        used.add('m-col');
      }
      if (dataId === '__react-email-row') {
        classes.push('m-row');
        used.add('m-row');
      }
      if (lower === 'a' && classes.includes('email-button')) {
        classes.push('m-btn');
        used.add('m-btn');
      }
      if (classes.length)
        attrs = setAttribute(attrs, 'class', classes.join(' '));
      return `<${name}${attrs}${selfClose}>`;
    },
  );
  const rules: string[] = [];
  for (const [key, value] of sizes) {
    rules.push(`.${key}{font-size:${value}px !important}`);
  }
  if (used.has('m-px')) {
    rules.push(
      `.m-px{padding-left:${MOBILE_SIDE_PADDING}px !important;padding-right:${MOBILE_SIDE_PADDING}px !important}`,
    );
  }
  if (used.has('m-img')) {
    rules.push('.m-img{width:100% !important;height:auto !important}');
  }
  if (used.has('m-row')) rules.push('.m-row{width:100% !important}');
  if (used.has('m-col')) {
    rules.push(
      '.m-col{display:block !important;width:100% !important;max-width:100% !important;box-sizing:border-box}',
    );
  }
  if (used.has('m-btn')) {
    rules.push('.m-btn{display:block !important;text-align:center !important}');
  }
  const head = [
    '<meta name="viewport" content="width=device-width, initial-scale=1"/>',
    rules.length
      ? `<style>@media only screen and (max-width:${MOBILE_BREAKPOINT}px){${rules.join('')}}</style>`
      : '',
  ].join('');
  return body.includes('</head>')
    ? body.replace('</head>', `${head}</head>`)
    : body;
}
