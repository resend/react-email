import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import type { Options } from '@react-email/render';
import { type BuildFailure, build, stop } from 'esbuild';
import logSymbols from 'log-symbols';
import { externalCssTree } from '../utils/esbuild/external-css-tree.js';
import { inlineCssLoader } from '../utils/esbuild/inline-css-loader.js';
import { loadEsbuildPlugins } from '../utils/esbuild/load-esbuild-plugins.js';
import { renderingUtilitiesExporter } from '../utils/esbuild/renderring-utilities-exporter.js';
import { sharedLibraries } from '../utils/esbuild/shared-libraries.js';
import {
  type EmailsDirectory,
  getEmailsDirectoryMetadata,
} from '../utils/get-emails-directory-metadata.js';
import { tree } from '../utils/index.js';
import { registerSpinnerAutostopping } from '../utils/register-spinner-autostopping.js';
import {
  createSpinner,
  type Spinner,
  stopSpinnerAndPersist,
} from '../utils/spinner.js';

const getEmailTemplatesFromDirectory = (emailDirectory: EmailsDirectory) => {
  const templatePaths = [] as string[];
  for (const filename of emailDirectory.emailFilenames) {
    templatePaths.push(path.join(emailDirectory.absolutePath, filename));
  }
  for (const directory of emailDirectory.subDirectories) {
    templatePaths.push(...getEmailTemplatesFromDirectory(directory));
  }

  return templatePaths;
};

// The deepest folder containing every template, which is the output root
// esbuild picks when it builds all templates at once.
const getCommonDirectory = (filePaths: string[]) =>
  filePaths
    .map((filePath) => path.dirname(filePath))
    .reduce((common, directory) => {
      let shared = common;
      while (
        directory !== shared &&
        !directory.startsWith(`${shared}${path.sep}`)
      ) {
        shared = path.dirname(shared);
      }
      return shared;
    });

type ExportTemplatesOptions = Options & {
  extension?: string;
  silent?: boolean;
  pretty?: boolean;
  /** Path to a module exporting the esbuild plugins to apply when bundling templates */
  esbuildPlugins?: string;
};

const isInside = (parent: string, child: string) =>
  child.startsWith(`${parent}${path.sep}`);

const resolveRealPath = (filePath: string) => {
  try {
    return fs.realpathSync.native(filePath);
  } catch {
    return path.resolve(filePath);
  }
};

const normalizeForComparison = (filePath: string) => {
  const resolved = resolveRealPath(filePath);
  return process.platform === 'win32' || process.platform === 'darwin'
    ? resolved.toLowerCase()
    : resolved;
};

export const getUnsafeOutDirMessage = (
  outDir: string,
  emailsDirectoryPath: string,
  {
    cwd,
    homeDirectory,
    templatePaths = [],
  }: { cwd: string; homeDirectory: string; templatePaths?: string[] },
): string | undefined => {
  const resolvedOutDir = normalizeForComparison(path.resolve(cwd, outDir));
  const resolvedCwd = normalizeForComparison(cwd);
  const resolvedHomeDirectory = normalizeForComparison(homeDirectory);
  const resolvedEmailsDirectory = normalizeForComparison(
    path.resolve(cwd, emailsDirectoryPath),
  );
  const staticDirectory = path.join(resolvedEmailsDirectory, 'static');

  if (resolvedOutDir === path.parse(resolvedOutDir).root) {
    return "--outDir can't be the filesystem root.";
  }

  if (resolvedOutDir === resolvedHomeDirectory) {
    return "--outDir can't be your home directory.";
  }

  if (isInside(resolvedOutDir, resolvedHomeDirectory)) {
    return "--outDir can't contain your home directory.";
  }

  if (resolvedOutDir === resolvedCwd) {
    return "--outDir can't be the project directory.";
  }

  if (isInside(resolvedOutDir, resolvedCwd)) {
    return "--outDir can't contain the project directory.";
  }

  if (
    resolvedOutDir === resolvedEmailsDirectory ||
    isInside(resolvedOutDir, resolvedEmailsDirectory) ||
    templatePaths
      .map(normalizeForComparison)
      .some(
        (templatePath) =>
          templatePath === resolvedOutDir ||
          isInside(resolvedOutDir, templatePath),
      )
  ) {
    return "--outDir can't contain your email templates.";
  }

  if (
    resolvedOutDir === staticDirectory ||
    isInside(staticDirectory, resolvedOutDir)
  ) {
    return "--outDir can't be your static assets directory.";
  }

  return undefined;
};

