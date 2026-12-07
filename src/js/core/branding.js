import { escapeHtml } from './format.js';
import { setLabels } from './config.js';
import { on } from './store.js';
import { settingsService } from '../services/settings.service.js';

const DEFAULT_BRANDING = {
  companyName: 'MonieWay',
  logoUrl: '/logo.png',
  accentColor: '#14532D',
  accentHover: '#0F3F22',
  accentContrast: '#FFFFFF',
  receiptFooter: ''
};

let cachedBranding = { ...DEFAULT_BRANDING };
let listenerAttached = false;

export function darkenHex(hex, factor = 0.2) {
  const clean = String(hex || '').replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return '#0F3F22';
  const r = Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * (1 - factor)));
  const g = Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * (1 - factor)));
  const b = Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * (1 - factor)));
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

export function applyBrandingTokens(branding = DEFAULT_BRANDING) {
  const merged = { ...DEFAULT_BRANDING, ...branding };
  cachedBranding = merged;

  if (typeof document !== 'undefined' && document.documentElement) {
    const rootStyle = document.documentElement.style;
    const accent = merged.accentColor || DEFAULT_BRANDING.accentColor;
    const hover = merged.accentHover && merged.accentColor === DEFAULT_BRANDING.accentColor
      ? merged.accentHover
      : (merged.accentHover || darkenHex(accent));
    rootStyle.setProperty('--accent', accent);
    rootStyle.setProperty('--accent-hover', hover);
    rootStyle.setProperty('--accent-contrast', merged.accentContrast || '#FFFFFF');
  }

  return merged;
}

/**
 * Load branding & configurable labels via settingsService and apply CSS variables + t() cache immediately.
 */
export async function applyBranding() {
  if (!listenerAttached) {
    listenerAttached = true;
    on('settings:updated', (payload) => {
      if (payload?.key === 'branding' && payload.value) {
        applyBrandingTokens(payload.value);
      }
      if (payload?.key === 'labels' && payload.value) {
        setLabels(payload.value);
      }
    });
  }

  try {
    const all = await settingsService.getAll();
    if (all?.labels) {
      setLabels(all.labels);
    }
    return applyBrandingTokens(all?.branding || DEFAULT_BRANDING);
  } catch {
    return applyBrandingTokens(DEFAULT_BRANDING);
  }
}

export function getCachedBranding() {
  return cachedBranding;
}

/**
 * Render an austere company logo / monogram + name block from branding settings.
 */
export function renderBrandMark(branding = cachedBranding, { compact = false, inverted = false, onDark = false, size = 'md' } = {}) {
  const name = branding?.companyName || 'MonieWay';
  const initials = name.trim().slice(0, 2).toUpperCase() || 'MW';
  const resolvedLogo = branding?.logoUrl || (name === 'MonieWay' ? '/logo.png' : '');

  const wrap = document.createElement('div');
  wrap.className = 'flex items-center gap-2.5 min-w-0';

  if (resolvedLogo) {
    const img = document.createElement('img');
    img.src = resolvedLogo;
    img.alt = name;
    const heightClass = compact ? 'h-11' : size === 'lg' ? 'h-24' : 'h-15';
    img.className = `${heightClass} w-auto object-contain shrink-0 ${onDark ? 'brightness-0 invert' : ''}`.trim();
    wrap.appendChild(img);
    return wrap;
  }

  const mark = document.createElement('span');
  mark.className = `w-11 h-11 rounded-[var(--radius)] text-[15px] font-semibold inline-flex items-center justify-center shrink-0 ${
    onDark
      ? 'bg-white text-[#0A0A0B]'
      : inverted
        ? 'bg-surface text-accent'
        : 'bg-accent text-accent-contrast'
  }`;
  mark.textContent = initials;
  wrap.appendChild(mark);

  if (!compact) {
    const label = document.createElement('span');
    label.className = `text-[18px] font-semibold truncate ${
      onDark
        ? 'text-white'
        : inverted
          ? 'text-accent-contrast'
          : 'text-text'
    }`;
    label.innerHTML = escapeHtml(name);
    wrap.appendChild(label);
  }

  return wrap;
}
