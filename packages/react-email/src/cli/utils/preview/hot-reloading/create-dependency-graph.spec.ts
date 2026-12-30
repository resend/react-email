import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createDependencyGraph,
  type DependencyGraph,
  isUnderDirectory,
} from './create-dependency-graph.js';

const testingDiretctory = path.join(
  import.meta.dirname,
  './test/dependency-graph/inner',
);

const pathToTemporaryFile = path.join(
  testingDiretctory,
  './.temporary-file.ts',
);

describe('createDependencyGraph()', async () => {
  if (existsSync(pathToTemporaryFile)) {
    await fs.rm(pathToTemporaryFile);
  }

  const [dependencyGraph, updateDependencyGraph, { resolveDependentsOf }] =
    await createDependencyGraph(testingDiretctory);

  const toAbsolute = (relativePath: string) => {
    return path.resolve(testingDiretctory, relativePath);
  };

  it.sequential('should resolve dependents when there are circular dependencies', async () => {
    expect(resolveDependentsOf(toAbsolute('file-a.ts'))).toEqual([
      toAbsolute('file-b.ts'),
      toAbsolute('general-importing-file.ts'),
    ]);
  });

  it.sequential('should have the right initial value for the dependency graph', () => {
    const relativePathDependencyGraph = Object.fromEntries(
      Object.entries(dependencyGraph).map(([key, value]) => {
        return [
          path.relative(testingDiretctory, key).replace(/\\/g, '/'),
          {
            path: path
              .relative(testingDiretctory, value.path)
              .replace(/\\/g, '/'),
            dependentPaths: value.dependentPaths.map((p) =>
              path.relative(testingDiretctory, p).replace(/\\/g, '/'),
            ),
            dependencyPaths: value.dependencyPaths.map((p) =>
              path.relative(testingDiretctory, p).replace(/\\/g, '/'),
            ),
            moduleDependencies: value.moduleDependencies,
          },
        ];
      }),
    );
    expect(relativePathDependencyGraph).toMatchInlineSnapshot(`
      {
        "../../some-file.ts": {
          "dependencyPaths": [],
          "dependentPaths": [
            "path-aliases.ts",
          ],
          "moduleDependencies": [],
          "path": "../../some-file.ts",
        },
        "../outer.ts": {
          "dependencyPaths": [
            "outer-dependency.ts",
          ],
          "dependentPaths": [
            "general-importing-file.ts",
          ],
          "moduleDependencies": [],
          "path": "../outer.ts",
        },
        "data-to-import.json": {
          "dependencyPaths": [],
          "dependentPaths": [
            "general-importing-file.ts",
          ],
          "moduleDependencies": [],
          "path": "data-to-import.json",
        },
        "file-a.ts": {
          "dependencyPaths": [
            "file-b.ts",
          ],
          "dependentPaths": [
            "file-b.ts",
            "general-importing-file.ts",
          ],
          "moduleDependencies": [],
          "path": "file-a.ts",
        },
        "file-b.ts": {
          "dependencyPaths": [
            "file-a.ts",
          ],
          "dependentPaths": [
            "file-a.ts",
            "general-importing-file.ts",
          ],
          "moduleDependencies": [],
          "path": "file-b.ts",
        },
        "general-importing-file.ts": {
          "dependencyPaths": [
            "../outer.ts",
            "data-to-import.json",
            "file-a.ts",
            "file-b.ts",
          ],
          "dependentPaths": [],
          "moduleDependencies": [
            "node:os",
            "node:path",
          ],
          "path": "general-importing-file.ts",
        },
        "outer-dependency.ts": {
          "dependencyPaths": [],
          "dependentPaths": [
            "../outer.ts",
          ],
          "moduleDependencies": [],
          "path": "outer-dependency.ts",
        },
        "path-aliases.ts": {
          "dependencyPaths": [
            "../../some-file.ts",
          ],
          "dependentPaths": [],
          "moduleDependencies": [],
          "path": "path-aliases.ts",
        },
      }
    `);
  });

  it.sequential('should work when adding a new file', async () => {
    await fs.writeFile(
      pathToTemporaryFile,
      `
import {} from './file-a';
import {} from './file-b';
import {} from './general-importing-file';
`,
      'utf8',
    );
    await updateDependencyGraph('add', pathToTemporaryFile);
    expect(dependencyGraph[pathToTemporaryFile]).toEqual({
      path: pathToTemporaryFile,
      dependentPaths: [],
      dependencyPaths: [
        toAbsolute('file-a.ts'),
        toAbsolute('file-b.ts'),
        toAbsolute('general-importing-file.ts'),
      ],
      dynamicDependencyDirectories: [],
      moduleDependencies: [],
    } satisfies DependencyGraph[number]);
    expect(dependencyGraph[toAbsolute('file-a.ts')]?.dependentPaths).toContain(
      pathToTemporaryFile,
    );
    expect(dependencyGraph[toAbsolute('file-b.ts')]?.dependentPaths).toContain(
      pathToTemporaryFile,
    );
    expect(
      dependencyGraph[toAbsolute('general-importing-file.ts')]?.dependentPaths,
    ).toContain(pathToTemporaryFile);
  });

  it.sequential('should work when updating a file', async () => {
    await fs.writeFile(
      pathToTemporaryFile,
      `
import {} from './file-a';
import {} from './file-b';
`,
      'utf8',
    );
    await updateDependencyGraph('change', pathToTemporaryFile);
    expect(
      dependencyGraph[pathToTemporaryFile],
      'changed file to have updated dependencyPaths',
    ).toEqual({
      path: pathToTemporaryFile,
      dependentPaths: [],
      dependencyPaths: [toAbsolute('file-a.ts'), toAbsolute('file-b.ts')],
      dynamicDependencyDirectories: [],
      moduleDependencies: [],
    } satisfies DependencyGraph[number]);
    expect(dependencyGraph[toAbsolute('file-a.ts')]?.dependentPaths).toContain(
      pathToTemporaryFile,
    );
    expect(dependencyGraph[toAbsolute('file-b.ts')]?.dependentPaths).toContain(
      pathToTemporaryFile,
    );
    expect(
      dependencyGraph[toAbsolute('general-importing-file.ts')]?.dependentPaths,
      'when removing dependency on a file, the dependency should have its dependents updated to not have the testing file again',
    ).not.toContain(pathToTemporaryFile);
  });

  it.sequential('should work when unlinking a file', async () => {
    await fs.rm(pathToTemporaryFile);
    await updateDependencyGraph('unlink', pathToTemporaryFile);
    expect(dependencyGraph[pathToTemporaryFile]).toBeUndefined();
    expect(
      dependencyGraph[toAbsolute('file-a.ts')]?.dependentPaths,
      "should remove itself from dependents once it's unlinked",
    ).not.toContain(pathToTemporaryFile);
    expect(
      dependencyGraph[toAbsolute('file-b.ts')]?.dependentPaths,
      "should remove itself from dependents once it's unlinked",
    ).not.toContain(pathToTemporaryFile);
    expect(
      dependencyGraph[toAbsolute('general-importing-file.ts')]?.dependentPaths,
      "should remove itself from dependents once it's unlinked",
    ).not.toContain(pathToTemporaryFile);
  });
});

