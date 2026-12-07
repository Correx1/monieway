import { renderIcon } from './icon.js';

const VARIANT_CLASSES = {
  primary: 'btn-primary',
  secondary: 'btn-secondary',
  ghost: 'btn-ghost',
  danger: 'btn-danger'
};

function inferButtonIcon(label = '', variant = 'primary') {
  const s = String(label || '').trim().toLowerCase();
  if (!s) return '';
  if (s.includes('previous') || s === 'back') return 'chevron-left';
  if (s === 'next' || s.includes('continue')) return 'chevron-right';
  if (s.includes('export') || s.includes('download')) return 'download';
  if (s.includes('print') || s.includes('qr')) return 'printer';
  if (s.includes('upload')) return 'upload';
  if (s.includes('scan')) return 'qr-code';
  if (s.includes('log out') || s.includes('logout') || s.includes('sign out')) return 'log-out';
  if (s.includes('delete') || s.includes('remove') || s.includes('deactivate')) return 'trash-2';
  if (s.includes('cancel') || s.includes('close') || s.includes('decline') || s.includes('reject') || s.includes('clear') || s.includes('exit')) return 'x';
  if (s.includes('edit')) return 'pencil';
  if (s.includes('duplicate') || s.includes('copy')) return 'copy';
  if (s.includes('reopen') || s.includes('unlock')) return 'unlock';
  if (s.includes('lock') || s.includes('finalise') || s.includes('finalize')) return 'lock';
  if (s.includes('reset') || s.includes('refresh') || s.includes('retry') || s.includes('try again') || s.includes('reassign') || s.includes('switch')) return 'refresh-cw';
  if (s.includes('search') || s.includes('find')) return 'search';
  if (s.includes('view') || s.includes('inspect') || s.includes('review') || s.includes('preview') || s.includes('open')) return 'eye';
  if (s.includes('new') || s.includes('add') || s.includes('create') || s.includes('generate') || s.includes('log ') || s.includes('record') || s.includes('manual')) return 'plus';
  if (s.includes('batch') || s.includes('booklet')) return 'book-open';
  if (s.includes('target') || s.includes('filter') || s.includes('manage') || s.includes('configure')) return 'sliders-horizontal';
  if (s.includes('save') || s.includes('confirm') || s.includes('approve') || s.includes('mark') || s.includes('submit') || s.includes('apply') || s.includes('update') || s.includes('post') || s.includes('resolve') || s.includes('reactivate') || s.includes('assign')) return 'check';
  if (variant === 'danger') return 'alert-circle';
  return '';
}

/**
 * Render a button element adhering to MonieWay button variants and sizes.
 * Automatically displays a matching Lucide icon unless icon is set to false.
 * @param {{
 *   label?: string,
 *   variant?: 'primary'|'secondary'|'ghost'|'danger',
 *   size?: 'md'|'sm',
 *   type?: 'button'|'submit'|'reset',
 *   disabled?: boolean,
 *   loading?: boolean,
 *   icon?: string | false,
 *   ariaLabel?: string,
 *   className?: string,
 *   attrs?: Record<string, string>,
 *   onClick?: (e: MouseEvent) => void
 * }} opts
 * @returns {HTMLButtonElement}
 */
export function renderButton({
  label = '',
  variant = 'primary',
  size = 'md',
  type = 'button',
  disabled = false,
  loading = false,
  icon = '',
  ariaLabel = '',
  className = '',
  attrs = {},
  onClick
} = {}) {
  const btn = document.createElement('button');
  btn.type = type;

  const variantClass = VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary;
  const sizeClass = size === 'sm' ? 'btn-sm' : '';
  btn.className = ['btn', variantClass, sizeClass, className].filter(Boolean).join(' ');

  const isDisabled = Boolean(disabled || loading);
  btn.disabled = isDisabled;
  if (loading) {
    btn.setAttribute('aria-busy', 'true');
  }
  if (ariaLabel) {
    btn.setAttribute('aria-label', ariaLabel);
  }

  for (const [key, val] of Object.entries(attrs)) {
    if (val !== undefined && val !== null) {
      btn.setAttribute(key, String(val));
    }
  }

  const resolvedIcon = icon === false ? '' : (icon || inferButtonIcon(label, variant));
  if (resolvedIcon) {
    btn.appendChild(renderIcon(resolvedIcon, {
      size: size === 'sm' ? 14 : 15,
      strokeWidth: 2
    }));
  }

  if (label || loading) {
    const textSpan = document.createElement('span');
    textSpan.textContent = loading ? (label ? `${label}...` : 'Working...') : label;
    btn.appendChild(textSpan);
  }

  if (typeof onClick === 'function') {
    btn.addEventListener('click', onClick);
  }

  return btn;
}
