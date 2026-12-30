import fs from 'node:fs/promises';
import path from 'node:path';
import { parse } from '@babel/parser';
import { getTailwindMetadata } from './get-tailwind-metadata';

describe('getTailwindMetadata()', () => {
  test('with the netlify-welcome demo email', async () => {
    const emailPath = path.resolve(
      __dirname,
      '../../../../../../apps/demo/emails/Community/welcome/netlify-welcome.tsx',
    );
    const reactCode = await fs.readFile(emailPath, 'utf8');
    const ast = parse(reactCode, {
      strictMode: false,
      errorRecovery: true,
      sourceType: 'unambiguous',
      plugins: ['jsx', 'typescript', 'decorators'],
    });

    const tailwindMetadata = await getTailwindMetadata(
      ast,
      reactCode,
      emailPath,
    );

    expect(tailwindMetadata.hasTailwind).toBe(true);
  });
});
