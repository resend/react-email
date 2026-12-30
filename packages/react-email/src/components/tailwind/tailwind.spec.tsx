import { pretty, render } from '@react-email/render';
import { ResponsiveColumn, ResponsiveRow } from '@responsive-email/react-email';
import React from 'react';
import plugin from 'tailwindcss/plugin';
import { Body } from '../body/index.js';
import { Button } from '../button/index.js';
import { Column } from '../column/index.js';
import { Head } from '../head/index.js';
import { Heading } from '../heading/index.js';
import { Hr } from '../hr/index.js';
import { Html } from '../html/index.js';
import { Link } from '../link/index.js';
import { Row } from '../row/index.js';
import { Section } from '../section/index.js';
import type { TailwindConfig } from './tailwind.js';
import { pixelBasedPreset, Tailwind } from './tailwind.js';

describe('Tailwind component', () => {
  const headMissingError =
    'Tailwind: <head> not found inside <Tailwind>.\nMove <Head /> inside <Tailwind>, or remove these classes that require a <head>:';

  it('allows for complex children manipulation', async () => {
    const actualOutput = await render(
      <Tailwind>
        <ResponsiveRow>
          <ResponsiveColumn>This is the first column</ResponsiveColumn>
          <ResponsiveColumn>This is the second column</ResponsiveColumn>
        </ResponsiveRow>
      </Tailwind>,
    );
    expect(actualOutput).toMatchInlineSnapshot(
      `"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><!--$--><table align="center" width="100%" border="0" cellPadding="0" cellSpacing="0" role="presentation" style="text-align:center;font-size:0"><tbody><tr><td style="padding:0px 0px 0px 0px"><table align="center" width="100%" border="0" cellPadding="0" cellSpacing="0" role="presentation" style="max-width:300px;display:inline-block;vertical-align:top;font-size:16px;box-sizing:border-box"><tbody><tr><td>This is the first column</td></tr></tbody></table><table align="center" width="100%" border="0" cellPadding="0" cellSpacing="0" role="presentation" style="max-width:300px;display:inline-block;vertical-align:top;font-size:16px;box-sizing:border-box"><tbody><tr><td>This is the second column</td></tr></tbody></table></td></tr></tbody></table><!--/$-->"`,
    );
  });

  it('never writes adjacent closing braces in the <style> so Outlook.com keeps every rule', async () => {
    const actualOutput = await render(
      <Tailwind>
        <Html>
          <Head />
          <Body>
            <a
              className="hover:underline sm:hover:bg-red-200"
              href="https://example.com"
            >
              link
            </a>
            <div className="bg-red-500 sm:bg-green-500">box</div>
            <div className="dark:bg-black">box</div>
          </Body>
        </Html>
      </Tailwind>,
    );
    const styleContent = actualOutput.match(/<style>(.*?)<\/style>/)?.[1];

    expect(styleContent).toContain('@media (min-width:40rem)');
    expect(styleContent).toContain('@media (prefers-color-scheme:dark)');
    expect(styleContent).not.toContain('}}');
  });

  it('uses initial values for variant borders and shadows without fallbacks', async () => {
    const actualOutput = await render(
      <Tailwind>
        <Html>
          <Head />
          <Body>
            <div className="sm:border md:shadow-md">x</div>
            <div className="divide-y">
              <p>a</p>
              <p>b</p>
            </div>
          </Body>
        </Html>
      </Tailwind>,
    );
    const styleContent = actualOutput.match(/<style>(.*?)<\/style>/)?.[1];

    expect(styleContent).toContain(
      ':where(.divide-y>:not(:last-child)){border-bottom-style:solid!important',
    );
    expect(styleContent).toContain('.sm_border{border-style:solid!important');
    expect(styleContent).toContain('.md_shadow-md{box-shadow:');
    expect(styleContent).not.toContain('var(--tw-');
  });

  it('writes the default color of variant shadows in the <style> as rgb() with commas so Gmail keeps every rule', async () => {
    const actualOutput = await render(
      <Tailwind>
        <Html>
          <Head />
          <Body>
            <div className="md:shadow-md md:inset-shadow-sm">box</div>
          </Body>
        </Html>
      </Tailwind>,
    );
    const styleContent = actualOutput.match(/<style>(.*?)<\/style>/)?.[1];

    expect(styleContent).toContain('rgb(0,0,0,0.1)');
    expect(styleContent).not.toContain('rgb(0 0 0');
  });

  describe('variants that Tailwind writes as nested CSS', () => {
    async function styleFor(className: string) {
      const html = await render(
        <Tailwind>
          <Html>
            <Head />
            <Body>
              <div className={className}>content</div>
            </Body>
          </Html>
        </Tailwind>,
      );
      return html.match(/<style>(.*?)<\/style>/)?.[1];
    }

    it.each([
      [
        'hover:underline',
        '@media (hover:hover){.hover_underline:hover{text-decoration-line:underline!important} }',
      ],
      [
        'focus:underline',
        '.focus_underline:focus{text-decoration-line:underline!important}',
      ],
      [
        'first:underline',
        '.first_underline:first-child{text-decoration-line:underline!important}',
      ],
      [
        'hover:focus:underline',
        '@media (hover:hover){.hover_focus_underline:hover:focus{text-decoration-line:underline!important} }',
      ],
      [
        'group-hover:underline',
        '@media (hover:hover){.group-hover_underline:is(:where(.group):hover *){text-decoration-line:underline!important} }',
      ],
      [
        'peer-hover:underline',
        '@media (hover:hover){.peer-hover_underline:is(:where(.peer):hover~*){text-decoration-line:underline!important} }',
      ],
      [
        '[&:hover,&:focus]:underline',
        '.__hover___focus_underline:hover,.__hover___focus_underline:focus{text-decoration-line:underline!important}',
      ],
      [
        '[&:hover,&:focus]:[&_p]:underline',
        ':is(.__hover___focus___p_underline:hover,.__hover___focus___p_underline:focus) p{text-decoration-line:underline!important}',
      ],
    ])('flattens %s into a single rule', async (className, expected) => {
      expect(await styleFor(className)).toBe(expected);
    });

    it.each([
      [
        'sm:dark:bg-[#000]',
        '@media (min-width:40rem) and (prefers-color-scheme:dark){.sm_dark_bg-_000{background-color:rgb(0,0,0)!important} }',
      ],
      [
        'sm:max-lg:bg-[#000]',
        '@media (min-width:40rem) and (max-width:64rem){.sm_max-lg_bg-_000{background-color:rgb(0,0,0)!important} }',
      ],
      [
        'sm:hover:bg-[#000]',
        '@media (min-width:40rem) and (hover:hover){.sm_hover_bg-_000:hover{background-color:rgb(0,0,0)!important} }',
      ],
      [
        'dark:hover:bg-[#000]',
        '@media (prefers-color-scheme:dark) and (hover:hover){.dark_hover_bg-_000:hover{background-color:rgb(0,0,0)!important} }',
      ],
      [
        'sm:dark:hover:bg-[#000]',
        '@media (min-width:40rem) and (prefers-color-scheme:dark) and (hover:hover){.sm_dark_hover_bg-_000:hover{background-color:rgb(0,0,0)!important} }',
      ],
      [
        'md:group-hover:underline',
        '@media (min-width:48rem) and (hover:hover){.md_group-hover_underline:is(:where(.group):hover *){text-decoration-line:underline!important} }',
      ],
      [
        'sm:print:hidden',
        '@media print and (min-width:40rem){.sm_print_hidden{display:none!important} }',
      ],
      [
        '[@media_only_screen]:dark:bg-[#000]',
        '@media only screen and (prefers-color-scheme:dark){._media_only_screen_dark_bg-_000{background-color:rgb(0,0,0)!important} }',
      ],
    ])('combines the media queries of %s with and', async (className, expected) => {
      expect(await styleFor(className)).toBe(expected);
    });

    it.each([
      [
        'not-sm:dark:bg-[#000]',
        '@media not (min-width:40rem){@media (prefers-color-scheme:dark){.not-sm_dark_bg-_000{background-color:rgb(0,0,0)!important} } }',
      ],
      [
        'sm:not-print:hidden',
        '@media (min-width:40rem){@media not print{.sm_not-print_hidden{display:none!important} } }',
      ],
      [
        '[@media_screen]:print:hidden',
        '@media screen{@media print{._media_screen_print_hidden{display:none!important} } }',
      ],
      [
        '[@media(min-width:1px)_or_(max-width:2px)]:dark:bg-[#000]',
        '@media (min-width:1px) or (max-width:2px){@media (prefers-color-scheme:dark){._mediamin-width_1px_or_max-width_2px_dark_bg-_000{background-color:rgb(0,0,0)!important} } }',
      ],
      [
        '[@media(min-width:1px),(max-width:2px)]:dark:bg-[#000]',
        '@media (min-width:1px),(max-width:2px){@media (prefers-color-scheme:dark){._mediamin-width_1px_max-width_2px_dark_bg-_000{background-color:rgb(0,0,0)!important} } }',
      ],
      [
        'sm:supports-[display:grid]:grid',
        '@media (min-width:40rem){@supports (display:grid){.sm_supports-display_grid_grid{display:grid!important} } }',
      ],
    ])('keeps the at-rules of %s separate when "and" would change their meaning', async (className, expected) => {
      expect(await styleFor(className)).toBe(expected);
    });

    it.each([
      [
        '@sm:underline',
        '@container (min-width:24rem){._sm_underline{text-decoration-line:underline!important} }',
      ],
      [
        '@sm:hover:underline',
        '@container (min-width:24rem){@media (hover:hover){._sm_hover_underline:hover{text-decoration-line:underline!important} } }',
      ],
      [
        'sm:@md:underline',
        '@media (min-width:40rem){@container (min-width:28rem){.sm__md_underline{text-decoration-line:underline!important} } }',
      ],
      [
        'starting:opacity-0',
        '@starting-style{.starting_opacity-0{opacity:0%!important} }',
      ],
    ])('moves the other at-rules of %s out of the rule', async (className, expected) => {
      expect(await styleFor(className)).toBe(expected);
    });

    it.each([
      [
        '[&_p]:underline',
        '__p_underline',
        '.__p_underline p{text-decoration-line:underline!important}',
      ],
      [
        '[&>p]:underline',
        '_gtp_underline',
        '._gtp_underline>p{text-decoration-line:underline!important}',
      ],
      [
        'aria-hidden:hidden',
        'aria-hidden_hidden',
        '.aria-hidden_hidden[aria-hidden="true"]{display:none!important}',
      ],
      [
        '[&.active]:underline',
        '__active_underline',
        '.__active_underline.active{text-decoration-line:underline!important}',
      ],
    ])('keeps %s conditional instead of inlining it', async (className, sanitizedClassName, expectedStyle) => {
      const html = await render(
        <Tailwind>
          <Html>
            <Head />
            <Body>
              <div className={className}>content</div>
            </Body>
          </Html>
        </Tailwind>,
      );

      expect(html).toContain(
        `<div class="${sanitizedClassName}">content</div>`,
      );
      expect(html.match(/<style>(.*?)<\/style>/)?.[1]).toBe(expectedStyle);
    });

    it.each([
      [
        '*:underline',
        '__underline',
        ':is(.__underline>*){text-decoration-line:underline!important}',
      ],
      [
        '**:underline',
        '___underline',
        ':is(.___underline *){text-decoration-line:underline!important}',
      ],
      [
        'in-focus:underline',
        'in-focus_underline',
        ':where(*:focus) .in-focus_underline{text-decoration-line:underline!important}',
      ],
      [
        'sm:*:underline',
        'sm___underline',
        '@media (min-width:40rem){:is(.sm___underline>*){text-decoration-line:underline!important} }',
      ],
      [
        'divide-[#f00]',
        'divide-_f00',
        ':where(.divide-_f00>:not(:last-child)){border-color:rgb(255,0,0)!important}',
      ],
    ])('keeps %s, whose nested rule does not start with &', async (className, residualClass, expected) => {
      const html = await render(
        <Tailwind>
          <Html>
            <Head />
            <Body>
              <div className={className}>content</div>
            </Body>
          </Html>
        </Tailwind>,
      );

      expect(html).toContain(`<div class="${residualClass}">content</div>`);
      expect(html.match(/<style>(.*?)<\/style>/)?.[1]).toBe(expected);
    });

    it('inlines the declarations of a custom utility and flattens its nested rules', async () => {
      const html = await render(
        <Tailwind utility=".link-swap { color: #f00; &:hover { color: #00f; } }">
          <Html>
            <Head />
            <Body>
              <div className="link-swap">content</div>
            </Body>
          </Html>
        </Tailwind>,
      );

      expect(html).toContain(
        '<div class="link-swap" style="color:rgb(255,0,0)">',
      );
      expect(html.match(/<style>(.*?)<\/style>/)?.[1]).toBe(
        '.link-swap:hover{color:rgb(0,0,255)!important}',
      );
    });
  });

  it('works with blocklist', async () => {
    const actualOutput = await render(
      <Tailwind
        config={{
          blocklist: ['bg-blue-600'],
        }}
      >
        <Head />
        <body>
          <button type="button" className="bg-blue-600 md:p-4">
            Click me
          </button>
        </body>
      </Tailwind>,
      { pretty: true },
    );

    expect(actualOutput).toMatchInlineSnapshot(`
      "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
      <head>
        <meta content="text/html; charset=UTF-8" http-equiv="Content-Type" />
        <meta name="x-apple-disable-message-reformatting" />
        <style>
          @media (min-width:48rem){.md_p-4{padding:1rem!important} }
        </style>
      </head>
      <body>
        <!--$--><!--head--><!--body--><button
          type="button"
          class="bg-blue-600 md_p-4">
          Click me</button
        ><!--/$-->
      </body>
      "
    `);
  });

  it('works with shadows', async () => {
    expect(
      await render(
        <Tailwind>
          <div className="shadow-[#555] shadow">shadow around here</div>
        </Tailwind>,
      ).then(pretty),
    ).toMatchInlineSnapshot(`
      "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
      <!--$-->
      <div
        style="box-shadow:0 0 rgb(0,0,0,0),0 0 rgb(0,0,0,0),0 0 rgb(0,0,0,0),0 0 rgb(0,0,0,0),0 1px 3px 0 rgb(85,85,85),0 1px 2px -1px rgb(85,85,85)">
        shadow around here
      </div>
      <!--/$-->
      "
    `);
  });

  it('inlines colors with an alpha or an opacity as a plain rgb()', async () => {
    const html = await render(
      <Tailwind>
        <div className="shadow-lg shadow-[#ff000080]">alpha color</div>
        <div className="shadow-lg/50 shadow-red-500/40">opacity modifier</div>
        <div className="bg-[#ff000080]/50">background</div>
        <div className="shadow-lg/20">default color</div>
      </Tailwind>,
    );
    const document = new DOMParser().parseFromString(html, 'text/html');
    const [alphaColor, opacityModifier, background, defaultColor] =
      document.querySelectorAll('div');

    expect(html).not.toContain('color-mix');
    expect(html).not.toContain('oklab');
    expect(alphaColor?.getAttribute('style')).toContain(
      'rgb(255,0,0,0.5019607843137255)',
    );
    expect(opacityModifier?.getAttribute('style')).toContain(
      'rgb(251,44,54,0.2)',
    );
    expect(background?.getAttribute('style')).toBe(
      'background-color:rgb(255,0,0,0.25098039215686274)',
    );
    expect(defaultColor?.getAttribute('style')).toContain('rgb(0,0,0,0.2)');
  });

  it('resolves variables nested inside the definitions of other variables', async () => {
    const html = await render(
      <Tailwind>
        <div className="shadow-md ring-2">default shadow color</div>
      </Tailwind>,
    );

    expect(html).not.toContain('var(');
    expect(html).toContain('0 4px 6px -1px rgb(0,0,0,0.1)');
    expect(html).toContain('currentcolor');
  });

  it("uses each element's default shadow and ring colors independently", async () => {
    const html = await render(
      <Tailwind>
        <div className="shadow-md ring-2">card</div>
        <div className="shadow-red-500 ring-blue-500">button</div>
      </Tailwind>,
    );

    expect(html).not.toContain('var(');
    expect(html).toContain('0 4px 6px -1px rgb(0,0,0,0.1)');
    expect(html).toContain('currentcolor');
  });

  it('preserves local colors without changing a sibling with the same utilities', async () => {
    const html = await render(
      <Tailwind>
        <div className="shadow-md ring-2 shadow-[#ff0000] ring-[#0000ff]">
          colored
        </div>
        <div className="shadow-md ring-2">default</div>
      </Tailwind>,
    );
    const document = new DOMParser().parseFromString(html, 'text/html');
    const [colored, defaultElement] = document.querySelectorAll('div');

    expect(html).not.toContain('var(');
    expect(colored?.style.boxShadow).toContain('rgb(255,0,0');
    expect(colored?.style.boxShadow).toContain('rgb(0,0,255');
    expect(defaultElement?.style.boxShadow).toContain('rgb(0,0,0,0.1)');
    expect(defaultElement?.style.boxShadow).toContain('currentcolor');
    expect(defaultElement?.style.boxShadow).not.toContain('rgb(255,0,0');
  });

  it('resolves theme values passed through utility variables', async () => {
    const html = await render(
      <Tailwind>
        <Head />
        <div className="bg-linear-to-r from-red-500 via-green-500 to-blue-500">
          gradient
        </div>
        <div className="shadow-md shadow-red-500 ring-2 ring-blue-500">
          colored
        </div>
        <div className="blur-sm translate-x-2">transformed</div>
        <div className="mask-b-from-6 mask-t-from-red-600">masked</div>
      </Tailwind>,
    );
    const document = new DOMParser().parseFromString(html, 'text/html');
    const [gradient, colored, transformed, masked] =
      document.querySelectorAll('div');

    expect(html).not.toContain('var(');
    expect(gradient?.getAttribute('style')).toContain(
      'linear-gradient(to right,rgb(251,44,54) 0%,rgb(0,201,80) 50%,rgb(43,127,255) 100%)',
    );
    expect(colored?.getAttribute('style')).toContain('rgb(251,44,54');
    expect(colored?.getAttribute('style')).toContain('rgb(43,127,255)');
    expect(transformed?.getAttribute('style')).toContain('filter:blur(8px)');
    expect(transformed?.getAttribute('style')).toContain('translate:0.5rem 0');
    expect(masked?.getAttribute('style')).toContain(
      'linear-gradient(to bottom,black 1.5rem,transparent 100%)',
    );
    expect(masked?.getAttribute('style')).toContain(
      'linear-gradient(to top,rgb(231,0,11) 0%,transparent 100%)',
    );
  });

  it('uses values that another class on the element defines', async () => {
    const html = await render(
      <Tailwind>
        <p className="text-shadow-lg text-shadow-red-500">colored</p>
        <p className="text-shadow-lg">default</p>
        <p className="leading-[24px] text-sm">leading</p>
        <div className="bg-radial-[at_25%_25%] from-red-500 to-blue-500">
          gradient
        </div>
      </Tailwind>,
    );
    const document = new DOMParser().parseFromString(html, 'text/html');
    const [colored, defaultShadow, leading] = document.querySelectorAll('p');
    const gradient = document.querySelector('div');

    expect(html).not.toContain('var(');
    expect(colored?.getAttribute('style')).toContain('rgb(251,44,54');
    expect(defaultShadow?.getAttribute('style')).toContain('rgb(0,0,0,0.1)');
    expect(defaultShadow?.getAttribute('style')).not.toContain('rgb(251,44,54');
    expect(leading?.getAttribute('style')).toContain('line-height:24px');
    expect(gradient?.getAttribute('style')).toContain(
      'radial-gradient(at 25% 25%,rgb(251,44,54) 0%,rgb(43,127,255) 100%)',
    );
  });

  it('does not depend on classes added by earlier renders', async () => {
    const config: TailwindConfig = { theme: { extend: {} } };
    const defaults = (
      <Tailwind config={config}>
        <p className="text-shadow-lg">text</p>
        <p className="text-sm">leading</p>
      </Tailwind>
    );
    const before = await render(defaults);
    await render(
      <Tailwind config={config}>
        <p className="text-shadow-lg text-shadow-red-500">text</p>
        <p className="leading-[24px] text-sm">leading</p>
      </Tailwind>,
    );

    expect(await render(defaults)).toBe(before);
  });

  it('does not use hover shadow colors for the inline default', async () => {
    const html = await render(
      <Tailwind>
        <Head />
        <div className="shadow-md hover:shadow-red-500">card</div>
      </Tailwind>,
    );

    expect(html).not.toContain('var(');
    expect(html).toContain('0 4px 6px -1px rgb(0,0,0,0.1)');
    expect(html).toContain('hover_shadow-red-500');
  });

  it('works with class manipulation done on components', async () => {
    const MyComponnt = (props: {
      className?: string;
      style?: React.CSSProperties;
    }) => {
      expect(
        props.style,
        'styles should not be generated for a component',
      ).toBeUndefined();
      expect(props.className).toBe('p-4 text-blue-400');
      return (
        <div
          className={`${props.className} bg-red-500`}
          style={{ ...props.style, padding: '4px' }}
        />
      );
    };

    expect(
      await render(
        <Tailwind>
          <MyComponnt className="p-4 text-blue-400" />
        </Tailwind>,
      ),
    ).toMatchInlineSnapshot(
      `"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><!--$--><div style="padding:4px;color:rgb(81,162,255);background-color:rgb(251,44,54)"></div><!--/$-->"`,
    );
  });

  it("works properly with 'no-underline'", async () => {
    const actualOutput = await render(
      <Html>
        <body>
          <Tailwind>
            <p className="text-[14px] text-black leading-[24px]">
              or copy and paste this URL into your browser:{' '}
              <Link
                className="other text-blue-600 no-underline"
                href="https://react.email"
              >
                https://react.email
              </Link>
            </p>
            <p className="text-[14px] text-black leading-[24px]">
              or copy and paste this URL into your browser:{' '}
              <Link
                className="text-blue-600 no-underline"
                href="https://react.email"
              >
                https://react.email
              </Link>
            </p>
          </Tailwind>
        </body>
      </Html>,
    );
    expect(actualOutput).toMatchInlineSnapshot(
      `"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><html dir="ltr" lang="en"><head></head><body><!--$--><!--html--><!--body--><p style="font-size:14px;color:rgb(0,0,0);line-height:24px">or copy and paste this URL into your browser:<!-- --> <a class="other" href="https://react.email" style="color:rgb(21,93,252);text-decoration-line:none" target="_blank">https://react.email</a></p><p style="font-size:14px;color:rgb(0,0,0);line-height:24px">or copy and paste this URL into your browser:<!-- --> <a href="https://react.email" style="color:rgb(21,93,252);text-decoration-line:none" target="_blank">https://react.email</a></p><!--/$--></body></html>"`,
    );
  });

  it('renders children with inline Tailwind styles', async () => {
    const actualOutput = await render(
      <Tailwind>
        <div className="bg-white" />
      </Tailwind>,
    );

    expect(actualOutput).toMatchInlineSnapshot(
      `"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><!--$--><div style="background-color:rgb(255,255,255)"></div><!--/$-->"`,
    );
  });

  test('<Button className="px-3 py-2 mt-8 text-sm text-gray-200 bg-blue-600 rounded-md">', async () => {
    const actualOutput = await render(
      <Tailwind>
        <Button className="mt-8 rounded-md bg-blue-600 px-3 py-2 text-gray-200 text-sm">
          Testing button
        </Button>
        Testing
      </Tailwind>,
    );

    expect(actualOutput).toMatchInlineSnapshot(
      `"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><!--$--><a style="line-height:1.4285714285714286;text-decoration:none;display:inline-block;max-width:100%;mso-padding-alt:0px;margin-top:2rem;border-radius:0.375rem;background-color:rgb(21,93,252);padding-right:12px;padding-left:12px;padding-bottom:8px;padding-top:8px;color:rgb(229,231,235);font-size:0.875rem" target="_blank"><span><!--[if mso]><i style="mso-font-width:300%;mso-text-raise:12px" hidden>&#8202;&#8202;</i><![endif]--></span><span style="max-width:100%;display:inline-block;line-height:120%;mso-padding-alt:0px;mso-text-raise:6px">Testing button</span><span><!--[if mso]><i style="mso-font-width:300%" hidden>&#8202;&#8202;&#8203;</i><![endif]--></span></a>Testing<!--/$-->"`,
    );
  });

  it('works with custom components with fragment at the root', async () => {
    const Wrapper = (props: { children: React.ReactNode }) => {
      return <Tailwind>{props.children}</Tailwind>;
    };

    const Brand = () => {
      return (
        <>
          <div className="p-[20px]">
            <p className="font-bold text-[50px]">React Email</p>
          </div>
          <div className="p-[20px]">
            <p className="font-bold text-[50px]">React Email</p>
          </div>
        </>
      );
    };

    const EmailTemplate = () => {
      return (
        <Wrapper>
          <div className="mt-[100px] text-[50px] leading-[1]">Hello world</div>
          <Brand />
        </Wrapper>
      );
    };

    const actualOutput = await render(EmailTemplate());

    expect(actualOutput).toMatchInlineSnapshot(
      `"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><!--$--><div style="margin-top:100px;font-size:50px;line-height:1">Hello world</div><div style="padding:20px"><p style="font-weight:700;font-size:50px">React Email</p></div><div style="padding:20px"><p style="font-weight:700;font-size:50px">React Email</p></div><!--/$-->"`,
    );
  });

  it("doesn't generate styles from text", async () => {
    expect(
      await render(<Tailwind>container bg-red-500 bg-blue-300</Tailwind>),
    ).toMatchInlineSnapshot(
      `"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><!--$-->container bg-red-500 bg-blue-300<!--/$-->"`,
    );
  });

  it('works with components that return children', async () => {
    const Wrapper = (props: { children: React.ReactNode }) => {
      return <Tailwind>{props.children}</Tailwind>;
    };

    const Brand = () => {
      return (
        <div className="p-[20px]">
          <p className="font-bold text-[50px]">React Email</p>
        </div>
      );
    };

    const EmailTemplate = () => {
      return (
        <Wrapper>
          <div className="mt-[100px] text-[50px] leading-[1]">Hello world</div>
          <Brand />
        </Wrapper>
      );
    };

    const actualOutput = await render(EmailTemplate());

    expect(actualOutput).toMatchInlineSnapshot(
      `"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><!--$--><div style="margin-top:100px;font-size:50px;line-height:1">Hello world</div><div style="padding:20px"><p style="font-weight:700;font-size:50px">React Email</p></div><!--/$-->"`,
    );
  });

  it('works with Heading component', async () => {
    const EmailTemplate = () => {
      return (
        <Tailwind>
          Hello
          <Heading>My testing heading</Heading>
          friends
        </Tailwind>
      );
    };

    expect(await render(<EmailTemplate />)).toMatchInlineSnapshot(
      `"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><!--$-->Hello<h1>My testing heading</h1>friends<!--/$-->"`,
    );
  });

  it('routes Tailwind padding on <Section> to the inner <td>', async () => {
    const html = await render(
      <Tailwind>
        <Section className="bg-white p-4">x</Section>
      </Tailwind>,
    );

    expect(html).toContain('<td style="padding:1rem">');
    expect(html).not.toMatch(/<table[^>]*style="[^"]*padding:1rem/);
  });

  it('routes responsive padding classes on <Section> to the inner <td>', async () => {
    const html = await render(
      <Tailwind>
        <Head />
        <Section className="max-sm:px-5 max-sm:bg-red-500 px-9">x</Section>
      </Tailwind>,
    );

    expect(html).toMatchInlineSnapshot(
      `"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><head><meta content="text/html; charset=UTF-8" http-equiv="Content-Type"/><meta name="x-apple-disable-message-reformatting"/><style>@media (max-width:40rem){.max-sm_bg-red-500{background-color:rgb(251,44,54)!important} }@media (max-width:40rem){.max-sm_px-5{padding-right:1.25rem!important;padding-left:1.25rem!important} }</style></head><!--$--><!--head--><table align="center" width="100%" border="0" cellPadding="0" cellSpacing="0" role="presentation" class="max-sm_bg-red-500"><tbody><tr><td class="max-sm_px-5" style="padding-right:2.25rem;padding-left:2.25rem">x</td></tr></tbody></table><!--/$-->"`,
    );
  });

  it('inlines Tailwind classes on <Column> onto its <td>', async () => {
    const html = await render(
      <Tailwind>
        <Row>
          <Column className="bg-white p-4">x</Column>
        </Row>
      </Tailwind>,
    );

    expect(html).toMatch(
      /<td[^>]*data-id="__react-email-column"[^>]*style="[^"]*padding:1rem/,
    );
  });

  it('inlines Tailwind classes on <Row> onto its <table>', async () => {
    const html = await render(
      <Tailwind>
        <Row className="bg-white p-4">
          <Column>x</Column>
        </Row>
      </Tailwind>,
    );

    expect(html).toMatch(
      /<table[^>]*role="presentation"[^>]*style="[^"]*padding:1rem/,
    );
  });

  it('works with components that use React.forwardRef', async () => {
    const Wrapper = (props: { children: React.ReactNode }) => {
      return <Tailwind>{props.children}</Tailwind>;
    };

    const Brand = React.forwardRef<HTMLDivElement>((ref, props) => {
      return (
        <div
          className="p-[20px]"
          ref={ref as React.LegacyRef<HTMLDivElement>}
          {...props}
        >
          <p className="font-bold text-[50px]">React Email</p>
        </div>
      );
    });
    Brand.displayName = 'Brand';

    const EmailTemplate = () => {
      return (
        <Wrapper>
          <div className="mt-[100px] text-[50px] leading-[1]">Hello world</div>
          <Brand />
        </Wrapper>
      );
    };

    const actualOutput = await render(EmailTemplate());

    expect(actualOutput).toMatchInlineSnapshot(
      `"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><!--$--><div style="margin-top:100px;font-size:50px;line-height:1">Hello world</div><div style="padding:20px"><p style="font-weight:700;font-size:50px">React Email</p></div><!--/$-->"`,
    );
  });

  it('uses background image', async () => {
    const actualOutput = await render(
      <Tailwind>
        <div className="bg-[url(https://example.com/image.png)]" />
      </Tailwind>,
    );

    expect(actualOutput).toMatchInlineSnapshot(
      `"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><!--$--><div style="background-image:url(https://example.com/image.png)"></div><!--/$-->"`,
    );
  });

  it('does not override inline styles with Tailwind styles', async () => {
    const actualOutput = await render(
      <Tailwind>
        <div
          className="bg-black text-[16px]"
          style={{ backgroundColor: 'red', fontSize: '12px' }}
        />
      </Tailwind>,
    );

    expect(actualOutput).toMatchInlineSnapshot(
      `"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><!--$--><div style="background-color:red;font-size:12px"></div><!--/$-->"`,
    );
  });

  it('overrides component styles with Tailwind styles', async () => {
    const actualOutput = await render(
      <Tailwind>
        <Hr className="w-12" />
      </Tailwind>,
    );

    expect(actualOutput).toMatchInlineSnapshot(
      `"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><!--$--><hr style="width:3rem;border:none;border-color:transparent;border-top:1px solid #eaeaea"/><!--/$-->"`,
    );
  });

  it('preserves mso styles', async () => {
    const actualOutput = await render(
      <Html>
        <Tailwind>
          <Head />
          <span
            dangerouslySetInnerHTML={{
              __html: `<!--[if mso]><i style="letter-spacing: 10px;mso-font-width:-100%;" hidden>&nbsp;</i><![endif]-->`,
            }}
          />
          <div className="custom-class bg-white sm:bg-red-50 sm:text-sm md:text-lg" />
        </Tailwind>
      </Html>,
    ).then(pretty);

    expect(actualOutput).toMatchInlineSnapshot(`
      "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
      <html dir="ltr" lang="en">
        <head>
          <meta content="text/html; charset=UTF-8" http-equiv="Content-Type" />
          <meta name="x-apple-disable-message-reformatting" />
          <style>
            @media (min-width:40rem){.sm_bg-red-50{background-color:rgb(254,242,242)!important} }@media (min-width:40rem){.sm_text-sm{font-size:0.875rem!important;line-height:1.4285714285714286!important} }@media (min-width:48rem){.md_text-lg{font-size:1.125rem!important;line-height:1.5555555555555556!important} }
          </style></head
        ><!--$--><!--html--><!--head--><span
          ><!--[if mso]><i style="letter-spacing: 10px;mso-font-width:-100%;" hidden>&nbsp;</i><![endif]--></span
        >
        <div
          class="custom-class sm_bg-red-50 sm_text-sm md_text-lg"
          style="background-color:rgb(255,255,255)"></div>
        <!--/$-->
      </html>
      "
    `);
  });

  // See https://github.com/resend/react-email/issues/2388
  it('properly does not inline custom utilities', async () => {
    const actualOutput = await render(
      <Tailwind
        config={{
          plugins: [
            plugin(({ addUtilities }) => {
              addUtilities({
                '.text-body': {
                  '@apply text-[green] dark:text-[orange]': {},
                },
              });
            }),
          ],
        }}
      >
        <Html>
          <Head />
          <Body className="text-body">this is the body</Body>
        </Html>
      </Tailwind>,
    );

    expect(actualOutput).toMatchInlineSnapshot(
      `"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><html dir="ltr" lang="en"><head><meta content="text/html; charset=UTF-8" http-equiv="Content-Type"/><meta name="x-apple-disable-message-reformatting"/><style>@media (prefers-color-scheme:dark){.text-body{color:orange!important} }</style></head><body class="text-body" dir="ltr" lang="en"><!--$--><!--html--><!--head--><!--body--><table border="0" width="100%" cellPadding="0" cellSpacing="0" role="presentation" align="center"><tbody><tr><td dir="ltr" lang="en" style="color:green">this is the body</td></tr></tbody></table><!--/$--></body></html>"`,
    );
  });

  // See https://github.com/resend/react-email/pull/3594
  it('does not leak a bare nested group/peer rule into the <head> <style>', async () => {
    const html = await render(
      <Html>
        <Tailwind>
          <Head />
          <div className="group">
            <a className="group-hover:underline" href="https://react.email">
              link
            </a>
          </div>
        </Tailwind>
      </Html>,
    ).then(pretty);

    expect(html).toMatchInlineSnapshot(`
      "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
      <html dir="ltr" lang="en">
        <head>
          <meta content="text/html; charset=UTF-8" http-equiv="Content-Type" />
          <meta name="x-apple-disable-message-reformatting" />
          <style>
            @media (hover:hover){.group-hover_underline:is(:where(.group):hover *){text-decoration-line:underline!important} }
          </style></head
        ><!--$--><!--html--><!--head-->
        <div class="group">
          <a class="group-hover_underline" href="https://react.email">link</a>
        </div>
        <!--/$-->
      </html>
      "
    `);
  });

  it('recognizes custom responsive screen', async () => {
    const actualOutput = await render(
      <Html>
        <Tailwind
          config={{
            theme: {
              screens: {
                sm: { min: '640px' },
                md: { min: '768px' },
                lg: { min: '1024px' },
                xl: { min: '1280px' },
                '2xl': { min: '1536px' },
              },
            },
          }}
        >
          <Head />
          <div className="bg-red-100 xl:bg-green-500">Test</div>
          <div className="2xl:bg-blue-500">Test</div>
        </Tailwind>
      </Html>,
    ).then(pretty);

    expect(actualOutput).toMatchInlineSnapshot(`
      "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
      <html dir="ltr" lang="en">
        <head>
          <meta content="text/html; charset=UTF-8" http-equiv="Content-Type" />
          <meta name="x-apple-disable-message-reformatting" />
          <style>
            @media (min-width:1280px){.xl_bg-green-500{background-color:rgb(0,201,80)!important} }@media (min-width:1536px){.twoxl_bg-blue-500{background-color:rgb(43,127,255)!important} }
          </style></head
        ><!--$--><!--html--><!--head-->
        <div class="xl_bg-green-500" style="background-color:rgb(255,226,226)">
          Test
        </div>
        <div class="twoxl_bg-blue-500">Test</div>
        <!--/$-->
      </html>
      "
    `);
  });

  it('works with calc() with + sign', async () => {
    const actualOutput = await render(
      <Tailwind>
        <head />
        <div className="max-h-[calc(50px+3rem)] bg-red-100 lg:max-h-[calc(50px+5rem)]">
          <div className="h-[200px]">something tall</div>
        </div>
      </Tailwind>,
    ).then(pretty);

    expect(actualOutput).toMatchInlineSnapshot(`
      "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
      <head>
        <style>
          @media (min-width:64rem){.lg_max-h-calc50pxplus5rem{max-height:calc(50px + 5rem)!important} }
        </style></head
      ><!--$--><!--head-->
      <div
        class="lg_max-h-calc50pxplus5rem"
        style="max-height:calc(50px + 3rem);background-color:rgb(255,226,226)">
        <div style="height:200px">something tall</div>
      </div>
      <!--/$-->
      "
    `);
  });

  describe('with non-inlinable styles', () => {
    /*
      This test is because of https://github.com/resend/react-email/issues/1112
      which was being caused because we required to, either have our <Head> component,
      or a <head> element directly inside the <Tailwind> component for media queries to be applied
      onto. The problem with this approach was that the check to see if an element was an instance of
      the <Head> component fails after minification as we did it by the function name.

      The best solution is to check for the Head element on arbitrarily deep levels of the React tree
      and apply the styles there. This also fixes the issue where it would not be allowed to use
      Tailwind classes on the <html> element as the <head> would be required directly bellow Tailwind.
    */
    it('works with arbitrarily deep (in the React tree) <head> elements', async () => {
      expect(
        await render(
          <Tailwind>
            <html lang="en">
              <head />
              <body>
                <div className="bg-red-200 sm:bg-red-300 md:bg-red-400 lg:bg-red-500" />
              </body>
            </html>
          </Tailwind>,
        ).then(pretty),
      ).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <html lang="en">
          <head>
            <style>
              @media (min-width:40rem){.sm_bg-red-300{background-color:rgb(255,162,162)!important} }@media (min-width:48rem){.md_bg-red-400{background-color:rgb(255,100,103)!important} }@media (min-width:64rem){.lg_bg-red-500{background-color:rgb(251,44,54)!important} }
            </style>
          </head>
          <body>
            <!--$--><!--html--><!--head--><!--body-->
            <div
              class="sm_bg-red-300 md_bg-red-400 lg_bg-red-500"
              style="background-color:rgb(255,201,201)"></div>
            <!--/$-->
          </body>
        </html>
        "
      `);

      const MyHead = (props: Record<string, any>) => {
        return <head {...props} />;
      };

      expect(
        await render(
          <Tailwind>
            <html lang="en">
              <MyHead />
              <body>
                <div className="bg-red-200 sm:bg-red-300 md:bg-red-400 lg:bg-red-500" />
              </body>
            </html>
          </Tailwind>,
        ),
      ).toMatchInlineSnapshot(
        `"<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><html lang="en"><head><style>@media (min-width:40rem){.sm_bg-red-300{background-color:rgb(255,162,162)!important} }@media (min-width:48rem){.md_bg-red-400{background-color:rgb(255,100,103)!important} }@media (min-width:64rem){.lg_bg-red-500{background-color:rgb(251,44,54)!important} }</style></head><body><!--$--><!--html--><!--head--><!--body--><div class="sm_bg-red-300 md_bg-red-400 lg_bg-red-500" style="background-color:rgb(255,201,201)"></div><!--/$--></body></html>"`,
      );
    });

    it('handles non-inlinable styles in custom utilities', async () => {
      const actualOutput = await render(
        <html lang="en">
          <Tailwind
            config={{
              plugins: [
                {
                  handler: (api) => {
                    api.addUtilities({
                      '.text-body': {
                        '@apply text-[green] sm:text-[darkgreen]': {},
                      },
                    });
                  },
                },
              ],
            }}
          >
            <head />
            <body>
              <div className="text-body" />
            </body>
          </Tailwind>
        </html>,
      ).then(pretty);
      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <html lang="en">
          <head>
            <style>
              @media (min-width:40rem){.text-body{color:darkgreen!important} }
            </style>
          </head>
          <body>
            <!--$--><!--html--><!--head--><!--body-->
            <div class="text-body" style="color:green"></div>
            <!--/$-->
          </body>
        </html>
        "
      `);
    });

    it('adds css to <head/> and keep class names', async () => {
      const actualOutput = await render(
        <html lang="en">
          <Tailwind>
            <head />
            <body>
              <div className="bg-red-200 hover:bg-red-600 focus:bg-red-700 sm:bg-red-300 sm:hover:bg-red-200 md:bg-red-400 lg:bg-red-500" />
            </body>
          </Tailwind>
        </html>,
      ).then(pretty);

      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <html lang="en">
          <head>
            <style>
              @media (hover:hover){.hover_bg-red-600:hover{background-color:rgb(231,0,11)!important} }.focus_bg-red-700:focus{background-color:rgb(193,0,7)!important}@media (min-width:40rem){.sm_bg-red-300{background-color:rgb(255,162,162)!important} }@media (min-width:40rem) and (hover:hover){.sm_hover_bg-red-200:hover{background-color:rgb(255,201,201)!important} }@media (min-width:48rem){.md_bg-red-400{background-color:rgb(255,100,103)!important} }@media (min-width:64rem){.lg_bg-red-500{background-color:rgb(251,44,54)!important} }
            </style>
          </head>
          <body>
            <!--$--><!--html--><!--head--><!--body-->
            <div
              class="hover_bg-red-600 focus_bg-red-700 sm_bg-red-300 sm_hover_bg-red-200 md_bg-red-400 lg_bg-red-500"
              style="background-color:rgb(255,201,201)"></div>
            <!--/$-->
          </body>
        </html>
        "
      `);
    });

    it('throws error when used without the head and with media query class names very deeply nested', async () => {
      const Component1 = (props: Record<string, any>) => {
        return (
          <div {...props} className="h-30 w-40 sm:h-10 sm:w-10">
            {props.children}
          </div>
        );
      };
      const Component2 = (props: Record<string, any>) => {
        return (
          <div {...props}>
            <Component1>{props.children}</Component1>
          </div>
        );
      };
      const Component3 = (props: Record<string, any>) => {
        return (
          <div {...props}>
            <Component2>{props.children}</Component2>
          </div>
        );
      };

      function renderComplexEmailWithoutHead() {
        return render(
          <Tailwind>
            <div className="bg-red-300">
              <Component3 className="random-classname w-full">
                <div className="w-50">Testing</div>
              </Component3>
            </div>
          </Tailwind>,
        );
      }

      await expect(renderComplexEmailWithoutHead).rejects.toThrow(
        `${headMissingError} sm:h-10 sm:w-10.`,
      );
    });

    it('works with relatively complex media query utilities', async () => {
      const Email = () => {
        return (
          <Tailwind>
            <Head />
            <p className="text-blue-700 max-sm:text-red-600">I am some text</p>
          </Tailwind>
        );
      };

      expect(await render(<Email />).then(pretty)).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <head>
          <meta content="text/html; charset=UTF-8" http-equiv="Content-Type" />
          <meta name="x-apple-disable-message-reformatting" />
          <style>
            @media (max-width:40rem){.max-sm_text-red-600{color:rgb(231,0,11)!important} }
          </style></head
        ><!--$--><!--head-->
        <p class="max-sm_text-red-600" style="color:rgb(20,71,230)">I am some text</p>
        <!--/$-->
        "
      `);
    });

    it('throws a clear error when <Head> is outside <Tailwind> and dark: classes are used', async () => {
      function renderEmailWithHeadOutsideTailwind() {
        return render(
          <Html>
            <Head />
            <Tailwind>
              <Body className="dark:bg-white dark:text-gray-100">
                this is the body
              </Body>
            </Tailwind>
          </Html>,
        );
      }

      await expect(renderEmailWithHeadOutsideTailwind).rejects.toThrow(
        `${headMissingError} dark:bg-white dark:text-gray-100.`,
      );
    });

    it('throws an error when used without a <head/>', async () => {
      function noHead() {
        return render(
          <Tailwind>
            <html lang="en">
              {/* <Head></Head> */}
              <div className="bg-red-200 sm:bg-red-500" />
            </html>
          </Tailwind>,
        ).then(pretty);
      }
      await expect(noHead).rejects.toThrow(
        `${headMissingError} sm:bg-red-500.`,
      );
    });

    it('persists existing <head/> elements', async () => {
      const actualOutput = await render(
        <html lang="en">
          <Tailwind>
            <head>
              <style />
              <link />
            </head>
            <body>
              <div className="bg-red-200 sm:bg-red-500" />
            </body>
          </Tailwind>
        </html>,
      ).then(pretty);

      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <html lang="en">
          <head>
            <style>
              @media (min-width:40rem){.sm_bg-red-500{background-color:rgb(251,44,54)!important} }
            </style>
            <style></style>
            <link />
          </head>
          <body>
            <!--$--><!--html--><!--head--><!--body-->
            <div class="sm_bg-red-500" style="background-color:rgb(255,201,201)"></div>
            <!--/$-->
          </body>
        </html>
        "
      `);
    });
  });

  describe('with duplicate classes across presets and plugins', () => {
    it('merges declarations from a preset and a child override for the same class', async () => {
      const base: TailwindConfig = {
        plugins: [
          plugin(({ addComponents }) => {
            addComponents({ '.box': { '@apply rounded-lg bg-white p-4': {} } });
          }),
        ],
      };
      const config: TailwindConfig = {
        presets: [base],
        plugins: [
          plugin(({ addComponents }) => {
            addComponents({ '.box': { '@apply bg-red-500': {} } });
          }),
        ],
      };

      const actualOutput = await render(
        <Tailwind config={config}>
          <div className="box">hi</div>
        </Tailwind>,
      ).then(pretty);

      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <!--$-->
        <div style="border-radius:0.5rem;background-color:rgb(251,44,54);padding:1rem">
          hi
        </div>
        <!--/$-->
        "
      `);
    });
  });

  describe('with custom theme config', () => {
    it('supports custom colors', async () => {
      const config: TailwindConfig = {
        theme: {
          extend: {
            colors: {
              custom: '#1fb6ff',
            },
          },
        },
      };

      const actualOutput = await render(
        <Tailwind config={config}>
          <div className="bg-custom text-custom" />
        </Tailwind>,
      ).then(pretty);

      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <!--$-->
        <div style="background-color:rgb(31,182,255);color:rgb(31,182,255)"></div>
        <!--/$-->
        "
      `);
    });

    it('supports custom camelCased colors', async () => {
      const config: TailwindConfig = {
        theme: {
          extend: {
            colors: {
              customColor: '#1fb6ff',
            },
          },
        },
      };

      const actualOutput = await render(
        <Tailwind config={config}>
          <div className="bg-customColor text-customColor" />
        </Tailwind>,
      ).then(pretty);

      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <!--$-->
        <div style="background-color:rgb(31,182,255);color:rgb(31,182,255)"></div>
        <!--/$-->
        "
      `);
    });

    it('supports custom fonts', async () => {
      const config: TailwindConfig = {
        theme: {
          extend: {
            fontFamily: {
              sans: ['Graphik', 'sans-serif'],
              serif: ['Merriweather', 'serif'],
            },
          },
        },
      };

      const actualOutput = await render(
        <Tailwind config={config}>
          <div className="font-sans" />
          <div className="font-serif" />
        </Tailwind>,
      ).then(pretty);

      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <!--$-->
        <div style="font-family:Graphik,sans-serif"></div>
        <div style="font-family:Merriweather,serif"></div>
        <!--/$-->
        "
      `);
    });

    it('supports custom spacing', async () => {
      const config: TailwindConfig = {
        theme: {
          extend: {
            spacing: {
              '8xl': '96rem',
            },
          },
        },
      };
      const actualOutput = await render(
        <Tailwind config={config}>
          <div className="m-8xl" />
        </Tailwind>,
      ).then(pretty);
      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <!--$-->
        <div style="margin:96rem"></div>
        <!--/$-->
        "
      `);
    });

    it('supports custom border radius', async () => {
      const config: TailwindConfig = {
        theme: {
          extend: {
            borderRadius: {
              '4xl': '2rem',
            },
          },
        },
      };
      const actualOutput = await render(
        <Tailwind config={config}>
          <div className="rounded-4xl" />
        </Tailwind>,
      ).then(pretty);
      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <!--$-->
        <div style="border-radius:2rem"></div>
        <!--/$-->
        "
      `);
    });

    it('supports custom text alignment', async () => {
      const config: TailwindConfig = {
        theme: {
          extend: {
            textAlign: {
              justify: 'justify',
            },
          },
        },
      };

      const actualOutput = await render(
        <Tailwind config={config}>
          <div className="text-justify" />
        </Tailwind>,
      ).then(pretty);

      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <!--$-->
        <div style="text-align:justify"></div>
        <!--/$-->
        "
      `);
    });
  });

  describe('with css configuration', () => {
    it('handles empty theme string', async () => {
      const actualOutput = await render(
        <Tailwind theme="">
          <div className="bg-red-500 text-white">Default utilities</div>
        </Tailwind>,
      ).then(pretty);

      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <!--$-->
        <div style="background-color:rgb(251,44,54);color:rgb(255,255,255)">
          Default utilities
        </div>
        <!--/$-->
        "
      `);
    });

    it('supports custom colors', async () => {
      const theme = `
      @theme {
        --color-custom: #1fb6ff;
      }
      `;

      const actualOutput = await render(
        <Tailwind theme={theme}>
          <div className="bg-custom text-custom" />
        </Tailwind>,
      ).then(pretty);

      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <!--$-->
        <div style="background-color:rgb(31,182,255);color:rgb(31,182,255)"></div>
        <!--/$-->
        "
      `);
    });

    it('supports custom colors that point at one defined after them', async () => {
      const theme = `
      @theme {
        --color-primary: var(--color-brand);
        --color-brand: var(--color-blue-600);
      }
      `;

      const actualOutput = await render(
        <Tailwind theme={theme}>
          <div className="bg-primary text-primary" />
        </Tailwind>,
      ).then(pretty);

      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <!--$-->
        <div style="background-color:rgb(21,93,252);color:rgb(21,93,252)"></div>
        <!--/$-->
        "
      `);
    });

    it('supports custom fonts', async () => {
      const theme = `
      @theme {
        --font-sans: "Graphik", sans-serif;
        --font-serif: "Merriweather", serif;
      }
      `;

      const actualOutput = await render(
        <Tailwind theme={theme}>
          <div className="font-sans" />
          <div className="font-serif" />
        </Tailwind>,
      ).then(pretty);

      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <!--$-->
        <div style='font-family:"Graphik",sans-serif'></div>
        <div style='font-family:"Merriweather",serif'></div>
        <!--/$-->
        "
      `);
    });

    it('supports custom spacing', async () => {
      const theme = `
        @theme {
          --spacing-8xl: 96rem;
        }
      `;

      const actualOutput = await render(
        <Tailwind theme={theme}>
          <div className="m-8xl" />
        </Tailwind>,
      ).then(pretty);
      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <!--$-->
        <div style="margin:96rem"></div>
        <!--/$-->
        "
      `);
    });

    it('supports custom border radius', async () => {
      const theme = `
        @theme {
          --border-radius-4xl: 2rem;
        }
      `;

      const actualOutput = await render(
        <Tailwind theme={theme}>
          <div className="rounded-4xl" />
        </Tailwind>,
      ).then(pretty);
      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <!--$-->
        <div style="border-radius:2rem"></div>
        <!--/$-->
        "
      `);
    });

    it('supports custom text alignment', async () => {
      const theme = `
        @theme {
          --text-align-justify: justify;
        }
      `;

      const actualOutput = await render(
        <Tailwind theme={theme}>
          <div className="text-justify" />
        </Tailwind>,
      ).then(pretty);

      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <!--$-->
        <div style="text-align:justify"></div>
        <!--/$-->
        "
      `);
    });

    it('supports both config and theme props together', async () => {
      const customConfig = {
        theme: {
          extend: {
            colors: {
              primary: '#ff0000',
            },
          },
        },
      } satisfies TailwindConfig;

      const customTheme = `
        @theme {
          --color-secondary: #00ff00;
        }
      `;

      const actualOutput = await render(
        <Tailwind config={customConfig} theme={customTheme}>
          <div className="bg-primary text-secondary">Both config and theme</div>
        </Tailwind>,
      ).then(pretty);

      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <!--$-->
        <div style="background-color:rgb(255,0,0);color:rgb(0,255,0)">
          Both config and theme
        </div>
        <!--/$-->
        "
      `);
    });
  });

  describe('with utilities', () => {
    it.each([
      '--color-brand: blue;',
      '--color-brand: blue !important; --color-brand: green;',
    ])('uses a custom utility local theme override: %s', async (declarations) => {
      const html = await render(
        <Tailwind
          theme="@theme { --color-brand: red; }"
          utility={`.card { ${declarations} color: var(--color-brand); }`}
        >
          <div id="theme-default" className="bg-brand">
            default
          </div>
          <div id="local-override" className="card">
            overridden
          </div>
        </Tailwind>,
      );
      const document = new DOMParser().parseFromString(html, 'text/html');
      expect(
        document.getElementById('theme-default')?.style.backgroundColor,
      ).toBe('red');
      expect(document.getElementById('local-override')?.style.color).toBe(
        'blue',
      );
    });

    it('handles empty utilities string', async () => {
      const actualOutput = await render(
        <Tailwind utility="">
          <div className="bg-red-500 text-white">Default utilities</div>
        </Tailwind>,
      ).then(pretty);

      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <!--$-->
        <div style="background-color:rgb(251,44,54);color:rgb(255,255,255)">
          Default utilities
        </div>
        <!--/$-->
        "
      `);
    });

    it('supports custom utilities', async () => {
      const utilities = `
      .custom-shadow {
        box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
        border-radius: 8px;
        padding: 16px;
      }
      `;

      const actualOutput = await render(
        <Tailwind utility={utilities}>
          <div className="custom-shadow" />
        </Tailwind>,
      ).then(pretty);

      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <!--$-->
        <div
          style="box-shadow:0 4px 6px rgb(0,0,0,0.1);border-radius:8px;padding:16px"></div>
        <!--/$-->
        "
      `);
    });

    it('supports animations', async () => {
      const utilities = `
        .pulse-animation {
          animation: pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
        }
      `;

      const actualOutput = await render(
        <Tailwind utility={utilities}>
          <div className="pulse-animation" />
        </Tailwind>,
      ).then(pretty);

      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <!--$-->
        <div style="animation:pulse 2s cubic-bezier(0.4,0,0.6,1) infinite"></div>
        <!--/$-->
        "
      `);
    });

    it('supports both config and utilities props together', async () => {
      const customConfig = {
        theme: {
          extend: {
            colors: {
              primary: '#ff0000',
            },
          },
        },
      } satisfies TailwindConfig;

      const customUtilities = `
        .card-base {
          border: 1px solid #e5e7eb;
          padding: 20px;
        }
      `;

      const actualOutput = await render(
        <Tailwind config={customConfig} utility={customUtilities}>
          <div className="bg-primary card-base">Config and utilities</div>
        </Tailwind>,
      ).then(pretty);

      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <!--$-->
        <div
          style="background-color:rgb(255,0,0);border:1px solid rgb(229,231,235);padding:20px">
          Config and utilities
        </div>
        <!--/$-->
        "
      `);
    });

    it('supports config, theme, and utilities together', async () => {
      const customConfig = {
        theme: {
          extend: {
            colors: {
              primary: '#ff0000',
            },
          },
        },
      } satisfies TailwindConfig;

      const customTheme = `
        @theme {
          --color-secondary: #00ff00;
        }
      `;

      const customUtilities = `
        .special-border {
          border: 2px dashed #0000ff;
        }
      `;

      const actualOutput = await render(
        <Tailwind
          config={customConfig}
          theme={customTheme}
          utility={customUtilities}
        >
          <div className="bg-primary text-secondary special-border">
            All three props
          </div>
        </Tailwind>,
      ).then(pretty);

      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <!--$-->
        <div
          style="background-color:rgb(255,0,0);color:rgb(0,255,0);border:2px dashed rgb(0,0,255)">
          All three props
        </div>
        <!--/$-->
        "
      `);
    });
  });

  describe('with custom plugins config', () => {
    const config = {
      plugins: [
        {
          handler: (api) => {
            api.addUtilities({
              '.border-custom': {
                border: '2px solid',
              },
            });
          },
        },
      ],
    } satisfies TailwindConfig;

    it('supports custom plugins', async () => {
      const actualOutput = await render(
        <Tailwind config={config}>
          <div className="border-custom" />
        </Tailwind>,
      ).then(pretty);

      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <!--$-->
        <div style="border:2px solid"></div>
        <!--/$-->
        "
      `);
    });

    it('supports custom plugins with responsive styles', async () => {
      const actualOutput = await render(
        <html lang="en">
          <Tailwind config={config}>
            <head />
            <body>
              <div className="border-custom sm:border-custom" />
            </body>
          </Tailwind>
        </html>,
      ).then(pretty);

      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <html lang="en">
          <head>
            <style>
              @media (min-width:40rem){.sm_border-custom{border:2px solid!important} }
            </style>
          </head>
          <body>
            <!--$--><!--html--><!--head--><!--body-->
            <div class="sm_border-custom" style="border:2px solid"></div>
            <!--/$-->
          </body>
        </html>
        "
      `);
    });
  });

  describe('with async components', () => {
    const wait = (ms: number) =>
      new Promise((resolve) => setTimeout(resolve, ms));

    it('renders each async component once', async () => {
      const calls: string[] = [];
      const Greeting = async ({ name }: { name: string }) => {
        calls.push(name);
        await wait(1);
        return <p className="text-red-500">Hello {name}</p>;
      };
      const Card = () => (
        <div className="p-2">
          <Greeting name="Ana" />
          <Greeting name="Bo" />
        </div>
      );

      const actualOutput = await render(
        <Tailwind>
          <Greeting name="Cy" />
          <Card />
        </Tailwind>,
      );

      expect(actualOutput).toContain(
        '<p style="color:rgb(251,44,54)">Hello <!-- -->Cy</p><div style="padding:0.5rem"><p style="color:rgb(251,44,54)">Hello <!-- -->Ana</p><p style="color:rgb(251,44,54)">Hello <!-- -->Bo</p></div>',
      );
      expect(calls).toEqual(['Cy', 'Ana', 'Bo']);
    });

    it('keeps overlapping renders of the same element apart', async () => {
      const Ctx = React.createContext('nobody');
      const Secret = async () => {
        const who = React.useContext(Ctx);
        await wait(5);
        return <p className="m-1">secret-of-{who}</p>;
      };
      const Slow = async () => {
        await wait(200);
        return <p>slow</p>;
      };
      const MaybeSlow = () =>
        React.useContext(Ctx) === 'alice' ? <Slow /> : null;
      const shared = (
        <Tailwind>
          <Secret />
          <MaybeSlow />
        </Tailwind>
      );

      const pa = render(<Ctx.Provider value="alice">{shared}</Ctx.Provider>);
      await wait(50);
      const b = await render(<Ctx.Provider value="bob">{shared}</Ctx.Provider>);
      const a = await pa;

      expect(b).toContain('secret-of-<!-- -->bob');
      expect(b).not.toContain('alice');
      expect(a).toContain('secret-of-<!-- -->alice');
    });

    it('renders the right result when the tree changes between renders', async () => {
      const G = async ({ name }: { name: string }) => {
        await wait(5);
        return <p>{name}</p>;
      };
      let flip = false;
      const Shuffle = () => {
        flip = !flip;
        return (
          <div>
            {(flip ? ['A', 'B'] : ['B', 'A']).map((n) => (
              <G key={n} name={n} />
            ))}
          </div>
        );
      };

      const actualOutput = await render(
        <Tailwind>
          <Shuffle />
        </Tailwind>,
      );

      expect(actualOutput).toContain('<div><p>A</p><p>B</p></div>');
    });

    it('calls async components again after a failed render', async () => {
      let count = 0;
      let fail = true;
      const Count = async () => {
        count += 1;
        const run = count;
        await wait(1);
        return <p>run-{run}</p>;
      };
      const Fail = async () => {
        await wait(5);
        if (fail) throw new Error('boom');
        return null;
      };
      const element = (
        <Tailwind>
          <Count />
          <Fail />
        </Tailwind>
      );

      await expect(render(element)).rejects.toThrow('boom');
      fail = false;

      expect(await render(element)).toContain('run-<!-- -->2');
    });

    it('works with a nested <Tailwind>', async () => {
      const G = async () => {
        await wait(1);
        return <p className="text-red-500">in</p>;
      };
      const Layout = () => (
        <Tailwind>
          <div className="p-2">
            <G />
          </div>
        </Tailwind>
      );

      const actualOutput = await render(
        <Tailwind>
          <Layout />
        </Tailwind>,
      );

      expect(actualOutput).toContain(
        '<div style="padding:0.5rem"><p style="color:rgb(251,44,54)">in</p></div>',
      );
    });

    it('renders components that return a promise chain', async () => {
      const G = () => wait(1).then(() => <p className="text-red-500">hi</p>);

      const actualOutput = await render(
        <Tailwind>
          <G />
        </Tailwind>,
      );

      expect(actualOutput).toContain('<p style="color:rgb(251,44,54)">hi</p>');
    });

    it('renders forwardRef around an async function', async () => {
      const F = React.forwardRef(async (_props: object, _ref) => {
        await wait(1);
        return <p className="text-red-500">hi</p>;
      });

      const actualOutput = await render(
        <Tailwind>
          <F />
        </Tailwind>,
      );

      expect(actualOutput).toContain('<p style="color:rgb(251,44,54)">hi</p>');
    });

    it('renders compiled async components', async () => {
      function* body() {
        yield wait(1);
        return <p className="text-red-500">hi</p>;
      }
      const G = () =>
        new Promise<React.ReactNode>((resolve) => {
          const steps = body();
          const step = () => {
            const next = steps.next();
            if (next.done) resolve(next.value);
            else next.value.then(step);
          };
          step();
        });

      const actualOutput = await render(
        <Tailwind>
          <G />
        </Tailwind>,
      );

      expect(actualOutput).toContain('<p style="color:rgb(251,44,54)">hi</p>');
    });

    it('renders components that return a thenable', async () => {
      const G = (() => ({
        // biome-ignore lint/suspicious/noThenProperty: this test needs a thenable
        then: (resolve: (node: React.ReactNode) => void) =>
          setTimeout(() => resolve(<p className="text-red-500">hi</p>), 1),
      })) as unknown as React.FC;

      const actualOutput = await render(
        <Tailwind>
          <G />
        </Tailwind>,
      );

      expect(actualOutput).toContain('<p style="color:rgb(251,44,54)">hi</p>');
    });

    it('surfaces the error of a rejected promise', async () => {
      const G = async () => {
        await wait(1);
        throw new Error('boom');
      };

      await expect(
        render(
          <Tailwind>
            <G />
          </Tailwind>,
        ),
      ).rejects.toThrow('boom');
    });

    it('renders many and deeply nested sync, async and thenable components', async () => {
      const Sync = ({ i }: { i: number }) => (
        <p className="text-red-500">{i}</p>
      );
      const Async = async ({ i }: { i: number }) => {
        await wait(1);
        return <p className="text-red-500">{i}</p>;
      };
      const Then = ({ i }: { i: number }) =>
        wait(1).then(() => <p className="text-red-500">{i}</p>);
      const kinds = [Sync, Async, Then];
      const Nest = ({ depth }: { depth: number }) => {
        const Kind = kinds[depth % 3]!;
        return (
          <div className="p-1">
            <Kind i={depth} />
            {depth > 0 ? <Nest depth={depth - 1} /> : null}
          </div>
        );
      };

      const actualOutput = await render(
        <Tailwind>
          {Array.from({ length: 200 }, (_, i) => {
            const Kind = kinds[i % 3]!;
            return <Kind key={i} i={i} />;
          })}
          <Nest depth={30} />
        </Tailwind>,
      );

      expect(actualOutput.split('color:rgb(251,44,54)')).toHaveLength(232);
      expect(actualOutput.split('padding:0.25rem')).toHaveLength(32);
    });

    it('puts non-inlinable styles next to the async component output', async () => {
      const G = async () => {
        await wait(1);
        return <p className="sm:p-2 hover:text-red-500">hi</p>;
      };

      const actualOutput = await render(
        <Tailwind>
          <G />
        </Tailwind>,
      ).then(pretty);

      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <!--$--><style>
          @media (hover:hover){.hover_text-red-500:hover{color:rgb(251,44,54)!important} }@media (min-width:40rem){.sm_p-2{padding:0.5rem!important} }
        </style>
        <p class="sm_p-2 hover_text-red-500">hi</p>
        <!--/$-->
        "
      `);
    });

    it('puts non-inlinable styles in the <head> an async component renders', async () => {
      const Email = async () => {
        await wait(1);
        return (
          <html lang="en">
            <head />
            <body>
              <p className="sm:p-2">hi</p>
            </body>
          </html>
        );
      };

      const actualOutput = await render(
        <Tailwind>
          <Email />
        </Tailwind>,
      ).then(pretty);

      expect(actualOutput).toMatchInlineSnapshot(`
        "<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
        <html lang="en">
          <head>
            <style>
              @media (min-width:40rem){.sm_p-2{padding:0.5rem!important} }
            </style>
          </head>
          <body>
            <!--$--><!--html--><!--head--><!--body-->
            <p class="sm_p-2">hi</p>
            <!--/$-->
          </body>
        </html>
        "
      `);
    });
  });

  describe('with pixelBasedPreset', () => {
    const styleFor = async (className: string) => {
      const html = await render(
        <Tailwind config={{ presets: [pixelBasedPreset] }}>
          <div className={className} />
        </Tailwind>,
      );
      return html.match(/style="([^"]*)"/)?.[1];
    };

    it.each([
      ['rounded', 'border-radius:4px'],
      ['rounded-sm', 'border-radius:4px'],
      ['rounded-md', 'border-radius:6px'],
      ['rounded-lg', 'border-radius:8px'],
      ['rounded-4xl', 'border-radius:32px'],
      ['max-w-md', 'max-width:448px'],
      ['max-w-7xl', 'max-width:1280px'],
      ['p-4.5', 'padding:18px'],
      ['w-120', 'width:480px'],
      ['-mt-4.5', 'margin-top:-18px'],
      ['text-base/7', 'font-size:16px;line-height:28px'],
    ])('converts %s to pixels', async (className, expected) => {
      expect(await styleFor(className)).toBe(expected);
    });

    it('does not leave rem in the radius or max-width scales', async () => {
      const classes = [
        ...['xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl', '4xl'].map(
          (size) => `rounded-${size}`,
        ),
        ...[
          '3xs',
          '2xs',
          'xs',
          'sm',
          'md',
          'lg',
          'xl',
          '2xl',
          '3xl',
          '4xl',
          '5xl',
          '6xl',
          '7xl',
        ].map((size) => `max-w-${size}`),
      ];
      for (const className of classes) {
        expect(await styleFor(className), className).not.toContain('rem');
      }
    });
  });
});
