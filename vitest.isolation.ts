import fs from 'node:fs';
import path from 'node:path';

const signsOfNeedingIsolation = [
  /\bvi\.(mock|doMock|stubGlobal|resetModules)\(/,
  /\bawait import\(\s*['"`](\.|@\/)/,
  /\bprocess\.(listeners|rawListeners|listenerCount)\(/,
  /\brequire\.cache\b/,
];

export const findSpecsNeedingIsolation = (packageRoot: string) =>
  ['src', 'components']
    .map((directory) => path.join(packageRoot, directory))
    .filter((directory) => fs.existsSync(directory))
    .flatMap((directory) =>
      fs.readdirSync(directory, { recursive: true, withFileTypes: true }),
    )
    .filter((entry) => entry.isFile() && /\.spec\.tsx?$/.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name))
    .filter((file) => {
      const contents = fs.readFileSync(file, 'utf8');
      return signsOfNeedingIsolation.some((sign) => sign.test(contents));
    })
    .map((file) => path.relative(packageRoot, file).split(path.sep).join('/'))
    .sort();
