import { describe, expect, it } from 'vitest';
import { mapInOrder } from './map-in-order';
import { sleep } from './sleep';

const collect = async <T>(iterable: AsyncIterable<T>) => {
  const values: T[] = [];
  for await (const value of iterable) values.push(value);
  return values;
};

describe('mapInOrder()', () => {
  it('yields in the order of the items, not of completion', async () => {
    const results = await collect(
      mapInOrder([30, 1, 15, 2], 4, async (delay) => {
        await sleep(delay);
        return delay;
      }),
    );

    expect(results).toEqual([30, 1, 15, 2]);
  });

  it('runs up to the given number of items at once', async () => {
    let running = 0;
    let mostRunning = 0;

    await collect(
      mapInOrder([...Array(20).keys()], 5, async () => {
        running += 1;
        mostRunning = Math.max(mostRunning, running);
        await sleep(2);
        running -= 1;
      }),
    );

    expect(mostRunning).toBe(5);
  });

  it('yields nothing without items', async () => {
    expect(await collect(mapInOrder([], 5, async () => 1))).toEqual([]);
  });

  it('throws the error of a failed item after the ones before it', async () => {
    const results: number[] = [];

    await expect(async () => {
      for await (const value of mapInOrder([1, 2, 3], 3, async (item) => {
        if (item === 2) throw new Error('failed');
        return item;
      })) {
        results.push(value);
      }
    }).rejects.toThrow('failed');
    expect(results).toEqual([1]);
  });
});
