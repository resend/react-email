import { isWalkingReactTree } from './react/walk-react-tree.js';

const functionIds = new WeakMap<object, string>();
let identifiedFunctions = 0;

function identify(value: object) {
  let id = functionIds.get(value);
  if (id === undefined) {
    id = String(identifiedFunctions++);
    functionIds.set(value, id);
  }
  return id;
}

const isBrowser = () => typeof document !== 'undefined';

const retriesRecreateConfigs = () => isWalkingReactTree() || isBrowser();

export function getConfigKey(configData: object) {
  const serializeFunction = retriesRecreateConfigs() ? String : identify;

  return JSON.stringify(configData, (_key, value) => {
    if (typeof value === 'function') {
      return `function:${serializeFunction(value)}`;
    }
    return typeof value === 'string' ? `string:${value}` : value;
  });
}
