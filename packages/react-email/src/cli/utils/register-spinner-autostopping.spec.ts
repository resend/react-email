test('interrupting a command stops its spinners and exits', async () => {
  const existing = process.listeners('SIGINT');
  const { registerSpinnerAutostopping } = await import(
    './register-spinner-autostopping.js'
  );
  const added = process
    .listeners('SIGINT')
    .filter((listener) => !existing.includes(listener));
  expect(added).toHaveLength(1);

  const spinner = { running: true, stop: vi.fn() };
  registerSpinnerAutostopping(
    spinner as unknown as Parameters<typeof registerSpinnerAutostopping>[0],
  );
  const exit = vi
    .spyOn(process, 'exit')
    .mockImplementation((() => undefined) as unknown as typeof process.exit);

  added[0]?.('SIGINT');

  expect(spinner.stop).toHaveBeenCalledTimes(1);
  expect(exit).toHaveBeenCalledWith(0);
  exit.mockRestore();
  process.off('SIGINT', added[0]!);
});
