interface PromiseState {
  promise: Promise<unknown>;
  error?: unknown;
  result?: unknown;
  lastUsedAt?: number;
}

const MAX_IDLE_STATES = 50;
const IDLE_AFTER_MS = 1_000;

const promiseStates = new Map<string, PromiseState>();

function dropIdleStates(now: number) {
  for (const [key, { lastUsedAt }] of promiseStates) {
    if (promiseStates.size <= MAX_IDLE_STATES) break;
    if (lastUsedAt !== undefined && now - lastUsedAt > IDLE_AFTER_MS) {
      promiseStates.delete(key);
    }
  }
}

function markAsSettled(state: PromiseState) {
  state.lastUsedAt = Date.now();
  dropIdleStates(state.lastUsedAt);
}

function markAsRead(key: string, state: PromiseState) {
  state.lastUsedAt = Date.now();
  promiseStates.delete(key);
  promiseStates.set(key, state);
  dropIdleStates(state.lastUsedAt);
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
      .catch((error) => (state.error = error as unknown))
      .finally(() => markAsSettled(state)),
  };
  promiseStates.set(key, state);

  throw state.promise;
}
