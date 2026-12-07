import { renderIcon } from './icon.js';

let stackEl = null;

const TOAST_VARIANTS = {
  success: { icon: 'check-circle-2', iconClass: 'text-[#10B981]', cls: 'toast-success' },
  default: { icon: 'check-circle-2', iconClass: 'text-[#10B981]', cls: 'toast-success' },
  error: { icon: 'x-circle', iconClass: 'text-[#EF4444]', cls: 'toast-error' },
  warning: { icon: 'alert-triangle', iconClass: 'text-[#F59E0B]', cls: 'toast-warning' },
  info: { icon: 'info', iconClass: 'text-[#3B82F6]', cls: 'toast-info' }
};

function ensureStack() {
  if (stackEl && document.body.contains(stackEl)) return stackEl;
  stackEl = document.createElement('div');
  stackEl.className = 'toast-stack';
  stackEl.setAttribute('aria-live', 'polite');
  stackEl.setAttribute('aria-atomic', 'false');
  document.body.appendChild(stackEl);
  return stackEl;
}

/**
 * Display a semantic toast notification with leading status icon.
 * @param {{
 *   message: string,
 *   variant?: 'default'|'success'|'error'|'warning'|'info',
 *   duration?: number,
 *   actionLabel?: string,
 *   onAction?: () => void
 * }} opts
 * @returns {{ dismiss: () => void }}
 */
export function showToast({
  message,
  variant = 'success',
  duration = 4000,
  actionLabel = '',
  onAction
} = {}) {
  const stack = ensureStack();
  const meta = TOAST_VARIANTS[variant] || TOAST_VARIANTS.success;

  const el = document.createElement('div');
  el.className = `toast ${meta.cls} flex items-center justify-between gap-3`.trim();
  el.setAttribute('role', variant === 'error' ? 'alert' : 'status');

  const leftWrap = document.createElement('div');
  leftWrap.className = 'flex items-center gap-2.5 min-w-0 flex-1';

  const iconWrap = document.createElement('span');
  iconWrap.className = 'shrink-0';
  iconWrap.appendChild(renderIcon(meta.icon, { size: 17, strokeWidth: 2, className: meta.iconClass }));

  const msg = document.createElement('span');
  msg.className = 'leading-snug font-medium text-text';
  msg.textContent = message || '';

  leftWrap.append(iconWrap, msg);
  el.appendChild(leftWrap);

  const controls = document.createElement('div');
  controls.className = 'flex items-center gap-2 shrink-0';

  let timerId = null;
  let dismissed = false;
  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    if (timerId) clearTimeout(timerId);
    el.style.opacity = '0';
    el.style.transform = 'translateY(-6px)';
    el.style.transition = 'opacity 150ms ease, transform 150ms ease';
    setTimeout(() => el.remove(), 150);
  };

  if (actionLabel && typeof onAction === 'function') {
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'text-[12px] font-semibold underline cursor-pointer text-text hover:opacity-80';
    actionBtn.textContent = actionLabel;
    actionBtn.addEventListener('click', () => {
      onAction();
      dismiss();
    });
    controls.appendChild(actionBtn);
  }

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'text-text-muted hover:text-text cursor-pointer p-0.5 rounded';
  closeBtn.setAttribute('aria-label', 'Dismiss notification');
  closeBtn.appendChild(renderIcon('x', { size: 14 }));
  closeBtn.addEventListener('click', dismiss);
  controls.appendChild(closeBtn);

  el.appendChild(controls);
  stack.appendChild(el);

  if (duration > 0) {
    timerId = setTimeout(dismiss, duration);
  }

  return { dismiss };
}
