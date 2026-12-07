export const SESSION_KEY = 'monieway_session';
export const PREVIEW_ROLE_KEY = 'monieway_preview_role';

const SURFACE_LOGIN_ROUTES = {
  admin: '/admin/login.html',
  agent: '/agent/login.html',
  customer: '/customer/login.html'
};

const SURFACE_HOME_ROUTES = {
  admin: '/admin/dashboard.html',
  agent: '/agent/index.html',
  customer: '/customer/index.html'
};

let memorySession = null;
let memoryPreview = null;

function readStorage(key) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    }
  } catch {
    return null;
  }
  return key === SESSION_KEY ? memorySession : memoryPreview;
}

function writeStorage(key, value) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (value === null || value === undefined) {
        window.localStorage.removeItem(key);
      } else {
        window.localStorage.setItem(key, JSON.stringify(value));
      }
      return;
    }
  } catch {
    // Ignore storage errors outside browser
  }
  if (key === SESSION_KEY) memorySession = value;
  else memoryPreview = value;
}

/**
 * Read the current session synchronously from localStorage (or memory fallback).
 */
export function getSession() {
  const session = readStorage(SESSION_KEY);
  if (!session || typeof session !== 'object' || !session.userId) return null;
  return session;
}

/**
 * Persist an authenticated session object.
 */
export function setSession(session) {
  writeStorage(SESSION_KEY, session);
  return session;
}

/**
 * Clear the active session and any active role preview.
 */
export function clearSession() {
  writeStorage(SESSION_KEY, null);
  writeStorage(PREVIEW_ROLE_KEY, null);
}

/**
 * Check whether a session has passed its expiration timestamp.
 */
export function isSessionExpired(session = getSession()) {
  if (!session || !session.expiresAt) return false;
  const expiresMs = Date.parse(session.expiresAt);
  if (!Number.isFinite(expiresMs)) return false;
  return Date.now() >= expiresMs;
}

/**
 * True when an active, non-expired session exists.
 */
export function isAuthenticated() {
  const session = getSession();
  return Boolean(session && !isSessionExpired(session));
}

/**
 * Return the data-scoping descriptor from the session.
 */
export function getSessionScope(session = getSession()) {
  return session?.scope || { type: 'none', regionIds: [] };
}

/**
 * Read active "Preview as role" override (used in Settings).
 */
export function getPreviewRole() {
  return readStorage(PREVIEW_ROLE_KEY);
}

/**
 * Set or clear a "Preview as role" override.
 */
export function setPreviewRole(role) {
  if (!role) {
    writeStorage(PREVIEW_ROLE_KEY, null);
    return null;
  }
  const payload = {
    id: role.id,
    name: role.name,
    permissions: Array.isArray(role.permissions) ? role.permissions : []
  };
  writeStorage(PREVIEW_ROLE_KEY, payload);
  return payload;
}

export function clearPreviewRole() {
  writeStorage(PREVIEW_ROLE_KEY, null);
}

/**
 * Return effective permission strings for the active session (respecting Preview as role).
 */
export function getEffectivePermissions(session = getSession()) {
  if (!session) return [];
  const preview = getPreviewRole();
  if (preview && Array.isArray(preview.permissions)) {
    return preview.permissions;
  }
  return Array.isArray(session.permissions) ? session.permissions : [];
}

export function getLoginRouteForSurface(surface = 'admin') {
  return SURFACE_LOGIN_ROUTES[surface] || SURFACE_LOGIN_ROUTES.admin;
}

export function getHomeRouteForSurface(surface = 'admin') {
  return SURFACE_HOME_ROUTES[surface] || SURFACE_HOME_ROUTES.admin;
}

function defaultRedirect(url) {
  if (typeof window !== 'undefined' && window.location) {
    window.location.replace(url);
  }
}

/**
 * Guard a route: ensures a valid, non-expired session exists (and matches surface if provided).
 * Returns the session if authorised, or null after triggering redirect.
 */
export function requireAuth({ surface = '', redirect = defaultRedirect } = {}) {
  const session = getSession();
  const currentPath = typeof window !== 'undefined' && window.location
    ? `${window.location.pathname}${window.location.search}`
    : '';
  const nextParam = currentPath ? `?next=${encodeURIComponent(currentPath)}` : '';

  if (!session || isSessionExpired(session)) {
    const targetSurface = surface || session?.surface || 'admin';
    if (session) clearSession();
    const loginUrl = `${getLoginRouteForSurface(targetSurface)}${nextParam}`;
    redirect(loginUrl);
    return null;
  }

  if (surface && session.surface && session.surface !== surface) {
    clearSession();
    redirect(`${getLoginRouteForSurface(surface)}${nextParam}`);
    return null;
  }

  return session;
}
