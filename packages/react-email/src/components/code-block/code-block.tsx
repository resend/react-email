import { createCodeBlockWithGrammars } from './create-code-block.js';
import type { PrismLanguage } from './languages-available.js';
import { Prism } from './lazy-prism.js';

export const CodeBlock = createCodeBlockWithGrammars(
  (language: PrismLanguage) => {
    const grammar = Prism.languages[language];
    if (typeof grammar === 'undefined') {
      throw new Error(
        `CodeBlock: There is no language defined on Prism called ${language}`,
      );
    }
    return grammar;
  },
);