// Batch so esbuild's Go-side dep graph isn't held for every entry at once.
const BUILD_BATCH_SIZE = 10;

// Render each batch in a worker so its V8 isolate is freed on exit;
// require.cache alone doesn't release the inlined react-email bundles.
const RENDER_BATCH_SIZE = 15;

const MAX_RENDER_WORKERS = Math.min(2, os.availableParallelism());

const renderWorkerSource = `
const { unlinkSync, writeFileSync } = require('node:fs');
const { parentPort, workerData } = require('node:worker_threads');

const { templates, options, extension } = workerData;

(async () => {
  for (const template of templates) {
    try {
      const emailModule = require(template);
      const rendered = await emailModule.render(
        emailModule.reactEmailCreateReactElement(emailModule.default, {}),
        options,
      );
      const htmlPath = template.replace(/\\.cjs$/, extension);
      writeFileSync(htmlPath, rendered);
      unlinkSync(template);
      parentPort.postMessage({ type: 'progress', template });
    } catch (exception) {
      parentPort.postMessage({
        type: 'error',
        template,
        message: exception && exception.stack ? exception.stack : String(exception),
      });
      process.exit(1);
    }
  }
})();
`;

type RenderWorkerMessage =
  | { type: 'progress'; template: string }
  | { type: 'error'; template: string; message: string };

/*
  This first builds all the templates using esbuild and then puts the output in the `.js`
  files. Then these `.js` files are imported dynamically and rendered to `.html` files
  using the `render` function.
 */
