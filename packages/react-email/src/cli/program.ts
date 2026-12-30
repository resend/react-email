import { InvalidArgumentError, Option, program } from 'commander';
import { ALL_EMAIL_CLIENTS } from './utils/email-clients.js';
import { packageJson } from './utils/packageJson.js';

const parseClientsOption = (value: string): string => {
  const requested = value
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);

  if (requested.length === 0) {
    throw new InvalidArgumentError(
      '--clients requires at least one email client.',
    );
  }

  const known = new Set<string>(ALL_EMAIL_CLIENTS);
  const invalid = requested.filter((entry) => !known.has(entry));
  if (invalid.length > 0) {
    throw new InvalidArgumentError(
      `Unknown email client(s): ${invalid.join(', ')}. Supported: ${ALL_EMAIL_CLIENTS.join(', ')}.`,
    );
  }

  return requested.join(',');
};

const PACKAGE_NAME = 'react-email';

program
  .name(PACKAGE_NAME)
  .description('A live preview of your emails right in your browser')
  .version(packageJson.version);

program
  .command('dev')
  .description('Starts the preview email development app')
  .option('-d, --dir <path>', 'Directory with your email templates', './emails')
  .option('-p --port <port>', 'Port to run dev server on', '3000')
  .option(
    '-c, --clients <clients>',
    'Comma-separated list of email clients to show compatibility warnings for (overrides COMPATIBILITY_EMAIL_CLIENTS)',
    parseClientsOption,
  )
  .option(
    '--esbuild-plugins <path>',
    'Path to a module whose default export is an array of esbuild plugins (or a function returning one) applied when bundling email templates',
  )
  .action(async (options) => {
    const { dev } = await import('./commands/dev.js');
    await dev(options);
  });

program
  .command('build')
  .description('Copies the preview app for onto .react-email and builds it')
  .option('-d, --dir <path>', 'Directory with your email templates', './emails')
  .addOption(
    // deprecated
    new Option('-p, --packageManager <name>').hideHelp(),
  )
  .option(
    '--esbuild-plugins <path>',
    'Path to a module whose default export is an array of esbuild plugins (or a function returning one) applied when bundling email templates',
  )
  .action(async (options) => {
    const { build } = await import('./commands/build.js');
    await build(options);
  });

program
  .command('start')
  .description('Runs the built preview app that is inside of ".react-email"')
  .action(async () => {
    const { start } = await import('./commands/start.js');
    await start();
  });

program
  .command('export')
  .description('Build the templates to the `out` directory')
  .option('--outDir <path>', 'Output directory', 'out')
  .option('-p, --pretty', 'Pretty print the output', false)
  .option('-t, --plainText', 'Set output format as plain text', false)
  .option('-d, --dir <path>', 'Directory with your email templates', './emails')
  .option(
    '-e, --extension <extension>',
    'Set a custom file extension for rendered emails (e.g. blade.php)',
  )
  .option(
    '-s, --silent',
    'To, or not to show a spinner with process information',
    false,
  )
  .option(
    '--esbuild-plugins <path>',
    'Path to a module whose default export is an array of esbuild plugins (or a function returning one) applied when bundling email templates',
  )
  .action(
    async ({
      outDir,
      pretty,
      plainText,
      silent,
      dir: srcDir,
      extension,
      esbuildPlugins,
    }) => {
      const { exportTemplates } = await import('./commands/export.js');
      await exportTemplates(outDir, srcDir, {
        silent,
        plainText,
        pretty,
        extension,
        esbuildPlugins,
      });
    },
  );

const resend = program.command('resend');

resend
  .command('setup')
  .description(
    'Sets up the integration between the React Email CLI, and your Resend account through an API Key',
  )
  .action(async () => {
    const { resendSetup } = await import('./commands/resend/setup.js');
    await resendSetup();
  });

resend
  .command('reset')
  .description('Deletes your API Key from the React Email configuration')
  .action(async () => {
    const { resendReset } = await import('./commands/resend/reset.js');
    await resendReset();
  });

export { program };
