import { createRequire } from 'node:module';
import { Prism } from './lazy-prism.js';
import { prismComponents } from './prism.js';

const loadFreshPrism = (): typeof Prism => {
  const require = createRequire(import.meta.url);
  const prismPath = require.resolve('prismjs');
  const cached = require.cache[prismPath];
  delete require.cache[prismPath];
  const freshPrism = require('prismjs');
  if (cached) require.cache[prismPath] = cached;
  return freshPrism;
};

const loadEveryComponent = () => {
  const eagerPrism = loadFreshPrism();
  for (const component of Object.values(prismComponents)) {
    component.define(eagerPrism);
  }
  return eagerPrism;
};

const describeGrammar = (grammar: unknown) => {
  const ids = new Map<object, number>();
  const nodes: string[] = [];

  const describeValue = (value: unknown): string => {
    if (value instanceof RegExp || typeof value === 'function') {
      return String(value);
    }
    if (typeof value !== 'object' || value === null) {
      return JSON.stringify(value) ?? 'undefined';
    }
    if (!ids.has(value)) {
      const id = ids.size;
      ids.set(value, id);
      nodes[id] = Object.entries(value)
        .map(([key, child]) => `${key}: ${describeValue(child)}`)
        .join(', ');
    }
    return `#${ids.get(value)}`;
  };

  describeValue(grammar);
  return nodes;
};

const isPending = (language: string) =>
  Object.getOwnPropertyDescriptor(Prism.languages, language)?.get !== undefined;

describe('lazy Prism languages', () => {
  it('only defines a language once it is used', () => {
    expect(isPending('abap')).toBe(true);
    expect(Prism.languages.abap).toHaveProperty('keyword');
    expect(isPending('abap')).toBe(false);
    expect(isPending('zig')).toBe(true);
  });

  it('keeps languages that were registered or replaced by the user', () => {
    const descriptors = Object.getOwnPropertyDescriptors(Prism.languages);
    onTestFinished(() => {
      delete Prism.languages['my-language'];
      Object.defineProperties(Prism.languages, descriptors);
    });
    const custom = { keyword: /custom/ };
    Prism.languages['my-language'] = custom;
    Prism.languages.wiki = custom;

    expect(Prism.languages['my-language']).toBe(custom);
    expect(Prism.languages.wiki).toBe(custom);

    Prism.languages.g4 = custom;
    expect(Prism.languages.antlr4).not.toBe(custom);
    expect(Prism.languages.g4).toBe(custom);
  });

  it('gives languages the same grammar as defining every component at once', {
    timeout: 60_000,
  }, () => {
    const eagerPrism = loadEveryComponent();
    const languages = Object.values(prismComponents)
      .flatMap((component) => component.languages)
      .reverse();

    const different = languages.filter(
      (language) =>
        describeGrammar(Prism.languages[language]).join('\n') !==
        describeGrammar(eagerPrism.languages[language]).join('\n'),
    );

    expect(languages.length).toBeGreaterThan(390);
    expect(different).toEqual([]);
  });

  it('registers the hooks that templating languages need', () => {
    const eagerPrism = loadEveryComponent();
    const php = '<p class="a"><?php echo "hello"; ?></p>';
    const markdown = '# Title\n\n```ruby\nputs "hello"\n```\n';

    expect(Prism.highlight(php, Prism.languages.php!, 'php')).toBe(
      eagerPrism.highlight(php, eagerPrism.languages.php!, 'php'),
    );
    expect(
      Prism.highlight(markdown, Prism.languages.markdown!, 'markdown'),
    ).toBe(
      eagerPrism.highlight(
        markdown,
        eagerPrism.languages.markdown!,
        'markdown',
      ),
    );
  });

  it('applies languages that the user embeds in markup tags', () => {
    const eagerPrism = loadEveryComponent();
    const highlightWithEmbeddedCss = (prism: typeof Prism) => {
      const markup = prism.languages.markup as unknown as {
        tag: { addInlined(tag: string, language: string): void };
      };
      markup.tag.addInlined('x-style', 'css');
      const html = '<x-style>a { color: red }</x-style>';
      return {
        markup: prism.highlight(html, prism.languages.markup!, 'markup'),
        html: prism.highlight(html, prism.languages.html!, 'html'),
        php: prism.highlight(
          `${html}<?php echo 1; ?>`,
          prism.languages.php!,
          'php',
        ),
      };
    };

    const highlighted = highlightWithEmbeddedCss(Prism);
    expect(highlighted.markup).toContain('language-css');
    expect(highlighted).toEqual(highlightWithEmbeddedCss(eagerPrism));
  });
});
