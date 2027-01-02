import { startDevServer } from './start-dev-server.js';

test.each([
  '20.19.0',
  '22.22.0',
])('refuses to start on Node %s', async (version) => {
  const versions = vi
    .spyOn(process, 'versions', 'get')
    .mockReturnValue({ ...process.versions, node: version });
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
    throw new Error('exited');
  });

  onTestFinished(() => {
    versions.mockRestore();
    error.mockRestore();
    exit.mockRestore();
  });

  await expect(startDevServer('emails', 'static', 3000)).rejects.toThrow(
    'exited',
  );

  expect(exit).toHaveBeenCalledWith(1);
  expect(error).toHaveBeenCalledWith(
    expect.stringContaining(
      `Node ${version} is not supported. Please upgrade to Node 24 or higher.`,
    ),
  );
});
