import fs from 'node:fs';
import path from 'node:path';

const leaksIntoOtherFiles = /\bvi\.(mock|doMock|stubGlobal|resetModules)\(/;

export const findSpecsNeedingIsolation = (packageRoot: string) =>
  fs
    .globSync('{src,components}/**/*.spec.{ts,tsx}', {
      cwd: packageRoot,
      withFileTypes: true,
    })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .filter((file) => leaksIntoOtherFiles.test(fs.readFileSync(file, 'utf8')))
    .map((file) => path.relative(packageRoot, file).split(path.sep).join('/'))
    .sort();