describe('createDependencyGraph() with dynamic imports', () => {
  const fixtureDirectory = path.join(
    import.meta.dirname,
    './test/dynamic-import-graph',
  );

  const aliasedFixtureDirectory = path.join(
    import.meta.dirname,
    './test/aliased-import-graph/src',
  );

  const aliasedFallbackFixtureDirectory = path.join(
    import.meta.dirname,
    './test/aliased-fallback-graph/src',
  );

  const collectDynamicDependencyDirectories = (graph: DependencyGraph) => {
    const directories = new Set<string>();
    for (const module of Object.values(graph)) {
      for (const directory of module.dynamicDependencyDirectories) {
        directories.add(directory);
      }
    }
    return [...directories];
  };

  it('exposes the directory of a template-literal `import()` as a dynamic dependency and resolves runtime files to the importing module', async () => {
    const [graph, , { resolveDependentsOf }] =
      await createDependencyGraph(fixtureDirectory);

    const messagesDirectory = path.join(fixtureDirectory, 'messages');
    const templatePath = path.join(fixtureDirectory, 'template.ts');

    expect(collectDynamicDependencyDirectories(graph)).toEqual([
      messagesDirectory,
    ]);

    expect(
      resolveDependentsOf(path.join(messagesDirectory, 'en', 'common.json')),
    ).toEqual([templatePath]);
  });

  it('falls through to a later alias candidate when the first does not exist on disk', async () => {
    const [graph, , { resolveDependentsOf }] = await createDependencyGraph(
      aliasedFallbackFixtureDirectory,
    );

    const localesDirectory = path.join(
      path.dirname(aliasedFallbackFixtureDirectory),
      'lib',
      'locales',
    );
    const templatePath = path.join(
      aliasedFallbackFixtureDirectory,
      'template.ts',
    );

    expect(collectDynamicDependencyDirectories(graph)).toEqual([
      localesDirectory,
    ]);

    expect(
      resolveDependentsOf(path.join(localesDirectory, 'de', 'common.json')),
    ).toEqual([templatePath]);
  });

  it('resolves tsconfig path aliases in dynamic import template literals', async () => {
    const [graph, , { resolveDependentsOf }] = await createDependencyGraph(
      aliasedFixtureDirectory,
    );

    const localesDirectory = path.join(aliasedFixtureDirectory, 'locales');
    const templatePath = path.join(aliasedFixtureDirectory, 'template.ts');

    expect(collectDynamicDependencyDirectories(graph)).toEqual([
      localesDirectory,
    ]);

    expect(
      resolveDependentsOf(path.join(localesDirectory, 'tr', 'common.json')),
    ).toEqual([templatePath]);
  });
});

