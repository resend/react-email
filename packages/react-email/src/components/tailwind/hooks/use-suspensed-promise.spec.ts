/** biome-ignore-all lint/correctness/useHookAtTopLevel: function is not a React hook */
import { useSuspensedPromise } from './use-suspended-promise.js';

describe('useSuspensedPromise', () => {
  beforeEach(() => {});

  it('suspends (throw promise) on first call', () => {
    const mockPromise = Promise.resolve('test-result');
    const promiseFn = vi.fn(() => mockPromise);
    const key = 'test-key-1';

    let thrownValue: any;
    try {
      useSuspensedPromise(promiseFn, key);
    } catch (thrown) {
      thrownValue = thrown;
    }
    expect(thrownValue).toBeInstanceOf(Promise);
    expect(promiseFn).toHaveBeenCalledOnce();
  });

  it('returns cached result on subsequent calls after promise resolves', async () => {
    const result = 'test-result';
    const promiseFn = vi.fn(() => Promise.resolve(result));
    const key = 'test-key-2';

    let thrownPromise: Promise<any>;
    try {
      useSuspensedPromise(promiseFn, key);
    } catch (promise) {
      thrownPromise = promise as Promise<any>;
    }

    await thrownPromise!;

    const cachedResult = useSuspensedPromise(promiseFn, key);
    expect(cachedResult).toBe(result);
    expect(promiseFn).toHaveBeenCalledOnce();
  });

  it('throws cached error on subsequent calls after promise rejects', async () => {
    const error = new Error('test-error');
    const promiseFn = vi.fn(() => Promise.reject(error));
    const key = 'test-key-3';

    let thrownPromise: Promise<any>;
    try {
      useSuspensedPromise(promiseFn, key);
    } catch (promise) {
      thrownPromise = promise as Promise<any>;
    }

    try {
      await thrownPromise!;
    } catch {}

    let thrownError: any;
    try {
      useSuspensedPromise(promiseFn, key);
    } catch (thrown) {
      thrownError = thrown;
    }
    expect(thrownError).toBe(error);
    expect(promiseFn).toHaveBeenCalledOnce();
  });

  it('handles different keys independently', async () => {
    const result1 = 'result1';
    const result2 = 'result2';
    const promiseFn1 = vi.fn(() => Promise.resolve(result1));
    const promiseFn2 = vi.fn(() => Promise.resolve(result2));
    const key1 = 'test-key-4';
    const key2 = 'test-key-5';

    let promise1: Promise<any>;
    let promise2: Promise<any>;

    try {
      useSuspensedPromise(promiseFn1, key1);
    } catch (p) {
      promise1 = p as Promise<any>;
    }

    try {
      useSuspensedPromise(promiseFn2, key2);
    } catch (p) {
      promise2 = p as Promise<any>;
    }

    await Promise.all([promise1!, promise2!]);

    expect(useSuspensedPromise(promiseFn1, key1)).toBe(result1);
    expect(useSuspensedPromise(promiseFn2, key2)).toBe(result2);
    expect(promiseFn1).toHaveBeenCalledOnce();
    expect(promiseFn2).toHaveBeenCalledOnce();
  });

  it('handles the same key with different promise functions', async () => {
    const result1 = 'result1';
    const promiseFn1 = vi.fn(() => Promise.resolve(result1));
    const promiseFn2 = vi.fn(() => Promise.resolve('result2'));
    const key = 'test-key-6';

    let promise1: Promise<any>;
    try {
      useSuspensedPromise(promiseFn1, key);
    } catch (p) {
      promise1 = p as Promise<any>;
    }

    await promise1!;

    const cachedResult = useSuspensedPromise(promiseFn2, key);
    expect(cachedResult).toBe(result1);
    expect(promiseFn1).toHaveBeenCalledOnce();
    expect(promiseFn2).not.toHaveBeenCalled();
  });

  it('handles promise that resolves to undefined', async () => {
    const promiseFn = vi.fn(() => Promise.resolve(undefined));
    const key = 'test-key-7';

    let thrownPromise: Promise<any>;
    try {
      useSuspensedPromise(promiseFn, key);
    } catch (promise) {
      thrownPromise = promise as Promise<any>;
    }

    await thrownPromise!;

    const result = useSuspensedPromise(promiseFn, key);
    expect(result).toBeUndefined();
  });

  it('handles promise that resolves to null', async () => {
    const promiseFn = vi.fn(() => Promise.resolve(null));
    const key = 'test-key-8';

    let thrownPromise: Promise<any>;
    try {
      useSuspensedPromise(promiseFn, key);
    } catch (promise) {
      thrownPromise = promise as Promise<any>;
    }

    await thrownPromise!;

    const result = useSuspensedPromise(promiseFn, key);
    expect(result).toBeNull();
  });

  it('handles promise that resolves to falsy values', async () => {
    const falsyValues = [false, 0, '', null, undefined];

    for (let i = 0; i < falsyValues.length; i++) {
      const value = falsyValues[i];
      const promiseFn = vi.fn(() => Promise.resolve(value));
      const key = `test-key-falsy-${i}`;

      let thrownPromise: Promise<any>;
      try {
        useSuspensedPromise(promiseFn, key);
      } catch (promise) {
        thrownPromise = promise as Promise<any>;
      }

      await thrownPromise!;

      const result = useSuspensedPromise(promiseFn, key);
      expect(result).toBe(value);
    }
  });

  it('handles promise that rejects with non-Error values', async () => {
    const rejectionValues = [
      'string error',
      42,
      null,
      undefined,
      { message: 'object error' },
    ];

    for (let i = 0; i < rejectionValues.length; i++) {
      const value = rejectionValues[i];
      const promiseFn = vi.fn(() => Promise.reject(value));
      const key = `test-key-rejection-${i}`;

      let thrownPromise: Promise<any>;
      try {
        useSuspensedPromise(promiseFn, key);
      } catch (promise) {
        thrownPromise = promise as Promise<any>;
      }

      try {
        await thrownPromise!;
      } catch {}

      let thrownError: any;
      try {
        useSuspensedPromise(promiseFn, key);
      } catch (thrown) {
        thrownError = thrown;
      }
      expect(thrownError).toBe(value);
    }
  });

  it('works with generic types', async () => {
    interface TestData {
      id: number;
      name: string;
    }

    const testData: TestData = { id: 1, name: 'test' };
    const promiseFn = vi.fn(() => Promise.resolve(testData));
    const key = 'test-key-9';

    let thrownPromise: Promise<any>;
    try {
      useSuspensedPromise<TestData>(promiseFn, key);
    } catch (promise) {
      thrownPromise = promise as Promise<any>;
    }

    await thrownPromise!;

    const result = useSuspensedPromise<TestData>(promiseFn, key);
    expect(result).toEqual(testData);
    expect(result.id).toBe(1);
    expect(result.name).toBe('test');
  });

  it('maintains state across multiple calls with the same key', () => {
    const promiseFn = vi.fn(() => Promise.resolve('test'));
    const key = 'test-key-10';

    let thrown1: any;
    let thrown2: any;
    let thrown3: any;
    try {
      useSuspensedPromise(promiseFn, key);
    } catch (e) {
      thrown1 = e;
    }
    try {
      useSuspensedPromise(promiseFn, key);
    } catch (e) {
      thrown2 = e;
    }
    try {
      useSuspensedPromise(promiseFn, key);
    } catch (e) {
      thrown3 = e;
    }

    expect(thrown1).toBeInstanceOf(Promise);
    expect(thrown2).toBeInstanceOf(Promise);
    expect(thrown3).toBeInstanceOf(Promise);
    expect(promiseFn).toHaveBeenCalledOnce();
  });

  describe('with many different keys', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const suspend = (promiseFn: () => Promise<unknown>, key: string) => {
      try {
        useSuspensedPromise(promiseFn, key);
      } catch (thrown) {
        return thrown as Promise<unknown>;
      }
      throw new Error(`Expected "${key}" to suspend`);
    };

    const loadMany = async (prefix: string, afterLoad?: () => void) => {
      for (let i = 0; i < 1_000; i++) {
        const promiseFn = () => Promise.resolve(i);
        await suspend(promiseFn, `${prefix}-${i}`);
        expect(useSuspensedPromise(promiseFn, `${prefix}-${i}`)).toBe(i);
        vi.advanceTimersByTime(10);
        afterLoad?.();
      }
    };

    it('does not keep every result forever', async () => {
      const promiseFn = vi.fn(() => Promise.resolve('result'));
      await suspend(promiseFn, 'dropped');
      expect(useSuspensedPromise(promiseFn, 'dropped')).toBe('result');

      await loadMany('dropped-filler');

      await suspend(promiseFn, 'dropped');
      expect(useSuspensedPromise(promiseFn, 'dropped')).toBe('result');
      expect(promiseFn).toHaveBeenCalledTimes(2);
    });

    it('does not keep every error forever', async () => {
      const error = new Error('test-error');
      const promiseFn = vi.fn(() => Promise.reject(error));
      await suspend(promiseFn, 'dropped-error');
      expect(() => useSuspensedPromise(promiseFn, 'dropped-error')).toThrow(
        error,
      );

      await loadMany('dropped-error-filler');

      await suspend(promiseFn, 'dropped-error');
      expect(promiseFn).toHaveBeenCalledTimes(2);
    });

    it('keeps a result that is still being used', async () => {
      const promiseFn = vi.fn(() => Promise.resolve('result'));
      await suspend(promiseFn, 'used');

      await loadMany('used-filler', () => {
        expect(useSuspensedPromise(promiseFn, 'used')).toBe('result');
      });

      expect(promiseFn).toHaveBeenCalledOnce();
    });

    it('keeps every result that is read again on each retry', async () => {
      const promiseFns = Array.from({ length: 200 }, (_, i) =>
        vi.fn(() => Promise.resolve(i)),
      );
      for (let loaded = 0; loaded < promiseFns.length; loaded++) {
        for (let i = 0; i < loaded; i++) {
          expect(useSuspensedPromise(promiseFns[i]!, `retry-${i}`)).toBe(i);
        }
        await suspend(promiseFns[loaded]!, `retry-${loaded}`);
        vi.advanceTimersByTime(10);
      }

      for (const promiseFn of promiseFns) {
        expect(promiseFn).toHaveBeenCalledOnce();
      }
    });

    it('keeps a promise that is still pending', async () => {
      let resolve!: (value: string) => void;
      const promiseFn = vi.fn(
        () => new Promise<string>((res) => (resolve = res)),
      );
      const promise = suspend(promiseFn, 'pending');

      await loadMany('pending-filler');

      expect(suspend(promiseFn, 'pending')).toBe(promise);
      resolve('result');
      await promise;
      expect(useSuspensedPromise(promiseFn, 'pending')).toBe('result');
      expect(promiseFn).toHaveBeenCalledOnce();
    });

    it('does not keep results that are never read forever', async () => {
      const promiseFn = vi.fn(() => Promise.resolve('result'));
      await suspend(promiseFn, 'abandoned');

      for (let i = 0; i < 1_000; i++) {
        await suspend(() => Promise.resolve(i), `abandoned-filler-${i}`);
        vi.advanceTimersByTime(100);
      }

      await suspend(promiseFn, 'abandoned');
      expect(useSuspensedPromise(promiseFn, 'abandoned')).toBe('result');
      expect(promiseFn).toHaveBeenCalledTimes(2);
    });

    it('keeps settled results until they are read for the first time', async () => {
      const promiseFns = Array.from({ length: 1_000 }, (_, i) =>
        vi.fn(() => Promise.resolve(i)),
      );
      await Promise.all(
        promiseFns.map((promiseFn, i) => suspend(promiseFn, `unread-${i}`)),
      );

      promiseFns.forEach((promiseFn, i) => {
        expect(useSuspensedPromise(promiseFn, `unread-${i}`)).toBe(i);
        expect(promiseFn).toHaveBeenCalledOnce();
      });
    });
  });
});
