import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getEmailComponent } from './get-email-component';
import { renderWithSharedModules } from './render-with-shared-modules';

const jsxRuntimePath = path.resolve(__dirname, '../../jsx-runtime');

const renderShared = (emailPath: string) =>
  renderWithSharedModules(emailPath, jsxRuntimePath, [], undefined);

describe('renderWithSharedModules()', { timeout: 30_000 }, () => {
  let projectPath: string;

  const write = (relativePath: string, contents: string) => {
    const filePath = path.join(projectPath, relativePath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, contents, 'utf8');
    return filePath;
  };

  beforeEach(() => {
    projectPath = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), 'react-email-shared-modules-')),
    );
    for (const name of ['react', 'react-dom', 'react-email', 'tailwindcss']) {
      fs.mkdirSync(path.join(projectPath, 'node_modules'), {
        recursive: true,
      });
      fs.symlinkSync(
        fs.realpathSync(path.resolve(__dirname, '../../node_modules', name)),
        path.join(projectPath, 'node_modules', name),
        'junction',
      );
    }
  });

  afterEach(() => {
    fs.rmSync(projectPath, { recursive: true, force: true });
  });

  it('renders the same as bundling everything with the template', async () => {
    const emailPath = path.resolve(
      __dirname,
      './testing/vercel-invite-user.tsx',
    );
    const component = await getEmailComponent(emailPath, jsxRuntimePath);
    if ('error' in component) throw new Error(component.error.message);
    const element = component.createElement(
      component.emailComponent,
      component.emailComponent.PreviewProps,
    );

    const expected = {
      markup: await component.render(element),
      prettyMarkup: await component.render(element, { pretty: true }),
      plainText: await component.render(element, { plainText: true }),
    };

    expect(await renderShared(emailPath)).toMatchObject(expected);
    expect(await renderShared(emailPath)).toMatchObject(expected);
  });

  it('supports every way of importing a shared module', async () => {
    const emailPath = write(
      'email.tsx',
      `import React, { version } from 'react';
      import * as ReactNamespace from 'react';
      import plugin from 'tailwindcss/plugin';
      const required = require('react');
      const requiredPlugin = require('tailwindcss/plugin');
      const Email = ({ dynamicVersion, dynamicPlugin, sameNamespaces }) => (
        <p>{JSON.stringify([
          React === required,
          React.useState === ReactNamespace.useState,
          version === dynamicVersion,
          typeof plugin,
          typeof requiredPlugin,
          dynamicPlugin === plugin,
          sameNamespaces,
        ])}</p>
      );
      Email.PreviewProps = {
        dynamicVersion: (await import('react')).version,
        dynamicPlugin: (await import('tailwindcss/plugin')).default,
        sameNamespaces:
          (await import('tailwindcss/plugin')) ===
          (await import('tailwindcss/plugin')),
      };
      export default Email;`,
    );

    const { plainText } = await renderShared(emailPath);

    expect(JSON.parse(plainText)).toEqual([
      true,
      true,
      true,
      'function',
      'function',
      true,
      true,
    ]);
  });

  it('does not leak state from one template to the next', async () => {
    const emailPath = write(
      'email.tsx',
      `import * as React from 'react';
      React.Children.renders = (React.Children.renders ?? 0) + 1;
      export default () => <p>{React.Children.renders}</p>;`,
    );

    expect((await renderShared(emailPath)).plainText).toBe('1');
    expect((await renderShared(emailPath)).plainText).toBe('1');
  });

  it('picks up a shared package that changed on disk', async () => {
    write('node_modules/html-to-text/package.json', '{"name":"html-to-text"}');
    write('node_modules/html-to-text/index.js', 'exports.value = "before";');
    const emailPath = write(
      'email.tsx',
      `import { value } from 'html-to-text';
      export default () => <p>{value}</p>;`,
    );
    expect((await renderShared(emailPath)).plainText).toBe('before');

    write('node_modules/html-to-text/index.js', 'exports.value = "after!";');

    expect((await renderShared(emailPath)).plainText).toBe('after!');
  });

  it('keeps working after a template that does not bundle', async () => {
    const brokenPath = write('broken.tsx', `import 'react/not-a-module';`);
    const emailPath = write('email.tsx', 'export default () => <p>works</p>;');

    await expect(renderShared(brokenPath)).rejects.toThrow();
    expect((await renderShared(emailPath)).plainText).toBe('works');
  });
});
