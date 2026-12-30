import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { vendorNextRuntime } from './utils/vendor-next-runtime.mjs';

const previewServerRoot = path.resolve(import.meta.dirname, '../');
const buildDirectory = path.join(previewServerRoot, '.next');

const nextBuildProcess = spawn('pnpm next build', {
  shell: true,
  stdio: 'inherit',
  cwd: previewServerRoot,
});

process.on('SIGINT', () => {
  nextBuildProcess.kill('SIGINT');
});

const replaceSymlinksWithReexports = (nodeModules: string) => {
  if (!fs.existsSync(nodeModules)) {
    return;
  }

  for (const entry of fs.readdirSync(nodeModules, { withFileTypes: true })) {
    if (!entry.isSymbolicLink()) {
      continue;
    }

    const entryPath = path.join(nodeModules, entry.name);
    const { name } = JSON.parse(
      fs.readFileSync(path.join(entryPath, 'package.json'), 'utf8'),
    ) as { name: string };

    fs.unlinkSync(entryPath);
    fs.mkdirSync(entryPath);
    fs.writeFileSync(
      path.join(entryPath, 'package.json'),
      JSON.stringify({
        name: entry.name,
        exports: { import: './index.mjs', require: './index.cjs' },
      }),
    );
    fs.writeFileSync(
      path.join(entryPath, 'index.cjs'),
      `module.exports = require('${name}');\n`,
    );
    fs.writeFileSync(
      path.join(entryPath, 'index.mjs'),
      `export * from '${name}';\nexport { default } from '${name}';\n`,
    );
  }
};

const removeBuildOnlyFiles = () => {
  for (const directory of ['build', 'cache', 'standalone']) {
    fs.rmSync(path.join(buildDirectory, directory), {
      recursive: true,
      force: true,
    });
  }

  for (const file of fs.readdirSync(buildDirectory, {
    recursive: true,
    encoding: 'utf8',
  })) {
    if (file.endsWith('.map') || file.endsWith('.nft.json')) {
      fs.rmSync(path.join(buildDirectory, file));
    }
  }
};

nextBuildProcess.on('exit', (code) => {
  if (code !== 0) {
    console.error(`next build failed with exit code ${code}`);
    process.exit(code);
  }

  replaceSymlinksWithReexports(path.join(buildDirectory, 'node_modules'));
  vendorNextRuntime(
    buildDirectory,
    fs.realpathSync(path.join(previewServerRoot, 'node_modules', 'next')),
  );
  removeBuildOnlyFiles();
});
