import { type CssNode, generate, List, type StyleSheet } from 'css-tree';
import * as React from 'react';
import type { Config } from 'tailwindcss';
import { markAsElement } from '../element-marker.js';
import { useSuspensedPromise } from './hooks/use-suspended-promise.js';
import { sanitizeStyleSheet } from './sanitize-stylesheet.js';
import { downlevelForEmailClients } from './utils/css/downlevel-for-email-clients.js';
import { extractRulesPerClass } from './utils/css/extract-rules-per-class.js';
import { getCustomProperties } from './utils/css/get-custom-properties.js';
import { sanitizeNonInlinableRules } from './utils/css/sanitize-non-inlinable-rules.js';
import { separateAdjacentClosingBraces } from './utils/css/separate-adjacent-closing-braces.js';
import { isComponent } from './utils/react/is-component.js';
import { mapReactTree } from './utils/react/map-react-tree.js';
import { cloneElementWithInlinedStyles } from './utils/tailwindcss/clone-element-with-inlined-styles.js';
import { setupTailwind } from './utils/tailwindcss/setup-tailwind.js';

export type TailwindConfig = Omit<Config, 'content'>;

export interface EmailElementProps {
  children?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export const pixelBasedPreset: TailwindConfig = {
  theme: {
    extend: {
      fontSize: {
        xs: ['12px', { lineHeight: '16px' }],
        sm: ['14px', { lineHeight: '20px' }],
        base: ['16px', { lineHeight: '24px' }],
        lg: ['18px', { lineHeight: '28px' }],
        xl: ['20px', { lineHeight: '28px' }],
        '2xl': ['24px', { lineHeight: '32px' }],
        '3xl': ['30px', { lineHeight: '36px' }],
        '4xl': ['36px', { lineHeight: '36px' }],
        '5xl': ['48px', { lineHeight: '1' }],
        '6xl': ['60px', { lineHeight: '1' }],
        '7xl': ['72px', { lineHeight: '1' }],
        '8xl': ['96px', { lineHeight: '1' }],
        '9xl': ['144px', { lineHeight: '1' }],
      },
      spacing: {
        DEFAULT: '4px',
        px: '1px',
        0: '0',
        0.5: '2px',
        1: '4px',
        1.5: '6px',
        2: '8px',
        2.5: '10px',
        3: '12px',
        3.5: '14px',
        4: '16px',
        5: '20px',
        6: '24px',
        7: '28px',
        8: '32px',
        9: '36px',
        10: '40px',
        11: '44px',
        12: '48px',
        14: '56px',
        16: '64px',
        20: '80px',
        24: '96px',
        28: '112px',
        32: '128px',
        36: '144px',
        40: '160px',
        44: '176px',
        48: '192px',
        52: '208px',
        56: '224px',
        60: '240px',
        64: '256px',
        72: '288px',
        80: '320px',
        96: '384px',
      },
      borderRadius: {
        DEFAULT: '4px',
        xs: '2px',
        sm: '4px',
        md: '6px',
        lg: '8px',
        xl: '12px',
        '2xl': '16px',
        '3xl': '24px',
        '4xl': '32px',
      },
      maxWidth: {
        '3xs': '256px',
        '2xs': '288px',
        xs: '320px',
        sm: '384px',
        md: '448px',
        lg: '512px',
        xl: '576px',
        '2xl': '672px',
        '3xl': '768px',
        '4xl': '896px',
        '5xl': '1024px',
        '6xl': '1152px',
        '7xl': '1280px',
      },
    },
  },
};

export interface TailwindProps {
  children: React.ReactNode;
  config?: TailwindConfig;
  theme?: string;
  utility?: string;
}

const AsyncFunction = (async () => {}).constructor;

const InsideAsyncComponent = React.createContext(false);

interface AsyncComponentProps {
  component: (props: unknown) => Promise<React.ReactNode>;
  props: unknown;
  tailwind: Omit<TailwindProps, 'children'>;
}

async function AsyncComponent({
  component,
  props,
  tailwind,
}: AsyncComponentProps) {
  const rendered = await component(props);

  return (
    <InsideAsyncComponent.Provider value>
      <Tailwind {...tailwind}>{rendered}</Tailwind>
    </InsideAsyncComponent.Provider>
  );
}

markAsElement(AsyncComponent);

export function Tailwind({ children, config, theme, utility }: TailwindProps) {
  const insideAsyncComponent = React.useContext(InsideAsyncComponent);
  const twConfigData = {
    config,
    cssConfigs: {
      theme,
      utility,
    },
  };
  const tailwindSetup = useSuspensedPromise(
    () => setupTailwind(twConfigData),
    JSON.stringify(twConfigData, (_key, value) =>
      typeof value === 'function' ? value.toString() : value,
    ),
  );

  let classesUsed: string[] = [];
  let mappedChildren: React.ReactNode = mapReactTree(children, (node) => {
    if (React.isValidElement<EmailElementProps>(node)) {
      if (isComponent(node) && node.type instanceof AsyncFunction) {
        return (
          <AsyncComponent
            key={node.key}
            component={node.type as AsyncComponentProps['component']}
            props={node.props}
            tailwind={{ config, theme, utility }}
          />
        );
      }

      if (node.props.className) {
        const classes = node.props.className?.split(/\s+/);
        classesUsed = [...classesUsed, ...classes];
        tailwindSetup.addUtilities(classes);
      }
    }

    return node;
  });

  const styleSheet = tailwindSetup.getStyleSheet();
  sanitizeStyleSheet(styleSheet);

  const { inlinable: inlinableRules, nonInlinable: nonInlinableRules } =
    extractRulesPerClass(styleSheet, classesUsed);

  const customProperties = getCustomProperties(styleSheet);

  const nonInlineStyles: StyleSheet = {
    type: 'StyleSheet',
    children: new List<CssNode>().fromArray(
      Array.from(nonInlinableRules.values()).flat(),
    ),
  };
  sanitizeNonInlinableRules(nonInlineStyles, customProperties);
  downlevelForEmailClients(nonInlineStyles);

  const hasNonInlineStylesToApply = nonInlinableRules.size > 0;
  let appliedNonInlineStyles = false as boolean;

  const styleElement = (
    <style
      dangerouslySetInnerHTML={{
        __html: generate(nonInlineStyles, {
          decorator: separateAdjacentClosingBraces,
        }),
      }}
    />
  );

  mappedChildren = mapReactTree(mappedChildren, (node) => {
    if (React.isValidElement<EmailElementProps>(node)) {
      const elementWithInlinedStyles = cloneElementWithInlinedStyles(
        node,
        inlinableRules,
        nonInlinableRules,
        customProperties,
      );

      if (elementWithInlinedStyles.type === 'head') {
        appliedNonInlineStyles = true;

        return React.cloneElement(
          elementWithInlinedStyles,
          elementWithInlinedStyles.props,
          styleElement,
          elementWithInlinedStyles.props.children,
        );
      }

      return elementWithInlinedStyles;
    }

    return node;
  });

  if (hasNonInlineStylesToApply && !appliedNonInlineStyles) {
    if (insideAsyncComponent) {
      return (
        <>
          {styleElement}
          {mappedChildren}
        </>
      );
    }

    throw new Error(
      `Tailwind: <head> not found inside <Tailwind>.
Move <Head /> inside <Tailwind>, or remove these classes that require a <head>: ${Array.from(
        nonInlinableRules.keys(),
      ).join(' ')}.`,
    );
  }

  return mappedChildren;
}