describe('createDependencyGraph() with modules it cannot read or parse', () => {
  let directory: string;

  beforeEach(async () => {
    directory = await fs.realpath(
      await fs.mkdtemp(path.join(os.tmpdir(), 'dependency-graph-')),
    );
    await fs.writeFile(
      path.join(directory, 'component.tsx'),
      'export const Component = () => <p>component</p>;',
    );
    await fs.writeFile(
      path.join(directory, 'valid.tsx'),
      "import { Component } from './component';\nexport default () => <Component />;",
    );
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await fs.rm(directory, { recursive: true, force: true });
  });

  it('builds the graph when a module has a syntax error', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await fs.writeFile(
      path.join(directory, 'broken.tsx'),
      'export default function Email() {\n  return <p>hello;\n}\n',
    );

    const [graph, , { resolveDependentsOf }] =
      await createDependencyGraph(directory);

    expect(graph[path.join(directory, 'broken.tsx')]?.dependencyPaths).toEqual(
      [],
    );
    expect(warn).not.toHaveBeenCalled();
    expect(resolveDependentsOf(path.join(directory, 'component.tsx'))).toEqual([
      path.join(directory, 'valid.tsx'),
    ]);
  });

  it('builds the graph when a module imports a file that does not exist', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await fs.writeFile(
      path.join(directory, 'broken.tsx'),
      "import { Footer } from './footer';\nimport { Header } from './header.js';\nimport data from './data.json';\nexport default () => <Header><Footer data={data} /></Header>;",
    );

    const [, , { resolveDependentsOf }] =
      await createDependencyGraph(directory);

    expect(resolveDependentsOf(path.join(directory, 'component.tsx'))).toEqual([
      path.join(directory, 'valid.tsx'),
    ]);
  });

  it('keeps the dependencies of a module that changes to a syntax error', async () => {
    const [, updateDependencyGraph, { resolveDependentsOf }] =
      await createDependencyGraph(directory);

    await fs.writeFile(
      path.join(directory, 'valid.tsx'),
      "import { Component } from './component';\nexport default () => <Component>;",
    );
    await updateDependencyGraph('change', path.join(directory, 'valid.tsx'));

    expect(resolveDependentsOf(path.join(directory, 'component.tsx'))).toEqual([
      path.join(directory, 'valid.tsx'),
    ]);
  });

  it('drops the old dependencies of a module that changes to import a file that does not exist', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const [, updateDependencyGraph, { resolveDependentsOf }] =
      await createDependencyGraph(directory);

    await fs.writeFile(
      path.join(directory, 'valid.tsx'),
      "import { Footer } from './footer';\nimport { Header } from './header.js';\nexport default () => <Header><Footer /></Header>;",
    );
    await updateDependencyGraph('change', path.join(directory, 'valid.tsx'));

    expect(resolveDependentsOf(path.join(directory, 'component.tsx'))).toEqual(
      [],
    );
  });

  it('links a module to an imported file that is created later', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await fs.writeFile(
      path.join(directory, 'broken.tsx'),
      "import { Footer } from './footer';\nexport default () => <Footer />;",
    );
    const [, updateDependencyGraph, { resolveDependentsOf }] =
      await createDependencyGraph(directory);

    await fs.writeFile(
      path.join(directory, 'footer.tsx'),
      'export const Footer = () => <p>footer</p>;',
    );
    await updateDependencyGraph('add', path.join(directory, 'footer.tsx'));

    expect(resolveDependentsOf(path.join(directory, 'footer.tsx'))).toEqual([
      path.join(directory, 'broken.tsx'),
    ]);
  });

  it('links a module to the index file that is created later in an imported directory', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await fs.mkdir(path.join(directory, 'parts'));
    await fs.writeFile(
      path.join(directory, 'broken.tsx'),
      "import { Footer } from './parts';\nexport default () => <Footer />;",
    );
    const [, updateDependencyGraph, { resolveDependentsOf }] =
      await createDependencyGraph(directory);

    await fs.writeFile(
      path.join(directory, 'parts', 'index.tsx'),
      'export const Footer = () => <p>footer</p>;',
    );
    await updateDependencyGraph(
      'add',
      path.join(directory, 'parts', 'index.tsx'),
    );

    expect(
      resolveDependentsOf(path.join(directory, 'parts', 'index.tsx')),
    ).toEqual([path.join(directory, 'broken.tsx')]);
  });

  it('links a module to a file imported by an absolute path that is created later', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await fs.writeFile(
      path.join(directory, 'broken.tsx'),
      `import { Footer } from ${JSON.stringify(path.join(directory, 'footer'))};\nexport default () => <Footer />;`,
    );
    const [, updateDependencyGraph, { resolveDependentsOf }] =
      await createDependencyGraph(directory);

    await fs.writeFile(
      path.join(directory, 'footer.tsx'),
      'export const Footer = () => <p>footer</p>;',
    );
    await updateDependencyGraph('add', path.join(directory, 'footer.tsx'));

    expect(resolveDependentsOf(path.join(directory, 'footer.tsx'))).toEqual([
      path.join(directory, 'broken.tsx'),
    ]);
  });

  it('resolves the extension of a file imported by an absolute path', async () => {
    await fs.writeFile(
      path.join(directory, 'email.tsx'),
      `import { Component } from ${JSON.stringify(path.join(directory, 'component'))};\nexport default () => <Component />;`,
    );

    const [, , { resolveDependentsOf }] =
      await createDependencyGraph(directory);

    expect(resolveDependentsOf(path.join(directory, 'component.tsx'))).toEqual([
      path.join(directory, 'email.tsx'),
      path.join(directory, 'valid.tsx'),
    ]);
  });

  it('tracks a module outside the directory that has a syntax error', async () => {
    const emailsDirectory = path.join(directory, 'emails');
    await fs.mkdir(emailsDirectory);
    await fs.writeFile(
      path.join(emailsDirectory, 'email.tsx'),
      "import { Broken } from '../broken';\nexport default () => <Broken />;",
    );
    await fs.writeFile(
      path.join(directory, 'broken.tsx'),
      'export const Broken = () => <p>hello;',
    );

    const [graph, , { resolveDependentsOf }] =
      await createDependencyGraph(emailsDirectory);

    expect(Object.keys(graph)).toContain(path.join(directory, 'broken.tsx'));
    expect(resolveDependentsOf(path.join(directory, 'broken.tsx'))).toEqual([
      path.join(emailsDirectory, 'email.tsx'),
    ]);
  });

  it('warns and builds the graph when a module fails to read for another reason', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const readFile = fs.readFile.bind(fs);
    vi.spyOn(fs, 'readFile').mockImplementation(((
      file: Parameters<typeof fs.readFile>[0],
      options: Parameters<typeof fs.readFile>[1],
    ) => {
      if (file === path.join(directory, 'valid.tsx')) {
        return Promise.reject(
          Object.assign(new Error('permission denied'), { code: 'EACCES' }),
        );
      }
      return readFile(file, options);
    }) as typeof fs.readFile);

    const [graph] = await createDependencyGraph(directory);

    expect(Object.keys(graph)).toContain(path.join(directory, 'component.tsx'));
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('isUnderDirectory()', () => {
  it('matches a nested file', () => {
    expect(
      isUnderDirectory(
        path.resolve('/proj/messages/en.json'),
        path.resolve('/proj/messages'),
      ),
    ).toBe(true);
  });

  it('matches the directory itself', () => {
    expect(
      isUnderDirectory(
        path.resolve('/proj/messages'),
        path.resolve('/proj/messages'),
      ),
    ).toBe(true);
  });

  it('does not match a sibling sharing a prefix', () => {
    expect(
      isUnderDirectory(
        path.resolve('/proj/messages-extra/x'),
        path.resolve('/proj/messages'),
      ),
    ).toBe(false);
  });

  it('handles root directory paths without producing a double separator', () => {
    expect(isUnderDirectory(path.resolve('/foo/bar'), path.sep)).toBe(true);
    expect(isUnderDirectory(path.sep, path.sep)).toBe(true);
  });
});
