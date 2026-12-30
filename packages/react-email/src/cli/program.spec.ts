import { program } from './program.js';

const loaded = vi.hoisted(() => [] as string[]);
const commands = vi.hoisted(() => ({
  dev: vi.fn(),
  build: vi.fn(),
  start: vi.fn(),
  exportTemplates: vi.fn(),
  resendSetup: vi.fn(),
  resendReset: vi.fn(),
}));

vi.mock('./commands/dev.js', () => {
  loaded.push('dev');
  return { dev: commands.dev };
});
vi.mock('./commands/build.js', () => {
  loaded.push('build');
  return { build: commands.build };
});
vi.mock('./commands/start.js', () => {
  loaded.push('start');
  return { start: commands.start };
});
vi.mock('./commands/export.js', () => {
  loaded.push('export');
  return { exportTemplates: commands.exportTemplates };
});
vi.mock('./commands/resend/setup.js', () => {
  loaded.push('resend setup');
  return { resendSetup: commands.resendSetup };
});
vi.mock('./commands/resend/reset.js', () => {
  loaded.push('resend reset');
  return { resendReset: commands.resendReset };
});

const run = (...args: string[]) =>
  program.parseAsync(['node', 'email', ...args]);

test.each([
  ['--help', 'commander.helpDisplayed'],
  ['--version', 'commander.version'],
])('%s does not load any command', async (flag, code) => {
  const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
  program.exitOverride();
  onTestFinished(() => {
    write.mockRestore();
  });

  await expect(run(flag)).rejects.toMatchObject({ code });
  expect(write).toHaveBeenCalled();
  expect(loaded).toEqual([]);
});

test('each command is only loaded when it runs', async () => {
  expect(loaded).toEqual([]);

  await run('export');
  expect(loaded).toEqual(['export']);

  await run('dev');
  await run('build');
  await run('start');
  await run('resend', 'setup');
  await run('resend', 'reset');
  expect(loaded).toEqual([
    'export',
    'dev',
    'build',
    'start',
    'resend setup',
    'resend reset',
  ]);
  for (const command of Object.values(commands)) {
    expect(command).toHaveBeenCalledTimes(1);
  }
});

test('options reach the command', async () => {
  await run('export', '--outDir', 'html', '--dir', 'src/emails', '--pretty');
  expect(commands.exportTemplates).toHaveBeenLastCalledWith(
    'html',
    'src/emails',
    {
      silent: false,
      plainText: false,
      pretty: true,
      extension: undefined,
      esbuildPlugins: undefined,
    },
  );

  await run('dev', '--port', '4000', '--clients', 'Gmail, outlook');
  expect(commands.dev).toHaveBeenLastCalledWith({
    dir: './emails',
    port: '4000',
    clients: 'gmail,outlook',
  });
});
