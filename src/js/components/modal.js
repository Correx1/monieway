import { renderIcon } from './icon.js';

const SIZE_WIDTHS = {
  sm: 'max-w-[400px]',
  md: 'max-w-[540px]',
  lg: 'max-w-[720px]'
};

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(',');

/**
 * Append string or DOM node(s) cleanly into a container.
 */
function appendContent(container, content) {
  if (!content) return;
  if (typeof content === 'string') {
    container.innerHTML = content;
  } else if (Array.isArray(content)) {
    for (const item of content) {
      if (item instanceof Node) container.appendChild(item);
    }
  } else if (content instanceof Node) {
    container.appendChild(content);
  }
}

/**
 * Open an accessible modal dialog with Escape close and focus trap.
 * @param {{
 *   title: string,
 *   content: string | Node | Node[],
 *   footer?: string | Node | Node[],
 *   size?: 'sm'|'md'|'lg',
 *   closeOnBackdrop?: boolean,
 *   onClose?: () => void
 * }} opts
 * @returns {{ close: () => void, element: HTMLElement }}
 */
export function openModal({
  title = '',
  content = '',
  footer = null,
  size = 'md',
  closeOnBackdrop = true,
  onClose
} = {}) {
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';

  const panel = document.createElement('div');
  panel.className = `modal-panel ${SIZE_WIDTHS[size] || SIZE_WIDTHS.md}`;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');

  const titleId = `modal-title-${Math.random().toString(36).slice(2, 9)}`;
  panel.setAttribute('aria-labelledby', titleId);

  const header = document.createElement('div');
  header.className = 'flex items-center justify-between gap-3 px-5 py-4 border-b border-border shrink-0';

  const heading = document.createElement('h2');
  heading.id = titleId;
  heading.className = 'section-title';
  heading.textContent = title;
  header.appendChild(heading);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn btn-ghost btn-sm p-1 w-8 h-8';
  closeBtn.setAttribute('aria-label', 'Close modal');
  closeBtn.appendChild(renderIcon('x', { size: 16 }));
  header.appendChild(closeBtn);

  const body = document.createElement('div');
  body.className = 'px-5 py-4 overflow-y-auto flex-1';
  appendContent(body, content);

  panel.appendChild(header);
  panel.appendChild(body);

  if (footer) {
    const footerEl = document.createElement('div');
    footerEl.className = 'flex items-center justify-end gap-2 px-5 py-3 border-t border-border bg-surface-muted shrink-0';
    appendContent(footerEl, footer);
    panel.appendChild(footerEl);
  }

  backdrop.appendChild(panel);
  document.body.appendChild(backdrop);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKeyDown);
    backdrop.remove();
    if (previousFocus && typeof previousFocus.focus === 'function') {
      previousFocus.focus();
    }
    if (typeof onClose === 'function') onClose();
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    if (e.key === 'Tab') {
      const focusables = Array.from(panel.querySelectorAll(FOCUSABLE_SELECTOR));
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  closeBtn.addEventListener('click', close);
  if (closeOnBackdrop) {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) close();
    });
  }
  document.addEventListener('keydown', onKeyDown);

  const initialFocusables = panel.querySelectorAll(FOCUSABLE_SELECTOR);
  if (initialFocusables.length > 0) {
    initialFocusables[0].focus();
  } else {
    panel.tabIndex = -1;
    panel.focus();
  }

  return { close, element: panel };
}
