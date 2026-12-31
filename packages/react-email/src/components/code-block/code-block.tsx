import * as React from 'react';
import { markAsElement } from '../element-marker.js';
import type { PrismLanguage } from './languages-available.js';
import { Prism } from './lazy-prism.js';
import type { Theme } from './themes.js';

type PrismToken = InstanceType<typeof Prism.Token>;

export interface CodeBlockProps extends React.ComponentPropsWithoutRef<'pre'> {
  lineNumbers?: boolean;

  /**
   * This applies a certain font family on all elements render in this component,
   * it is mostly meant to override a global font that has already been used with
   * our `<Font>` component
   */
  fontFamily?: string;

  theme: Theme;
  language: PrismLanguage;
  code: string;
}

const splitTokenIntoLines = (
  token: string | PrismToken,
): (string | PrismToken)[][] => {
  if (typeof token === 'string') {
    return token.split('\n').map((text) => (text === '' ? [] : [text]));
  }

  const { type, content, alias } = token;
  const contentLines = splitTokensIntoLines([content].flat());
  if (contentLines.length === 1) return [[token]];

  return contentLines.map((line, i) => {
    if (line.length === 0) return [];
    const isStartOfText = i === 0 && typeof content === 'string';
    return [new Prism.Token(type, isStartOfText ? line[0]! : line, alias)];
  });
};

const splitTokensIntoLines = (tokens: (string | PrismToken)[]) => {
  const lines: (string | PrismToken)[][] = [[]];

  for (const token of tokens) {
    const [rest, ...newLines] = splitTokenIntoLines(token);
    lines.at(-1)!.push(...rest!);
    lines.push(...newLines);
  }

  return lines;
};

const stylesForToken = (token: PrismToken, theme: Theme) => {
  let styles = { ...theme[token.type] };

  const aliases = Array.isArray(token.alias) ? token.alias : [token.alias];

  for (const alias of aliases) {
    styles = { ...styles, ...theme[alias] };
  }

  return styles;
};

const CodeBlockLine = ({
  token,
  theme,
  inheritedStyles,
}: {
  token: string | PrismToken;
  theme: Theme;
  inheritedStyles?: React.CSSProperties;
}) => {
  if (token instanceof Prism.Token) {
    const styleForToken = {
      ...inheritedStyles,
      ...stylesForToken(token, theme),
    };

    if (token.content instanceof Prism.Token) {
      return (
        <span style={styleForToken}>
          <CodeBlockLine theme={theme} token={token.content} />
        </span>
      );
    }
    if (typeof token.content === 'string') {
      return <span style={styleForToken}>{token.content}</span>;
    }
    return (
      <>
        {token.content.map((subToken, i) => (
          <CodeBlockLine
            inheritedStyles={styleForToken}
            key={i}
            theme={theme}
            token={subToken}
          />
        ))}
      </>
    );
  }

  return (
    <span style={inheritedStyles}>
      {token.replaceAll(' ', '\xA0\u200D\u200B')}
    </span>
  );
};

export const CodeBlock = React.forwardRef<HTMLPreElement, CodeBlockProps>(
  ({ code, fontFamily, lineNumbers, theme, language, ...rest }, ref) => {
    const languageGrammar = Prism.languages[language];
    if (typeof languageGrammar === 'undefined') {
      throw new Error(
        `CodeBlock: There is no language defined on Prism called ${language}`,
      );
    }

    const tokensPerLine = splitTokensIntoLines(
      Prism.tokenize(code.replace(/\r\n|\r/g, '\n'), languageGrammar),
    );

    return (
      <pre
        {...rest}
        ref={ref}
        style={{ ...theme.base, width: '100%', ...rest.style }}
      >
        <code>
          {tokensPerLine.map((tokensForLine, lineIndex) => (
            <React.Fragment key={lineIndex}>
              {lineNumbers ? (
                <span
                  style={{
                    width: '2em',
                    height: '1em',
                    display: 'inline-block',
                    fontFamily: fontFamily,
                  }}
                >
                  {lineIndex + 1}
                </span>
              ) : null}

              {tokensForLine.map((token, i) => (
                <CodeBlockLine
                  inheritedStyles={{ fontFamily: fontFamily }}
                  key={i}
                  theme={theme}
                  token={token}
                />
              ))}
              <br />
            </React.Fragment>
          ))}
        </code>
      </pre>
    );
  },
);

CodeBlock.displayName = 'CodeBlock';
markAsElement(CodeBlock);