export const exportTemplates = async (
  pathToWhereEmailMarkupShouldBeDumped: string,
  emailsDirectoryPath: string,
  options: ExportTemplatesOptions,
) => {
  let spinner: Spinner | undefined;
  if (!options.silent) {
    spinner = createSpinner('Preparing files...\n');
    spinner.start();
    registerSpinnerAutostopping(spinner);
  }

  const emailsDirectoryMetadata = await getEmailsDirectoryMetadata(
    path.resolve(process.cwd(), emailsDirectoryPath),
    true,
  );

  if (typeof emailsDirectoryMetadata === 'undefined') {
    if (spinner) {
      stopSpinnerAndPersist(spinner, {
        symbol: logSymbols.error,
        text: `Could not find the directory at ${emailsDirectoryPath}`,
      });
    } else {
      console.error(`Could not find the directory at ${emailsDirectoryPath}`);
    }
    process.exit(1);
  }

  const resolvedPathToWhereEmailMarkupShouldBeDumped = path.resolve(
    process.cwd(),
    pathToWhereEmailMarkupShouldBeDumped,
  );

  const allTemplates = getEmailTemplatesFromDirectory(emailsDirectoryMetadata);

  if (fs.existsSync(resolvedPathToWhereEmailMarkupShouldBeDumped)) {
    const unsafeOutDirMessage = getUnsafeOutDirMessage(
      resolvedPathToWhereEmailMarkupShouldBeDumped,
      emailsDirectoryPath,
      {
        cwd: process.cwd(),
        homeDirectory: os.homedir(),
        templatePaths: allTemplates,
      },
    );

    if (unsafeOutDirMessage) {
      const message = `${unsafeOutDirMessage} Choose a different --outDir, such as "out".`;

      if (spinner) {
        stopSpinnerAndPersist(spinner, {
          symbol: logSymbols.error,
          text: message,
        });
      } else {
        console.error(message);
      }

      process.exit(1);
    }

    fs.rmSync(resolvedPathToWhereEmailMarkupShouldBeDumped, {
      recursive: true,
    });
  }

  try {
    const userPlugins = options.esbuildPlugins
      ? await loadEsbuildPlugins(
          path.resolve(process.cwd(), options.esbuildPlugins),
        )
      : [];

    // Each batch would otherwise pick its own root from only its templates,
    // and batches from different folders could write to the same paths.
    const outputRoot =
      allTemplates.length > 0
        ? getCommonDirectory(allTemplates)
        : emailsDirectoryMetadata.absolutePath;

    for (let i = 0; i < allTemplates.length; i += BUILD_BATCH_SIZE) {
      const batch = allTemplates.slice(i, i + BUILD_BATCH_SIZE);
      await build({
        bundle: true,
        entryPoints: batch,
        format: 'cjs',
        jsx: 'automatic',
        loader: { '.js': 'jsx' },
        logLevel: 'silent',
        outExtension: { '.js': '.cjs' },
        outbase: outputRoot,
        outdir: pathToWhereEmailMarkupShouldBeDumped,
        platform: 'node',
        plugins: [
          externalCssTree(),
          inlineCssLoader(),
          renderingUtilitiesExporter(batch),
          ...(userPlugins.length > 0 ? userPlugins : [sharedLibraries()]),
        ],
        write: true,
      });
      await stop();
    }
  } catch (exception) {
    if (spinner) {
      stopSpinnerAndPersist(spinner, {
        symbol: logSymbols.error,
        text: 'Failed to build emails',
      });
    }

    const buildFailure = exception as BuildFailure;
    console.error(`\n${buildFailure.message}`);

    process.exit(1);
  }

  if (spinner) {
    spinner.succeed();
  }

  const allBuiltTemplates = fs
    .readdirSync(resolvedPathToWhereEmailMarkupShouldBeDumped, {
      recursive: true,
      withFileTypes: true,
    })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.cjs'))
    .map((entry) => path.join(entry.parentPath, entry.name));

  const extension =
    options.extension && options.extension.length > 0
      ? options.extension.startsWith('.')
        ? options.extension
        : `.${options.extension}`
      : options.plainText
        ? '.txt'
        : '.html';

  if (spinner && allBuiltTemplates.length > 0) {
    spinner.setText(`rendering ${allBuiltTemplates[0]?.split('/').pop()}`);
    spinner.start();
  }

  const renderBatch = async (batch: string[]) => {
    let failedTemplate: string | undefined;
    let failureMessage: string | undefined;

    try {
      await new Promise<void>((resolve, reject) => {
        const worker = new Worker(renderWorkerSource, {
          eval: true,
          workerData: { templates: batch, options, extension },
        });
        worker.on('message', (msg: RenderWorkerMessage) => {
          if (msg.type === 'progress') {
            if (spinner) {
              spinner.setText(`rendering ${msg.template.split('/').pop()}`);
            }
          } else if (msg.type === 'error') {
            failedTemplate = msg.template;
            failureMessage = msg.message;
          }
        });
        worker.on('error', reject);
        worker.on('exit', (code) => {
          if (code !== 0) {
            reject(
              new Error(
                failureMessage ?? `Render worker exited with code ${code}`,
              ),
            );
          } else {
            resolve();
          }
        });
      });
    } catch (exception) {
      if (spinner) {
        stopSpinnerAndPersist(spinner, {
          symbol: logSymbols.error,
          text: failedTemplate
            ? `failed when rendering ${failedTemplate.split('/').pop()}`
            : 'failed when rendering',
        });
      }
      console.error(exception);
      process.exit(1);
    }
  };

  const batches: string[][] = [];
  for (let i = 0; i < allBuiltTemplates.length; i += RENDER_BATCH_SIZE) {
    batches.push(allBuiltTemplates.slice(i, i + RENDER_BATCH_SIZE));
  }
  const renderWorkers = options.esbuildPlugins ? 1 : MAX_RENDER_WORKERS;
  await Promise.all(
    Array.from({ length: renderWorkers }, async () => {
      for (let batch = batches.shift(); batch; batch = batches.shift()) {
        await renderBatch(batch);
      }
    }),
  );

  if (spinner) {
    spinner.succeed('Rendered all files');
    spinner.setText('Copying static files');
    spinner.start();
  }

  // ex: emails/static
  const staticDirectoryPath = path.join(emailsDirectoryPath, 'static');

  if (fs.existsSync(staticDirectoryPath)) {
    const pathToDumpStaticFilesInto = path.join(
      pathToWhereEmailMarkupShouldBeDumped,
      'static',
    );
    // cp('-r', ...) will copy *inside* of the static directory if it exists
    // causing a duplication of static files, so we need to delete ir first
    if (fs.existsSync(pathToDumpStaticFilesInto))
      await fs.promises.rm(pathToDumpStaticFilesInto, { recursive: true });

    try {
      await fs.promises.cp(staticDirectoryPath, pathToDumpStaticFilesInto, {
        recursive: true,
      });
    } catch (exception) {
      console.error(exception);
      if (spinner) {
        stopSpinnerAndPersist(spinner, {
          symbol: logSymbols.error,
          text: 'Failed to copy static files',
        });
      }
      console.error(
        `Something went wrong while copying the file to ${pathToWhereEmailMarkupShouldBeDumped}/static, ${exception}`,
      );
      process.exit(1);
    }
  }

  if (spinner && !options.silent) {
    spinner.succeed();

    const fileTree = await tree(pathToWhereEmailMarkupShouldBeDumped, 4);

    console.log(fileTree);
    console.log(`${logSymbols.success} Successfully exported emails`);
  }
};
