import {
  getClassesInCss,
  removeUnusedClassRules,
} from '../css/remove-unused-class-rules.js';
import { createLruCache } from '../lru-cache.js';
import { type ResolvedStyles, resolveStyles } from './resolve-styles.js';
import {
  createTailwindCompiler,
  parseStyleSheet,
  type SetupTailwindProps,
} from './setup-tailwind.js';

const MAX_COMPILED_CLASSES = 1_000;
const MAX_CACHED_CLASSES = 20_000;

interface Compiler {
  build(candidates: string[]): string;
  ownClasses: Set<string>;
  compiledClasses: Set<string>;
}

export type StyleResolver = (classes: Iterable<string>) => ResolvedStyles;

const resolvedStylesCache = createLruCache<string, ResolvedStyles>(
  MAX_CACHED_CLASSES,
);
let resolverCount = 0;

async function createCompiler(props: SetupTailwindProps): Promise<Compiler> {
  const { build } = await createTailwindCompiler(props);
  return {
    build,
    ownClasses: getClassesInCss(build([])),
    compiledClasses: new Set(),
  };
}

function compileClasses(
  { build, ownClasses, compiledClasses }: Compiler,
  classes: Set<string>,
): string {
  for (const className of classes) {
    compiledClasses.add(className);
  }
  const css = build([...classes]);
  if (compiledClasses.size === classes.size) return css;

  return removeUnusedClassRules(
    css,
    (className) => classes.has(className) || ownClasses.has(className),
  );
}

export async function setupStyleResolver(
  props: SetupTailwindProps,
): Promise<StyleResolver> {
  const id = resolverCount++;
  let compiler = await createCompiler(props);
  let isReplacingCompiler = false;

  const replaceCompiler = async () => {
    if (isReplacingCompiler) return;
    isReplacingCompiler = true;
    try {
      compiler = await createCompiler(props);
    } catch {
      return;
    } finally {
      isReplacingCompiler = false;
    }
  };

  return (usedClasses) => {
    const classes = Array.from(new Set(usedClasses)).sort();
    const key = `${id} ${classes.join(' ')}`;
    const cached = resolvedStylesCache.get(key);
    if (cached) return cached;

    const css = compileClasses(compiler, new Set(classes));
    if (compiler.compiledClasses.size > MAX_COMPILED_CLASSES) {
      void replaceCompiler();
    }

    const resolved = resolveStyles(parseStyleSheet(css), classes);
    resolvedStylesCache.set(key, resolved, classes.length + 1);
    return resolved;
  };
}
