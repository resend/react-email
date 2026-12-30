import { isWalkingReactTree } from './react/walk-react-tree.js';

const functionIds = new WeakMap<object, string>();
let identifiedFunctions = 0;

function identify(value: object) {
  let id = functionIds.get(value);
  if (id === undefined) {
    id = `react-email.function#${identifiedFunctions++}`;
    functionIds.set(value, id);
  }
  return id;
}

const isBrowser = () => typeof document !== 'undefined';

const retriesRecreateConfigs = () => isWalkingReactTree() || isBrowser();

export function getConfigKey(configData: object) {
  const serializeFunction = retriesRecreateConfigs() ? String : identify;

  return JSON.stringify(configData, (_key, value) =>
    typeof value === 'function' ? serializeFunction(value) : value,
  );
}
