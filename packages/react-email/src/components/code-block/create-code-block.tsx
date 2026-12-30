import * as React from 'react';
import { markAsElement } from '../element-marker.js';
import type { PrismLanguage } from './languages-available.js';
import { loadLanguage, Prism } from './load-language.js';
import type { CodeBlockLanguage } from './prism.js';
import type { Theme } from './themes.js';

type Grammar = Parameters<typeof Prism.tokenize>[1];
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

export const createCodeBlockWithGrammars = <Language extends string>(
  getGrammar: (language: Language) => Grammar,
) => {
  const CodeBlock = React.forwardRef<
    HTMLPreElement,
    Omit<CodeBlockProps, 'language'> & { language: Language }
  >(({ code, fontFamily, lineNumbers, theme, language, ...rest }, ref) => {
    const languageGrammar = getGrammar(language);

    const lines = code.split(/\r\n|\r|\n/gm);
    const tokensPerLine = lines.map((line) =>
      Prism.tokenize(line, languageGrammar),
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
  });

  CodeBlock.displayName = 'CodeBlock';
  markAsElement(CodeBlock);
  return CodeBlock;
};

export const createCodeBlock = <Name extends string>(
  languages: CodeBlockLanguage<Name>[],
) =>
  createCodeBlockWithGrammars<Name>((name) => {
    const language = languages.find(({ names }) => names.includes(name));
    if (!language) {
      throw new Error(
        `CodeBlock: ${name} is not one of the languages passed to createCodeBlock`,
      );
    }
    return loadLanguage(language)[name];
  });
