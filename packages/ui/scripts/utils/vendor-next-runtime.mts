import fs from 'node:fs';
import path from 'node:path';

const vendoredPackages = [
  'next',
  '@next/env',
  '@swc/helpers',
  'client-only',
  'react',
  'react-dom',
  'styled-jsx',
];

const ignoredPackages = [
  // resolved from the dependencies of @react-email/ui
  'esbuild',
  '@esbuild/*',
  'jiti',
  // only for image optimization, which the preview server turns off
  'sharp',
  '@img/*',
  'detect-libc',
  'semver',
  // only for NEXT_PRIVATE_LOCAL_WEBPACK
  'webpack',
];

const matchesPackage = (patterns: string[], packageName: string) =>
  patterns.some((pattern) =>
    pattern.endsWith('/*')
      ? packageName.startsWith(pattern.slice(0, -1))
      : pattern === packageName,
  );

const splitPackagePath = (filePath: string) => {
  const segments = filePath.split(path.sep);
  const packageStart = segments.lastIndexOf('node_modules') + 1;
  if (packageStart === 0) {
    return undefined;
  }
  const fileStart =
    packageStart + (segments[packageStart]?.[0] === '@' ? 2 : 1);
  return {
    name: segments.slice(packageStart, fileStart).join('/'),
    root: segments.slice(0, fileStart).join(path.sep),
    file: segments.slice(fileStart).join(path.sep),
  };
};

const findTraces = (buildDirectory: string) =>
  fs
    .readdirSync(buildDirectory, { recursive: true, encoding: 'utf8' })
    .filter(
      (file) =>
        file.endsWith('.nft.json') &&
        !file.startsWith('node_modules') &&
        !file.startsWith('standalone'),
    )
    .map((file) => path.join(buildDirectory, file));

const readTrace = (tracePath: string) => {
  const { files } = JSON.parse(fs.readFileSync(tracePath, 'utf8')) as {
    files: string[];
  };
  return files.map((file) => path.resolve(path.dirname(tracePath), file));
};

// Next checks that these files exist whenever it loads a config, but the trace
// doesn't have them since they are only read by `next build`.
const findConfigAliasTargets = (nextDirectory: string) => {
  const configUtils = fs.readFileSync(
    path.join(nextDirectory, 'dist', 'server', 'config-utils.js'),
    'utf8',
  );
  return Array.from(
    configUtils.matchAll(/'next\/(dist\/compiled\/[^']+)'/g),
    ([, target]) => {
      const targetPath = path.join(nextDirectory, target!);
      return fs.existsSync(targetPath) ? targetPath : `${targetPath}.js`;
    },
  );
};

const findInstalledNextTo = (nextDirectory: string, packageName: string) => {
  const directory = path.join(path.dirname(nextDirectory), packageName);
  return fs.existsSync(directory) ? fs.realpathSync(directory) : undefined;
};

const isLicense = (filename: string) =>
  /^(licen[cs]e|notice|copying)/i.test(filename);

const findLicenses = (packageRoot: string, file: string) => {
  const licenses: string[] = [];
  let directory = path.dirname(file);
  while (true) {
    for (const filename of fs.readdirSync(path.join(packageRoot, directory))) {
      if (isLicense(filename)) {
        licenses.push(path.join(directory, filename));
      }
    }
    if (directory === '.') {
      return licenses;
    }
    directory = path.dirname(directory);
  }
};

export const vendorNextRuntime = (
  buildDirectory: string,
  nextDirectory: string,
) => {
  const destination = path.join(buildDirectory, 'node_modules');
  const packageRoots = new Map<string, string>();
  const files = new Map<string, string>();

  const tracedFiles = [
    ...findTraces(buildDirectory).flatMap(readTrace),
    ...findConfigAliasTargets(nextDirectory),
  ];

  for (const tracedFile of new Set(tracedFiles)) {
    if (
      tracedFile.startsWith(destination + path.sep) ||
      !fs.statSync(tracedFile, { throwIfNoEntry: false })?.isFile()
    ) {
      continue;
    }

    const packagePath = splitPackagePath(tracedFile);
    if (!packagePath || matchesPackage(ignoredPackages, packagePath.name)) {
      continue;
    }
    if (!matchesPackage(vendoredPackages, packagePath.name)) {
      throw new Error(
        `Next now needs "${packagePath.name}" to run the preview server. Add it to the vendored or to the ignored packages in ${import.meta.filename}.`,
      );
    }

    const rootUsedByNext = findInstalledNextTo(nextDirectory, packagePath.name);
    if (rootUsedByNext && rootUsedByNext !== packagePath.root) {
      continue;
    }
    const knownRoot = packageRoots.get(packagePath.name);
    if (knownRoot && knownRoot !== packagePath.root) {
      throw new Error(
        `Next needs two copies of "${packagePath.name}" to run the preview server: ${knownRoot} and ${packagePath.root}.`,
      );
    }
    packageRoots.set(packagePath.name, packagePath.root);

    for (const file of [
      packagePath.file,
      ...findLicenses(packagePath.root, packagePath.file),
    ]) {
      files.set(
        path.join(destination, packagePath.name, file),
        path.join(packagePath.root, file),
      );
    }
  }

  for (const [to, from] of files) {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  }
};
