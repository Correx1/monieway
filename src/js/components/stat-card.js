import { renderIcon } from './icon.js';

function inferStatIcon(label = '') {
  const s = String(label || '').toLowerCase();
  if (!s) return '';
  if (s.includes('shortfall') || s.includes('variance') || s.includes('issue') || s.includes('alert') || s.includes('forfeited')) return 'alert-triangle';
  if (s.includes('matched') || s.includes('settled') || s.includes('resolved') || s.includes('eligible')) return 'check-circle-2';
  if (s.includes('pending') || s.includes('awaiting') || s.includes('unread') || s.includes('review')) return 'bell';
  if (s.includes('customer') || s.includes('visit') || s.includes('saver')) return 'users';
  if (s.includes('agent')) return 'user';
  if (s.includes('booklet') || s.includes('stock') || s.includes('batch') || s.includes('unused') || s.includes('head office') || s.includes('assigned')) return 'book-open';
  if (s.includes('matur') || s.includes('day') || s.includes('date') || s.includes('month')) return 'calendar';
  if (s.includes('grant') || s.includes('target') || s.includes('attainment')) return 'award';
  if (s.includes('package') || s.includes('module')) return 'layout-grid';
  if (s.includes('liability') || s.includes('average') || s.includes('avg') || s.includes('trend') || s.includes('interest')) return 'bar-chart-2';
  if (
    s.includes('collected') ||
    s.includes('deposit') ||
    s.includes('total') ||
    s.includes('balance') ||
    s.includes('savings') ||
    s.includes('principal') ||
    s.includes('amount') ||
    s.includes('pool') ||
    s.includes('commission') ||
    s.includes('earning') ||
    s.includes('payout') ||
    s.includes('withdrawal')
  ) return 'wallet';
  return 'bar-chart-2';
}

/**
 * Render a summary statistic card with a bold icon, subtext and optional 4px progress bar.
 * @param {{
 *   label: string,
 *   value: string | number,
 *   subtext?: string,
 *   progress?: number | null,
 *   icon?: string | false
 * }} opts
 */
export function renderStatCard({
  label = '',
  value = '0',
  subtext = '',
  progress = null,
  icon = ''
} = {}) {
  const card = document.createElement('div');
  card.className = 'card space-y-2';

  const resolvedIcon = icon === false ? '' : (icon || inferStatIcon(label));

  if (resolvedIcon) {
    const topRow = document.createElement('div');
    topRow.className = 'flex items-start justify-between gap-3';

    const labelEl = document.createElement('div');
    labelEl.className = 'text-[13px] font-medium text-text-muted leading-snug';
    labelEl.textContent = label;

    const iconEl = renderIcon(resolvedIcon, {
      size: 20,
      strokeWidth: 2.35,
      className: 'text-text shrink-0'
    });

    topRow.append(labelEl, iconEl);
    card.appendChild(topRow);
  } else {
    const labelEl = document.createElement('div');
    labelEl.className = 'text-[13px] font-medium text-text-muted';
    labelEl.textContent = label;
    card.appendChild(labelEl);
  }

  const valEl = document.createElement('div');
  valEl.className = 'text-[24px] font-semibold leading-tight text-text tabular-nums';
  valEl.textContent = String(value);
  card.appendChild(valEl);

  if (typeof progress === 'number' && Number.isFinite(progress)) {
    const clamped = Math.max(0, Math.min(100, progress));
    const track = document.createElement('div');
    track.className = 'progress-track';
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-valuenow', String(Math.round(clamped)));
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', '100');

    const fill = document.createElement('div');
    fill.className = 'progress-fill';
    fill.style.width = `${clamped}%`;
    track.appendChild(fill);
    card.appendChild(track);
  }

  if (subtext) {
    const subEl = document.createElement('div');
    subEl.className = 'text-[12px] text-text-muted';
    subEl.textContent = subtext;
    card.appendChild(subEl);
  }

  return card;
}
