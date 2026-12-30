// @vitest-environment node
import { getConfigKey } from './get-config-key.js';

describe('getConfigKey()', () => {
  it('gives the same key to the same functions', () => {
    const colors = () => ({});

    expect(getConfigKey({ colors })).toBe(getConfigKey({ colors }));
  });

  it('gives different keys to functions with the same source', () => {
    const create = () => () => ({});

    expect(getConfigKey({ colors: create() })).not.toBe(
      getConfigKey({ colors: create() }),
    );
  });

  it('does not mistake a string for a function', () => {
    const key = getConfigKey({ colors: () => ({}) });

    expect(getConfigKey(JSON.parse(key))).not.toBe(key);
  });
});
