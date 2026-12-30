import * as PrismImport from 'prismjs';
import type { CodeBlockLanguage } from './prism.js';

type PrismInstance = typeof import('prismjs');

// this avoids an issue that was happening when importing inside of
// a pages router Next app
export const Prism: PrismInstance =
  (PrismImport as { default?: PrismInstance }).default ?? PrismImport;

type Languages = Record<string, any>;

const createLanguages = (): Languages => {
  const languages: Languages = {
    plain: Prism.languages.plain,
    DFS: Prism.languages.DFS,
    extend(id: string, redefinition: object) {
      return Object.assign(Prism.util.clone(languages[id]), redefinition);
    },
    insertBefore(
      inside: string,
      before: string,
      insert: Languages,
      root: Languages = languages,
    ) {
      const previous = root[inside];
      const grammar: Languages = {};
      for (const token of Object.keys(previous)) {
        if (token === before) Object.assign(grammar, insert);
        if (!Object.hasOwn(insert, token)) grammar[token] = previous[token];
      }
      root[inside] = grammar;

      languages.DFS(
        languages,
        function (this: Languages, key: string, value: unknown) {
          if (value === previous && key !== inside) this[key] = grammar;
        },
      );

      return grammar;
    },
  };
  return languages;
};

const getRequiredLanguages = (language: CodeBlockLanguage) => {
  const required = new Set([language]);
  for (const requiredLanguage of required) {
    for (const next of requiredLanguage.requires()) {
      required.add(next);
    }
  }
  return [...required].sort((a, b) => a.order - b.order);
};

const languagesWithHooks = new Set<CodeBlockLanguage>();
const loadedLanguages = new Map<CodeBlockLanguage, Languages>();

export const loadLanguage = (language: CodeBlockLanguage): Languages => {
  const alreadyLoaded = loadedLanguages.get(language);
  if (alreadyLoaded) return alreadyLoaded;

  const languages = createLanguages();
  for (const requiredLanguage of getRequiredLanguages(language)) {
    const hasHooks = languagesWithHooks.has(requiredLanguage);
    languagesWithHooks.add(requiredLanguage);
    requiredLanguage.define({
      ...Prism,
      languages,
      hooks: {
        ...Prism.hooks,
        add: hasHooks ? () => {} : Prism.hooks.add,
      },
    });
  }

  const loaded = { ...languages };
  for (const key of Object.keys(languages)) delete languages[key];
  Object.setPrototypeOf(languages, Prism.languages);
  loadedLanguages.set(language, loaded);
  return loaded;
};
