import { COLLECTION_NAMES, COLLECTIONS, SCHEMA_VERSION } from './schema.js';
import { createSeedData } from './seed.js';

export const DB_STORAGE_KEY = 'monieway_db_v1';

let memoryFallback = null;
let dbCache = null;

function clone(value) {
  if (value === undefined) return undefined;
  return structuredClone(value);
}

function getStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access restriction
  }
  return null;
}

function persist(data) {
  const storage = getStorage();
  const serialized = JSON.stringify(data);
  if (storage) {
    storage.setItem(DB_STORAGE_KEY, serialized);
  } else {
    memoryFallback = serialized;
  }
}

function readRaw() {
  const storage = getStorage();
  const raw = storage ? storage.getItem(DB_STORAGE_KEY) : memoryFallback;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.meta?.schemaVersion !== SCHEMA_VERSION) return null;
    for (const col of COLLECTION_NAMES) {
      if (!Array.isArray(parsed[col])) return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function ensureDb() {
  if (dbCache) return dbCache;
  const existing = readRaw();
  if (existing) {
    dbCache = existing;
    return dbCache;
  }
  dbCache = createSeedData();
  persist(dbCache);
  return dbCache;
}

function getPrimaryKey(collection) {
  const def = COLLECTIONS[collection];
  if (!def) {
    throw new Error(`[db] Unknown collection "${collection}"`);
  }
  return def.primaryKey || 'id';
}

function matchesFilterValue(recordVal, filterVal) {
  if (filterVal === undefined || filterVal === null || filterVal === '') return true;
  if (typeof filterVal === 'function') return Boolean(filterVal(recordVal));
  if (Array.isArray(filterVal)) return filterVal.includes(recordVal);
  if (typeof filterVal === 'object') {
    if (filterVal.min !== undefined && recordVal < filterVal.min) return false;
    if (filterVal.max !== undefined && recordVal > filterVal.max) return false;
    return true;
  }
  return String(recordVal ?? '') === String(filterVal);
}

/**
 * Initialise or load the mock database.
 */
export function initDb() {
  return ensureDb();
}

/**
 * Return metadata about the current DB instance.
 */
export function getMeta() {
  const db = ensureDb();
  return clone(db.meta);
}

/**
 * Get a single record by primary key, or null if not found.
 */
export function get(collection, id) {
  const db = ensureDb();
  const pk = getPrimaryKey(collection);
  const found = db[collection].find((item) => item[pk] === id);
  return found ? clone(found) : null;
}

/**
 * Return all records in a collection as cloned objects.
 */
export function getAll(collection) {
  const db = ensureDb();
  getPrimaryKey(collection);
  return clone(db[collection]);
}

/**
 * Query a collection with search, filters, sorting, and pagination.
 * @param {string} collection
 * @param {{
 *   search?: string,
 *   searchFields?: string[],
 *   filters?: Record<string, any>,
 *   predicate?: (row: any) => boolean,
 *   sortBy?: string,
 *   sortDir?: 'asc'|'desc',
 *   page?: number,
 *   pageSize?: number
 * }} [query]
 * @returns {{ items: any[], total: number, page: number, pageSize: number }}
 */
export function list(collection, query = {}) {
  const db = ensureDb();
  getPrimaryKey(collection);
  const {
    search = '',
    searchFields = COLLECTIONS[collection].searchableFields || [],
    filters = {},
    predicate = null,
    sortBy = '',
    sortDir = 'asc',
    page = 1,
    pageSize = 20
  } = query;

  let rows = db[collection];

  if (search && String(search).trim() !== '') {
    const q = String(search).trim().toLowerCase();
    rows = rows.filter((row) => {
      if (searchFields.length === 0) {
        return JSON.stringify(row).toLowerCase().includes(q);
      }
      return searchFields.some((field) => {
        const val = row[field];
        return val !== undefined && val !== null && String(val).toLowerCase().includes(q);
      });
    });
  }

  if (filters && typeof filters === 'object') {
    const entries = Object.entries(filters).filter(([, v]) => v !== undefined && v !== null && v !== '');
    if (entries.length > 0) {
      rows = rows.filter((row) => entries.every(([k, v]) => matchesFilterValue(row[k], v)));
    }
  }

  if (typeof predicate === 'function') {
    rows = rows.filter(predicate);
  }

  const copied = clone(rows);

  if (sortBy) {
    copied.sort((a, b) => {
      const av = a[sortBy];
      const bv = b[sortBy];
      if (av === bv) return 0;
      if (av === undefined || av === null) return 1;
      if (bv === undefined || bv === null) return -1;
      const cmp = typeof av === 'number' && typeof bv === 'number'
        ? av - bv
        : String(av).localeCompare(String(bv));
      return sortDir === 'desc' ? -cmp : cmp;
    });
  }

  const total = copied.length;
  const safePageSize = pageSize === Infinity || pageSize === 0 ? Math.max(1, total) : Math.max(1, Number(pageSize) || 20);
  const totalPages = Math.max(1, Math.ceil(total / safePageSize));
  const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const offset = (safePage - 1) * safePageSize;

  return {
    items: pageSize === Infinity ? copied : copied.slice(offset, offset + safePageSize),
    total,
    page: safePage,
    pageSize: safePageSize
  };
}

let suppressPersist = false;

/**
 * Insert a new record into a collection.
 */
export function insert(collection, record) {
  const db = ensureDb();
  const pk = getPrimaryKey(collection);
  if (!record || record[pk] === undefined || record[pk] === null || record[pk] === '') {
    throw new Error(`[db] Missing primary key "${pk}" for insert into "${collection}"`);
  }
  const exists = db[collection].some((item) => item[pk] === record[pk]);
  if (exists) {
    throw new Error(`[db] Duplicate primary key "${record[pk]}" in "${collection}"`);
  }
  const stored = clone(record);
  db[collection].push(stored);
  if (!suppressPersist) persist(db);
  return clone(stored);
}

/**
 * Patch an existing record by primary key.
 */
export function update(collection, id, patch) {
  const db = ensureDb();
  const pk = getPrimaryKey(collection);
  const idx = db[collection].findIndex((item) => item[pk] === id);
  if (idx === -1) {
    throw new Error(`[db] Record "${id}" not found in "${collection}"`);
  }
  const updated = {
    ...db[collection][idx],
    ...clone(patch),
    [pk]: id
  };
  db[collection][idx] = updated;
  if (!suppressPersist) persist(db);
  return clone(updated);
}

/**
 * Remove a record by primary key. Returns true if removed, false if missing.
 */
export function remove(collection, id) {
  const db = ensureDb();
  const pk = getPrimaryKey(collection);
  const idx = db[collection].findIndex((item) => item[pk] === id);
  if (idx === -1) return false;
  db[collection].splice(idx, 1);
  if (!suppressPersist) persist(db);
  return true;
}

/**
 * Execute multiple DB operations atomically with rollback on error and a single persist.
 */
export function batch(fn) {
  const db = ensureDb();
  const snapshot = clone(db);
  const wasSuppressed = suppressPersist;
  suppressPersist = true;
  try {
    const result = fn();
    suppressPersist = wasSuppressed;
    if (!suppressPersist) persist(dbCache);
    return result;
  } catch (err) {
    dbCache = snapshot;
    suppressPersist = wasSuppressed;
    throw err;
  }
}

/**
 * Restore the mock database to its deterministic initial seed state.
 */
export function resetDemoData(anchorDate) {
  dbCache = createSeedData(anchorDate);
  persist(dbCache);
  return clone(dbCache.meta);
}
