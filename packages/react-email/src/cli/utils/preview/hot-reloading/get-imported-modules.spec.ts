import { promises as fs } from 'node:fs';
import { getImportedModules } from './get-imported-modules.js';

describe('getImportedModules()', () => {
  it('works with this test file', async () => {
    const contents = await fs.readFile(import.meta.filename, 'utf8');

    expect(getImportedModules(contents)).toEqual({
      staticImports: ['node:fs', './get-imported-modules.js'],
      dynamicImportPrefixes: [],
    });
  });

  it('works with direct exports', () => {
    const contents = `export * from './component-a';
    export { ComponentB } from './component-b';

    import { ComponentC } from './component-c';
    export { ComponentC }`;
    expect(getImportedModules(contents)).toEqual({
      staticImports: ['./component-a', './component-b', './component-c'],
      dynamicImportPrefixes: [],
    });
  });

  it('works with regular imports and double quotes', () => {
    const contents = `import {
  Body,
  Button,
  Container,
  Column,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Row,
  Section,
  Text,
} from "@react-email/components";
import { Tailwind } from "@react-email/tailwind";
import { Component } from '../../my-component';

import * as React from "react";
    `;
    expect(getImportedModules(contents)).toEqual({
      staticImports: [
        '@react-email/components',
        '@react-email/tailwind',
        '../../my-component',
        'react',
      ],
      dynamicImportPrefixes: [],
    });
  });

  it('works with regular imports and single quotes', () => {
    const contents = `import {
  Body,
  Button,
  Container,
  Column,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Row,
  Section,
  Text,
} from 'react-email';
import { Tailwind } from '@react-email/tailwind';
import { Component } from '../../my-component';

import * as React from 'react';
    `;
    expect(getImportedModules(contents)).toEqual({
      staticImports: [
        'react-email',
        '@react-email/tailwind',
        '../../my-component',
        'react',
      ],
      dynamicImportPrefixes: [],
    });
  });

  it('works with commonjs require with double quotes', () => {
    const contents = `const {
  Body,
  Button,
  Container,
  Column,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Row,
  Section,
  Text,
} = require("@react-email/components");
const { Tailwind } = require("@react-email/tailwind");
const { Component } = require("../../my-component");

const React = require("react");
    `;
    expect(getImportedModules(contents)).toEqual({
      staticImports: [
        '@react-email/components',
        '@react-email/tailwind',
        '../../my-component',
        'react',
      ],
      dynamicImportPrefixes: [],
    });
  });

  it('works with commonjs require with single quotes', () => {
    const contents = `const {
  Body,
  Button,
  Container,
  Column,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Row,
  Section,
  Text,
} = require('@react-email/components');
const { Tailwind } = require('@react-email/tailwind');
const { Component } = require('../../my-component');

const React = require('react');
    `;
    expect(getImportedModules(contents)).toEqual({
      staticImports: [
        '@react-email/components',
        '@react-email/tailwind',
        '../../my-component',
        'react',
      ],
      dynamicImportPrefixes: [],
    });
  });

  it('treats dynamic import() with a string literal as a static import', () => {
    const contents = `const mod = await import('./my-module.json');`;
    expect(getImportedModules(contents)).toEqual({
      staticImports: ['./my-module.json'],
      dynamicImportPrefixes: [],
    });
  });

  it('captures the leading static prefix of dynamic import() template literals', () => {
    const contents = `
      i18next.use(
        resourcesToBackend(
          (lng, ns) => import(\`./messages/\${lng}/\${ns}.json\`),
        ),
      );
    `;
    expect(getImportedModules(contents)).toEqual({
      staticImports: [],
      dynamicImportPrefixes: ['./messages/'],
    });
  });

  it('ignores dynamic import() template literals that start with an interpolation', () => {
    // biome-ignore lint/suspicious/noTemplateCurlyInString: the `${base}` here is intentionally raw source text, not a template-string interpolation.
    const contents = 'const m = await import(`${base}/file.json`);';
    expect(getImportedModules(contents)).toEqual({
      staticImports: [],
      dynamicImportPrefixes: [],
    });
  });

  it('treats a dynamic import() template literal with no interpolation as a static import', () => {
    const contents = 'const m = await import(`./my-module.json`);';
    expect(getImportedModules(contents)).toEqual({
      staticImports: ['./my-module.json'],
      dynamicImportPrefixes: [],
    });
  });

  it('includes type-only imports and exports', () => {
    const contents = `
      import type { A } from './a';
      import { type B } from './b';
      export type { C } from './c';
      export type * from './d';
      import e = require('./e');
    `;
    expect(getImportedModules(contents)).toEqual({
      staticImports: ['./a', './b', './c', './d', './e'],
      dynamicImportPrefixes: [],
    });
  });

  it('finds imports nested inside TypeScript and JSX', () => {
    const contents = `
      declare module 'module' {
        import { A } from './a';
      }
      @decorate(require('./b'))
      class Example<T> {
        static value = require('./c') as Example<string>;
        load = async <K,>(key: K) => import('./d');
      }
      export default () => <Text icon={require('./e')}>{import('./f')}</Text>;
    `;
    expect(getImportedModules(contents)).toEqual({
      staticImports: ['./a', './b', './c', './d', './e', './f'],
      dynamicImportPrefixes: [],
    });
  });

  it('ignores imports written in comments, strings, JSX text and regular expressions', () => {
    const contents = `
      // import './comment';
      /* require('./block-comment') */
      const text = "import a from './string'";
      const template = \`require('./template') \${require('./real')}\`;
      const pattern = /import '.\\/pattern'/;
      export default () => <Text title="import './attribute'">import b from './jsx'; don't</Text>;
    `;
    expect(getImportedModules(contents)).toEqual({
      staticImports: ['./real'],
      dynamicImportPrefixes: [],
    });
  });

  it('ignores calls that are not a plain require() or import() of one path', () => {
    const contents = `
      require(path);
      require('./a', options);
      require.resolve('./b');
      loader.require('./c');
      import(path);
    `;
    expect(getImportedModules(contents)).toEqual({
      staticImports: [],
      dynamicImportPrefixes: [],
    });
  });

  it('finds imports in a file that declares the same name twice', () => {
    const contents = `
      import { Text } from './a';
      import { Text } from './b';
    `;
    expect(getImportedModules(contents)).toEqual({
      staticImports: ['./a', './b'],
      dynamicImportPrefixes: [],
    });
  });

  it('throws when the file cannot be parsed', () => {
    expect(() =>
      getImportedModules(`import { Text } from './a'; import {`),
    ).toThrow('Unexpected token');
  });
});
