interface PromiseState {
  promise: Promise<unknown>;
  error?: unknown;
  result?: unknown;
  lastReadAt?: number;
}

const MAX_IDLE_STATES = 50;
const IDLE_AFTER_MS = 1_000;

const promiseStates = new Map<string, PromiseState>();

function markAsRead(key: string, state: PromiseState) {
  const now = Date.now();
  state.lastReadAt = now;
  promiseStates.delete(key);
  promiseStates.set(key, state);
  for (const [otherKey, { lastReadAt }] of promiseStates) {
    if (promiseStates.size <= MAX_IDLE_STATES) break;
    if (lastReadAt !== undefined && now - lastReadAt > IDLE_AFTER_MS) {
      promiseStates.delete(otherKey);
    }
  }
}

export function useSuspensedPromise<Result>(
  promiseFn: () => Promise<Result>,
  key: string,
) {
  const previousState = promiseStates.get(key);
  if (previousState) {
    if ('error' in previousState) {
      markAsRead(key, previousState);
      throw previousState.error;
    }

    if ('result' in previousState) {
      markAsRead(key, previousState);
      return previousState.result as Result;
    }

    throw previousState.promise;
  }

  const state: PromiseState = {
    promise: promiseFn()
      .then((result) => (state.result = result))
      .catch((error) => (state.error = error as unknown)),
  };
  promiseStates.set(key, state);

  throw state.promise;
}
