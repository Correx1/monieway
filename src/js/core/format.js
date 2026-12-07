import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime.js';

dayjs.extend(relativeTime);

/**
 * Escape HTML special characters for safe string interpolation.
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Format an amount in Nigerian Naira with thousands separators.
 * @param {number|string|null|undefined} amount
 * @param {{ currency?: string, decimals?: number }} [opts]
 */
export function formatMoney(amount, { currency = '₦', decimals = 0 } = {}) {
  if (amount === null || amount === undefined || amount === '') return '—';
  const num = Number(amount);
  if (!Number.isFinite(num)) return '—';
  const negative = num < 0;
  const abs = Math.abs(num);
  const formatted = new Intl.NumberFormat('en-NG', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }).format(abs);
  return `${negative ? '-' : ''}${currency}${formatted}`;
}

/**
 * Parse a formatted currency string into a finite number, or null if invalid.
 */
export function parseMoney(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (value === null || value === undefined) return null;
  const cleaned = String(value).replace(/[^0-9.-]/g, '').trim();
  if (!cleaned || cleaned === '-' || cleaned === '.') return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

/**
 * Format a date string or Date object.
 */
export function formatDate(value, pattern = 'DD MMM YYYY') {
  if (!value) return '—';
  const d = dayjs(value);
  return d.isValid() ? d.format(pattern) : '—';
}

/**
 * Format a date and time string or Date object.
 */
export function formatDateTime(value, pattern = 'DD MMM YYYY, HH:mm') {
  if (!value) return '—';
  const d = dayjs(value);
  return d.isValid() ? d.format(pattern) : '—';
}

/**
 * Format a timestamp as relative time (e.g. "2 hours ago").
 */
export function formatRelativeTime(value) {
  if (!value) return '—';
  const d = dayjs(value);
  return d.isValid() ? d.fromNow() : '—';
}

/**
 * Format a pre-printed booklet ID consistently.
 */
export function formatBookletId(id) {
  if (!id) return '—';
  return String(id).trim().toUpperCase();
}

/**
 * Format Nigerian phone numbers cleanly for display.
 */
export function formatPhone(phone) {
  if (!phone) return '—';
  const raw = String(phone).trim();
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('0')) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  }
  if (digits.length === 13 && digits.startsWith('234')) {
    return `+234 ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`;
  }
  return raw;
}
