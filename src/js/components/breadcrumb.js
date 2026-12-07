import { renderIcon } from './icon.js';

/**
 * Render breadcrumb navigation.
 * @param {{ items: Array<{ label: string, href?: string, onClick?: () => void }> }} opts
 */
export function renderBreadcrumb({ items = [] } = {}) {
  const nav = document.createElement('nav');
  nav.setAttribute('aria-label', 'Breadcrumb');

  const ol = document.createElement('ol');
  ol.className = 'flex items-center flex-wrap gap-1.5 text-[13px] text-text-muted';

  items.forEach((item, idx) => {
    const isLast = idx === items.length - 1;
    const li = document.createElement('li');
    li.className = 'inline-flex items-center gap-1.5';

    if (isLast) {
      const span = document.createElement('span');
      span.className = 'text-text font-medium';
      span.setAttribute('aria-current', 'page');
      span.textContent = item.label;
      li.appendChild(span);
    } else if (item.href) {
      const link = document.createElement('a');
      link.href = item.href;
      link.className = 'hover:text-text transition-colors';
      link.textContent = item.label;
      if (typeof item.onClick === 'function') {
        link.addEventListener('click', (e) => {
          e.preventDefault();
          item.onClick();
        });
      }
      li.appendChild(link);
    } else if (typeof item.onClick === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hover:text-text transition-colors cursor-pointer';
      btn.textContent = item.label;
      btn.addEventListener('click', item.onClick);
      li.appendChild(btn);
    } else {
      const span = document.createElement('span');
      span.textContent = item.label;
      li.appendChild(span);
    }

    if (!isLast) {
      li.appendChild(renderIcon('chevron-right', { size: 13, className: 'text-text-muted' }));
    }

    ol.appendChild(li);
  });

  nav.appendChild(ol);
  return nav;
}
