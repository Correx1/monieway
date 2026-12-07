import { emit } from '../core/store.js';
import { getAll, insert } from '../db/db.js';
import { settingsListToMap } from './calculations.js';

export const SESSION_KEY = 'monieway_session';

/**
 * Simulate brief network latency so services behave like async HTTP API calls.
 */
export function delay(ms = 30) {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Create a structured service error with HTTP-like status code.
 */
export function serviceError(message, code = 'BAD_REQUEST', status = 400) {
  const err = new Error(message);
  err.code = code;
  err.status = status;
  return err;
}

/**
 * Read the current actor metadata from active session (falls back to System).
 */
export function getActor() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.userId) {
          return { actorId: parsed.userId, actorName: parsed.name || parsed.userId };
        }
      }
    }
  } catch {
    // Ignore storage error
  }
  return { actorId: 'system', actorName: 'System' };
}

/**
 * Generate a unique sequential-friendly ID with prefix.
 */
export function nextEntityId(prefix) {
  const rand = Math.random().toString(36).slice(2, 6);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

/**
 * Append an immutable audit log record and emit an event.
 */
export function recordAudit({ action, entity, entityId, before = null, after = null, actor = null }) {
  const resolvedActor = actor || getActor();
  const entry = {
    id: nextEntityId('aud'),
    actorId: resolvedActor.actorId,
    actorName: resolvedActor.actorName,
    action,
    entity,
    entityId: String(entityId ?? ''),
    before,
    after,
    timestamp: new Date().toISOString()
  };
  insert('auditLog', entry);
  emit('audit:created', entry);
  return entry;
}

/**
 * Emit a store event cleanly.
 */
export function publish(event, payload) {
  emit(event, payload);
}

/**
 * Read all settings as a key -> value map for service-side business logic.
 */
export function getSettingsMap() {
  return settingsListToMap(getAll('settings'));
}
