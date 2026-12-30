import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';
import { externalCssTree } from './external-css-tree.js';

describe('externalCssTree()', () => {
  it.each([
    'css-tree',
    'css-tree/dist/csstree.esm',
  ])('loads %s when Node.js cannot require() ES modules', async (specifier) => {
    const { outputFiles } = await build({
      bundle: true,
      format: 'cjs',
      platform: 'node',
      plugins: [externalCssTree()],
      stdin: {
        contents: `
          import { generate, parse } from '${specifier}';
          process.stdout.write(generate(parse('a { color: red }')));
        `,
        resolveDir: import.meta.dirname,
      },
      write: false,
    });

    const output = execFileSync(
      process.execPath,
      ['--no-experimental-require-module', '--input-type=commonjs'],
      { encoding: 'utf8', input: outputFiles[0]!.text },
    );

    expect(output).toBe('a{color:red}');
  });
});
