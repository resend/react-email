import { parse } from '@babel/parser';
import type { Node } from '@babel/types';

export interface ImportedModules {
  staticImports: string[];
  dynamicImportPrefixes: string[];
}

const isNode = (value: unknown): value is Node =>
  typeof (value as Node | null | undefined)?.type === 'string';

export const getImportedModules = (contents: string): ImportedModules => {
  const staticImports: string[] = [];
  const dynamicImportPrefixes: string[] = [];
  const { program } = parse(contents, {
    sourceType: 'unambiguous',
    strictMode: false,
    errorRecovery: true,
    attachComment: false,
    plugins: ['jsx', 'typescript', 'decorators'],
  });

  const collectFrom = (node: Node) => {
    if (
      node.type === 'ImportDeclaration' ||
      node.type === 'ExportAllDeclaration' ||
      node.type === 'ExportNamedDeclaration'
    ) {
      if (node.source) {
        staticImports.push(node.source.value);
      }
    } else if (node.type === 'TSExternalModuleReference') {
      staticImports.push(node.expression.value);
    } else if (
      node.type === 'CallExpression' &&
      node.arguments.length === 1 &&
      (node.callee.type === 'Import' ||
        (node.callee.type === 'Identifier' && node.callee.name === 'require'))
    ) {
      const argument = node.arguments[0]!;
      if (argument.type === 'StringLiteral') {
        staticImports.push(argument.value);
      } else if (
        node.callee.type === 'Import' &&
        argument.type === 'TemplateLiteral'
      ) {
        const { cooked, raw } = argument.quasis[0]!.value;
        const leadingStatic = cooked ?? raw;
        if (leadingStatic.length > 0) {
          if (argument.expressions.length === 0) {
            staticImports.push(leadingStatic);
          } else {
            dynamicImportPrefixes.push(leadingStatic);
          }
        }
      }
    }

    for (const value of Object.values(node)) {
      if (Array.isArray(value)) {
        for (const child of value) {
          if (isNode(child)) collectFrom(child);
        }
      } else if (isNode(value)) {
        collectFrom(value);
      }
    }
  };
  collectFrom(program);

  return { staticImports, dynamicImportPrefixes };
};
