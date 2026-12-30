import { Prism as BasePrism, loadLanguage } from './load-language.js';
import { prismComponents } from './prism.js';

const setLanguage = (language: string, value: unknown) => {
  Object.defineProperty(BasePrism.languages, language, {
    configurable: true,
    enumerable: true,
    value,
    writable: true,
  });
};

const isPending = (language: string) =>
  Object.getOwnPropertyDescriptor(BasePrism.languages, language)?.get !==
  undefined;

const withLazyLanguages = (prism: typeof BasePrism) => {
  for (const component of prismComponents) {
    for (const language of component.names) {
      Object.defineProperty(prism.languages, language, {
        configurable: true,
        enumerable: false,
        get() {
          const languages = loadLanguage(component);
          for (const name of component.names) {
            if (isPending(name)) setLanguage(name, languages[name]);
          }
          return languages[language];
        },
        set(value) {
          setLanguage(language, value);
        },
      });
    }
  }
  return prism;
};

export const Prism = withLazyLanguages(BasePrism);
