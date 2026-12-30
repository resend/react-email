import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { getUiLocation } from '../utils/get-ui-location.js';

const findNextBin = (builtPreviewPath: string) => {
  try {
    return createRequire(path.join(builtPreviewPath, 'package.json')).resolve(
      'next/dist/bin/next',
    );
  } catch {
    return undefined;
  }
};

export const start = async () => {
  try {
    const previewServerLocation = await getUiLocation();

    const usersProjectLocation = process.cwd();
    const builtPreviewPath = path.resolve(
      usersProjectLocation,
      './.react-email',
    );
    if (!fs.existsSync(builtPreviewPath)) {
      console.error(
        "Could not find .react-email, maybe you haven't ran email build?",
      );
      process.exit(1);
    }

    const nextBinPath = findNextBin(builtPreviewPath);
    if (!nextBinPath) {
      console.error(
        'Could not find the dependencies of .react-email, please run email build again',
      );
      process.exit(1);
    }

    const nextStart = spawn(
      process.execPath,
      [nextBinPath, 'start', builtPreviewPath],
      {
        cwd: previewServerLocation,
        stdio: 'inherit',
      },
    );

    process.on('SIGINT', () => {
      nextStart.kill('SIGINT');
    });

    nextStart.on('exit', (code) => {
      process.exit(code ?? 0);
    });
  } catch (error) {
    console.log(error);
    process.exit(1);
  }
};
