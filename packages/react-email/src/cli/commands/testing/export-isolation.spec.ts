import fs from 'node:fs';
import path from 'node:path';
import { exportTemplates } from '../export.js';

const exportEmails = async (files: Record<string, string>) => {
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
    await exportTemplates(outputDirectory, emailsDirectory, { silent: true });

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

test('the Tailwind classes of a template do not change the next one', {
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
  const alone = await exportEmails({ 'second.tsx': email('hover:ring-2') });
  const together = await exportEmails({
    'first.tsx': email('hover:ring-red-500'),
    'second.tsx': email('hover:ring-2'),
  });

  expect(alone['second.html']).toContain('box-shadow');
  expect(together['second.html']).toBe(alone['second.html']);
});
