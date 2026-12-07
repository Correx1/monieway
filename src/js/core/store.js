const eventListeners = new Map();
const stateMap = new Map();
const stateSubscribers = new Map();
let pageScopeActive = false;
let pageScopeUnsubs = [];

export function beginPageScope() {
  pageScopeActive = true;
}

export function clearPageScope() {
  pageScopeActive = false;
  for (const unsub of pageScopeUnsubs) {
    try {
      unsub();
    } catch {
      // Ignore cleanup error
    }
  }
  pageScopeUnsubs = [];
}

/**
 * Subscribe to a named domain/UI event.
 * @param {string} event
 * @param {(payload: any) => void} handler
 * @returns {() => void} unsubscribe function
 */
export function on(event, handler) {
  if (!eventListeners.has(event)) {
    eventListeners.set(event, new Set());
  }
  eventListeners.get(event).add(handler);
  const unsub = () => off(event, handler);
  if (pageScopeActive) {
    pageScopeUnsubs.push(unsub);
  }
  return unsub;
}

/**
 * Subscribe to a named event for a single emission.
 */
export function once(event, handler) {
  const unsub = on(event, (payload) => {
    unsub();
    handler(payload);
  });
  return unsub;
}

/**
 * Unsubscribe a handler from a named event.
 */
export function off(event, handler) {
  const set = eventListeners.get(event);
  if (!set) return;
  set.delete(handler);
  if (set.size === 0) {
    eventListeners.delete(event);
  }
}

/**
 * Emit a named event with an optional payload.
 */
export function emit(event, payload) {
  const set = eventListeners.get(event);
  if (!set) return;
  for (const handler of Array.from(set)) {
    try {
      handler(payload);
    } catch (err) {
      console.error(`[store] listener error for "${event}":`, err);
    }
  }
}

/**
 * Read a key from the reactive state store.
 */
export function getState(key, fallback = undefined) {
  return stateMap.has(key) ? stateMap.get(key) : fallback;
}

/**
 * Write a key to the reactive state store and notify key subscribers.
 */
export function setState(key, value) {
  const prev = stateMap.get(key);
  stateMap.set(key, value);
  const subs = stateSubscribers.get(key);
  if (subs) {
    for (const handler of Array.from(subs)) {
      try {
        handler(value, prev);
      } catch (err) {
        console.error(`[store] state subscriber error for "${key}":`, err);
      }
    }
  }
  return value;
}

/**
 * Subscribe to changes on a specific state key.
 * @returns {() => void} unsubscribe function
 */
export function subscribeState(key, handler) {
  if (!stateSubscribers.has(key)) {
    stateSubscribers.set(key, new Set());
  }
  stateSubscribers.get(key).add(handler);
  return () => {
    const subs = stateSubscribers.get(key);
    if (!subs) return;
    subs.delete(handler);
    if (subs.size === 0) {
      stateSubscribers.delete(key);
    }
  };
}
