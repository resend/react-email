#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { requiredNodeFlags } from './utils/required-node-flags.js';

const hasRequiredFlags = requiredNodeFlags.every((flag) =>
  process.execArgv.includes(flag),
);

if (!hasRequiredFlags) {
  const child = spawn(
    process.execPath,
    [
      ...requiredNodeFlags,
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
