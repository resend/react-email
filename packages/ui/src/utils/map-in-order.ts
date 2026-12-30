export async function* mapInOrder<T, R>(
  items: T[],
  concurrency: number,
  mapper: (item: T) => Promise<R>,
): AsyncGenerator<R> {
  const running: Promise<R>[] = [];
  const remaining = items.values();

  const startNext = () => {
    const { value, done } = remaining.next();
    if (done) return;
    const result = mapper(value);
    result.catch(() => undefined);
    running.push(result);
  };

  for (let i = 0; i < concurrency; i += 1) {
    startNext();
  }
  while (running.length > 0) {
    yield await running.shift()!;
    startNext();
  }
}
