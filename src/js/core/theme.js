export const THEME_KEY = 'monieway_theme';

const VALID_THEMES = new Set(['light', 'dark']);
const listeners = new Set();

function readStoredTheme() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(THEME_KEY);
      if (saved && VALID_THEMES.has(saved)) return saved;
    }
  } catch {
    // Ignore storage read failures
  }
  return 'light';
}

function writeStoredTheme(theme) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(THEME_KEY, theme);
    }
  } catch {
    // Ignore storage write failures
  }
}

export function getTheme() {
  if (typeof document !== 'undefined' && document.documentElement) {
    const attr = document.documentElement.getAttribute('data-theme');
    if (attr && VALID_THEMES.has(attr)) return attr;
  }
  return readStoredTheme();
}

export function applyTheme(theme = readStoredTheme()) {
  const resolved = VALID_THEMES.has(theme) ? theme : 'light';
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.setAttribute('data-theme', resolved);
    document.documentElement.style.colorScheme = resolved;
  }
  return resolved;
}

export function setTheme(theme) {
  const resolved = applyTheme(theme);
  writeStoredTheme(resolved);
  for (const fn of listeners) {
    try {
      fn(resolved);
    } catch {
      // Ignore subscriber error
    }
  }
  if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent('monieway:theme', { detail: { theme: resolved } }));
  }
  return resolved;
}

export function toggleTheme() {
  return setTheme(getTheme() === 'dark' ? 'light' : 'dark');
}

export function onThemeChange(listener) {
  if (typeof listener !== 'function') return () => {};
  listeners.add(listener);
  return () => listeners.delete(listener);
}
