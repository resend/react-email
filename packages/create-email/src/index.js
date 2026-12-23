#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Command } from 'commander';
import { Spinner } from 'picospinner';
import { tree } from './tree.js';

const filename = fileURLToPath(import.meta.url);
const dirname = path.dirname(filename);

const packageJson = JSON.parse(
  fs.readFileSync(path.resolve(dirname, '../package.json'), 'utf8'),
);

const getLatestVersionOfTag = async (packageName, tag) => {
  const response = await fetch(
    `https://registry.npmjs.org/${packageName}/${tag}`,
  );

  if (response.status === 404) {
    console.error(`Tag ${tag} does not exist for ${packageName}.`);
    process.exit(1);
  }

  if (!response.ok) {
    console.error(
      `Failed to fetch tag ${tag} for ${packageName}: HTTP ${response.status}`,
    );
    process.exit(1);
  }

  const { version } = await response.json();

  if (!version || !/^\d+\.\d+\.\d+.*$/.test(version)) {
    console.error('Invalid version received, something has gone very wrong.');
    process.exit(1);
  }

  return version;
};

const isInteractiveStream = (stream) => {
  if (!stream.isTTY) return false;
  if (process.env.TERM === 'dumb') return false;
  if (process.env.CI) return false;
  return true;
};

const init = async (name, { tag }) => {
  let projectPath = name;

  if (!projectPath) {
    projectPath = path.join(process.cwd(), 'react-email-starter');
  }

  if (typeof projectPath === 'string') {
    projectPath = projectPath.trim();
  }

  const templatePath = path.resolve(dirname, '../template');
  const resolvedProjectPath = path.resolve(projectPath);

  if (fs.existsSync(resolvedProjectPath)) {
    console.error(`Project called ${projectPath} already exists!`);
    process.exit(1);
  }

  const spinner = isInteractiveStream(process.stdout)
    ? new Spinner('Preparing files...')
    : undefined;
  spinner?.start();

  // Not cpSync: before Node 24.15 it fails on Windows paths with non-ASCII characters.
  await fs.promises.cp(templatePath, resolvedProjectPath, {
    recursive: true,
  });
  const templatePackageJsonPath = path.resolve(
    resolvedProjectPath,
    './package.json',
  );
  const templatePackageJson = fs.readFileSync(templatePackageJsonPath, 'utf8');
  fs.writeFileSync(
    templatePackageJsonPath,
    templatePackageJson.replaceAll(
      'INSERT_REACT_EMAIL_VERSION',
      await getLatestVersionOfTag('react-email', tag),
    ),
    'utf8',
  );

  const readyText = 'React Email Starter files ready';
  if (spinner) spinner.succeed(readyText);
  else console.info(`✔ ${readyText}`);

  console.info(
    await tree(resolvedProjectPath, 4, (dirent) => {
      return !path
        .join(dirent.parentPath, dirent.name)
        .includes('node_modules');
    }),
  );
};

new Command()
  .name(packageJson.name)
  .version(packageJson.version)
  .description('The easiest way to get started with React Email')
  .arguments('[dir]', 'Path to initialize the project')
  .option('-t, --tag <tag>', 'Tag of React Email versions to use', 'latest')
  .action(init)
  .parse(process.argv);
