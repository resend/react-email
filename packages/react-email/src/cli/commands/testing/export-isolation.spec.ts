import fs from 'node:fs';
import path from 'node:path';
import { exportTemplates } from '../export.js';

const exportEmails = async (
  files: Record<string, string>,
  plugins?: string,
) => {
  const projectDirectory = fs.mkdtempSync(
    path.join(__dirname, 'export-isolation-'),
  );
  const emailsDirectory = path.join(projectDirectory, 'emails');
  const outputDirectory = path.join(projectDirectory, 'out');

  try {
    fs.mkdirSync(emailsDirectory);
    for (const [name, contents] of Object.entries(files)) {
      fs.writeFileSync(path.join(emailsDirectory, name), contents);
    }
    const pluginsPath = path.join(projectDirectory, 'plugins.mjs');
    if (plugins) fs.writeFileSync(pluginsPath, plugins);
    await exportTemplates(outputDirectory, emailsDirectory, {
      silent: true,
      esbuildPlugins: plugins ? pluginsPath : undefined,
    });

    return Object.fromEntries(
      fs
        .readdirSync(outputDirectory)
        .map((name) => [
          name,
          fs.readFileSync(path.join(outputDirectory, name), 'utf8'),
        ]),
    );
  } finally {
    fs.rmSync(projectDirectory, { recursive: true, force: true });
  }
};

test('templates do not share the state of the modules they import', {
  timeout: 30_000,
}, async () => {
  const email = `
    import { next } from './counter';
    export default function Email() { return <p>count {next()}</p>; }
  `;
  const output = await exportEmails({
    'counter.ts': 'let count = 0; export const next = () => ++count;',
    'first.tsx': email,
    'second.tsx': email,
  });

  expect(output['first.html']).toContain('count <!-- -->1');
  expect(output['second.html']).toBe(output['first.html']);
});

test('the Tailwind classes of a template do not change the other ones', {
  timeout: 30_000,
}, async () => {
  const email = (className: string) => `
    import { Head, Html, Tailwind } from 'react-email';
    export default function Email() {
      return (
        <Tailwind>
          <Html><Head /><body><a className="${className}">Link</a></body></Html>
        </Tailwind>
      );
    }
  `;
  const templates = {
    'first.tsx': email('hover:ring-2'),
    'second.tsx': email('hover:shadow-lg'),
  };
  const first = await exportEmails({ 'first.tsx': templates['first.tsx'] });
  const second = await exportEmails({ 'second.tsx': templates['second.tsx'] });

  expect(first['first.html']).toContain('box-shadow');
  expect(second['second.html']).toContain('box-shadow');
  expect(await exportEmails(templates)).toEqual({ ...first, ...second });
});

test('esbuild plugins can still transform the libraries of a template', {
  timeout: 30_000,
}, async () => {
  const output = await exportEmails(
    {
      'email.tsx': `
        import React from 'react';
        export default function Email() { return <p>{React.patched}</p>; }
      `,
    },
    `export default [{
      name: 'patch-react',
      setup(build) {
        build.onLoad({ filter: /node_modules[\\\\/]react[\\\\/]index\\.js$/ }, () => ({
          contents: "module.exports = { ...require('./cjs/react.development.js'), patched: 'by plugin' };",
        }));
      },
    }];`,
  );

  expect(output['email.html']).toContain('by plugin');
});
