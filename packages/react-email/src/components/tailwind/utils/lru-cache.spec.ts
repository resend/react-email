import { createLruCache } from './lru-cache.js';

describe('createLruCache()', () => {
  it('evicts the least recently used entries once over the maximum weight', () => {
    const cache = createLruCache<string, number>(3);
    cache.set('a', 1, 1);
    cache.set('b', 2, 1);
    cache.set('c', 3, 1);
    cache.get('a');
    cache.set('d', 4, 2);

    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('c')).toBeUndefined();
    expect(cache.get('a')).toBe(1);
    expect(cache.get('d')).toBe(4);
  });

  it('replaces the weight of an entry that is set again', () => {
    const cache = createLruCache<string, number>(3);
    cache.set('a', 1, 3);
    cache.set('a', 2, 1);
    cache.set('b', 3, 2);

    expect(cache.get('a')).toBe(2);
    expect(cache.get('b')).toBe(3);
  });

  it('keeps an entry heavier than the maximum until the next one', () => {
    const cache = createLruCache<string, number>(3);
    cache.set('a', 1, 10);
    expect(cache.get('a')).toBe(1);
    cache.set('b', 2, 1);
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('b')).toBe(2);
  });
});
