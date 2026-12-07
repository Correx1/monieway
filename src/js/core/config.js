/**
 * Application configuration constants, configurable label resolver, and route builders.
 * Business rules and configurable copy belong in Settings, not here.
 */

let _labels = {};

export function setLabels(map = {}) {
  _labels = map && typeof map === 'object' ? { ...map } : {};
}

export function getLabels() {
  return { ..._labels };
}

/**
 * Resolve a configurable regulatory/business label loaded from Settings.
 * Returns empty string if unset so UI pages rely purely on Settings, not hardcoded copy.
 */
export function t(key, { plural = false, lower = false } = {}) {
  const raw = _labels[key];
  let out = raw === undefined || raw === null ? '' : String(raw);
  if (plural && out && !out.toLowerCase().endsWith('s')) {
    out = `${out}s`;
  }
  if (lower) {
    out = out.toLowerCase();
  }
  return out;
}

export const APP_CONFIG = {
  appName: 'MonieWay',
  qrGatePath: '/q/',
  defaultRegion: 'Asaba, Delta State',
  defaultDevicePolicy: 'Single enrolled device (placeholder)',
  getQrUrl(bookletId) {
    const cleanId = String(bookletId || '').trim().toUpperCase();
    const origin = typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://monieway.app';
    return `${origin}${this.qrGatePath}${encodeURIComponent(cleanId)}`;
  }
};
