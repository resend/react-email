import * as PrismImport from 'prismjs';
import { prismComponents } from './prism.js';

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

const getRequiredComponents = (id: string) => {
  const required = new Set([id]);
  for (const requiredId of required) {
    for (const next of prismComponents[requiredId]!.requires) {
      required.add(next);
    }
  }
  return required;
};

const componentsWithHooks = new Set<string>();

const loadComponent = (id: string): Languages => {
  const languages = createLanguages();
  const required = getRequiredComponents(id);

  for (const componentId of Object.keys(prismComponents)) {
    if (!required.has(componentId)) continue;

    const hasHooks = componentsWithHooks.has(componentId);
    componentsWithHooks.add(componentId);
    prismComponents[componentId]!.define({
      ...Prism,
      languages,
      hooks: {
        ...Prism.hooks,
        add: hasHooks ? () => {} : Prism.hooks.add,
      },
    } as PrismInstance);
  }

  const loaded = { ...languages };
  for (const key of Object.keys(languages)) delete languages[key];
  Object.setPrototypeOf(languages, Prism.languages);
  return loaded;
};

const setLanguage = (language: string, value: unknown) => {
  Object.defineProperty(Prism.languages, language, {
    configurable: true,
    enumerable: true,
    value,
    writable: true,
  });
};

const isPending = (language: string) =>
  Object.getOwnPropertyDescriptor(Prism.languages, language)?.get !== undefined;

for (const [id, component] of Object.entries(prismComponents)) {
  for (const language of component.languages) {
    Object.defineProperty(Prism.languages, language, {
      configurable: true,
      enumerable: false,
      get() {
        const languages = loadComponent(id);
        for (const name of component.languages) {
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
