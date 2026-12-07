import { renderIcon } from './icon.js';

const DRAWER_WIDTHS = {
  sm: '400px',
  md: '520px',
  lg: '640px',
  xl: '760px'
};

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(',');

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
 * Open a right-side slide drawer with Escape close and focus trap.
 * @param {{
 *   title: string,
 *   subtitle?: string,
 *   content: string | Node | Node[],
 *   footer?: string | Node | Node[],
 *   width?: string,
 *   onClose?: () => void
 * }} opts
 * @returns {{ close: () => void, element: HTMLElement }}
 */
export function openDrawer({
  title = '',
  subtitle = '',
  content = '',
  footer = null,
  width = '480px',
  onClose
} = {}) {
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const backdrop = document.createElement('div');
  backdrop.className = 'drawer-backdrop';

  const panel = document.createElement('aside');
  panel.className = 'drawer-panel';
  panel.style.maxWidth = DRAWER_WIDTHS[width] || width || DRAWER_WIDTHS.md;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');

  const titleId = `drawer-title-${Math.random().toString(36).slice(2, 9)}`;
  panel.setAttribute('aria-labelledby', titleId);

  const header = document.createElement('div');
  header.className = 'flex items-start justify-between gap-3 px-5 py-4 border-b border-border bg-surface-muted/40 shrink-0';

  const titleWrap = document.createElement('div');
  const heading = document.createElement('h2');
  heading.id = titleId;
  heading.className = 'section-title';
  heading.textContent = title;
  titleWrap.appendChild(heading);

  if (subtitle) {
    const sub = document.createElement('p');
    sub.className = 'text-[12px] text-text-muted mt-0.5';
    sub.textContent = subtitle;
    titleWrap.appendChild(sub);
  }
  header.appendChild(titleWrap);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn btn-ghost btn-sm p-1 w-8 h-8';
  closeBtn.setAttribute('aria-label', 'Close drawer');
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
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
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
