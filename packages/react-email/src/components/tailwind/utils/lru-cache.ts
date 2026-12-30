export interface LruCache<Key, Value> {
  get(key: Key): Value | undefined;
  set(key: Key, value: Value, weight: number): void;
}

export function createLruCache<Key, Value>(
  maxWeight: number,
): LruCache<Key, Value> {
  const entries = new Map<Key, { value: Value; weight: number }>();
  let totalWeight = 0;

  const remove = (key: Key) => {
    const entry = entries.get(key);
    if (!entry) return;
    entries.delete(key);
    totalWeight -= entry.weight;
  };

  return {
    get(key) {
      const entry = entries.get(key);
      if (!entry) return undefined;
      entries.delete(key);
      entries.set(key, entry);
      return entry.value;
    },
    set(key, value, weight) {
      remove(key);
      entries.set(key, { value, weight });
      totalWeight += weight;
      for (const oldestKey of entries.keys()) {
        if (totalWeight <= maxWeight || entries.size === 1) break;
        remove(oldestKey);
      }
    },
  };
}
