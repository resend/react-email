#!/usr/bin/env node
import { spawn } from 'node:child_process';

const requiredFlags = [
  '--experimental-vm-modules',
  '--disable-warning=ExperimentalWarning',
];

const hasRequiredFlags = requiredFlags.every((flag) =>
  process.execArgv.includes(flag),
);

if (!hasRequiredFlags) {
  const child = spawn(
    process.execPath,
    [
      ...requiredFlags,
      ...process.execArgv,
      process.argv[1] ?? '',
      ...process.argv.slice(2),
    ],
    { stdio: 'inherit' },
  );

  child.on('exit', (code) => {
    process.exit(code ?? 0);
  });
} else {
  const { program } = await import('./program.js');
  program.parse();
}
