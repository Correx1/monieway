import { renderIcon } from './icon.js';

function inferActionIcon(label = '', danger = false) {
  const s = String(label || '').toLowerCase();
  if (s.includes('suspend')) return 'alert-triangle';
  if (s.includes('sign out') || s.includes('logout') || s.includes('revoke')) return 'log-out';
  if (s.includes('view') || s.includes('inspect') || s.includes('review') || s.includes('detail') || s.includes('preview')) return 'eye';
  if (s.includes('edit') || s.includes('update')) return 'pencil';
  if (s.includes('print') || s.includes('qr')) return 'printer';
  if (s.includes('reassign') || s.includes('switch') || s.includes('reset')) return s.includes('pin') || s.includes('password') ? 'lock' : 'refresh-cw';
  if (s.includes('reopen') || s.includes('unlock')) return 'unlock';
  if (s.includes('lock') || s.includes('password')) return 'lock';
  if (s.includes('approve') || s.includes('resolve') || s.includes('matured') || s.includes('reactivate') || s.includes('activate') || s.includes('lift') || s.includes('restore') || s.includes('pay') || s.includes('mark read') || s.includes('confirm')) return 'check-circle-2';
  if (s.includes('decline') || s.includes('deactivate') || s.includes('close') || s.includes('reject')) return 'x-circle';
  if (s.includes('delete') || s.includes('remove')) return 'trash-2';
  if (s.includes('add') || s.includes('assign') || s.includes('record') || s.includes('new')) return 'plus';
  if (s.includes('target') || s.includes('adjust')) return 'sliders-horizontal';
  if (s.includes('download') || s.includes('export')) return 'download';
  if (s.includes('duplicate') || s.includes('copy')) return 'copy';
  if (danger) return 'alert-circle';
  return 'arrow-right';
}

/**
 * Render an accessible dropdown menu with optional RBAC permission filtering and action icons.
 * @param {{
 *   triggerLabel?: string,
 *   triggerIcon?: string,
 *   triggerIconPosition?: 'left'|'right',
 *   triggerAriaLabel?: string,
 *   triggerVariant?: 'secondary'|'ghost',
 *   triggerSize?: 'sm'|'md',
 *   align?: 'left'|'right',
 *   items: Array<{ label?: string, icon?: string, danger?: boolean, disabled?: boolean, permission?: string, divider?: boolean, onClick?: () => void }>,
 *   can?: (perm: string) => boolean
 * }} opts
 */
export function renderDropdownMenu({
  triggerLabel = '',
  triggerIcon = 'more-vertical',
  triggerIconPosition = 'left',
  triggerAriaLabel = 'Open actions menu',
  triggerVariant = 'ghost',
  triggerSize = 'sm',
  align = 'right',
  items = [],
  can = null
} = {}) {
  const visibleItems = items.filter((item) => {
    if (item.divider) return true;
    if (!item.permission || typeof can !== 'function') return true;
    return can(item.permission);
  });

  // Remove leading/trailing/consecutive dividers
  const cleanedItems = visibleItems.filter((item, idx, arr) => {
    if (!item.divider) return true;
    if (idx === 0 || idx === arr.length - 1) return false;
    return !arr[idx - 1].divider;
  });

  const wrapper = document.createElement('div');
  wrapper.className = 'relative inline-block';

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = `btn ${triggerVariant === 'secondary' ? 'btn-secondary' : 'btn-ghost'} ${triggerSize === 'sm' ? 'btn-sm' : ''}`.trim();
  trigger.setAttribute('aria-haspopup', 'menu');
  trigger.setAttribute('aria-expanded', 'false');
  if (!triggerLabel) {
    trigger.setAttribute('aria-label', triggerAriaLabel);
    trigger.classList.add('px-2');
  }

  const labelEl = triggerLabel ? document.createElement('span') : null;
  if (labelEl) labelEl.textContent = triggerLabel;
  const iconEl = triggerIcon ? renderIcon(triggerIcon, { size: 14 }) : null;

  if (triggerIconPosition === 'right') {
    if (labelEl) trigger.appendChild(labelEl);
    if (iconEl) trigger.appendChild(iconEl);
  } else {
    if (iconEl) trigger.appendChild(iconEl);
    if (labelEl) trigger.appendChild(labelEl);
  }

  const menu = document.createElement('div');
  menu.className = 'popover hidden fixed min-w-[196px] py-1 z-50';
  menu.setAttribute('role', 'menu');

  const menuButtons = [];

  const closeMenu = ({ restoreFocus = false } = {}) => {
    if (menu.classList.contains('hidden')) return;
    menu.classList.add('hidden');
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger.focus();
  };

  for (const item of cleanedItems) {
    if (item.divider) {
      const hr = document.createElement('div');
      hr.className = 'my-1 border-t border-border';
      hr.setAttribute('role', 'separator');
      menu.appendChild(hr);
      continue;
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('role', 'menuitem');
    btn.disabled = Boolean(item.disabled);
    btn.className = [
      'w-full text-left px-3 py-2 text-[13px] cursor-pointer transition-colors flex items-center gap-2.5',
      item.danger ? 'text-danger hover:bg-surface-muted' : 'text-text hover:bg-surface-muted',
      item.disabled ? 'opacity-50 cursor-not-allowed' : ''
    ].join(' ');

    const iconName = item.icon !== undefined ? item.icon : inferActionIcon(item.label, item.danger);
    if (iconName) {
      btn.appendChild(renderIcon(iconName, {
        size: 14,
        strokeWidth: 1.8,
        className: item.danger ? 'text-danger' : 'text-text-muted'
      }));
    }

    const txt = document.createElement('span');
    txt.textContent = item.label || '';
    btn.appendChild(txt);

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeMenu();
      if (!item.disabled && typeof item.onClick === 'function') {
        item.onClick();
      }
    });

    menuButtons.push(btn);
    menu.appendChild(btn);
  }

  if (menuButtons.length === 0) {
    trigger.disabled = true;
  }

  const positionMenu = () => {
    const rect = trigger.getBoundingClientRect();
    const menuWidth = menu.offsetWidth || 196;
    const menuHeight = menu.offsetHeight || 160;
    const gap = 4;

    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < menuHeight + 12 && rect.top > menuHeight + 12;

    let top = openUp ? rect.top - menuHeight - gap : rect.bottom + gap;
    top = Math.max(8, Math.min(top, window.innerHeight - menuHeight - 8));

    let left = align === 'left' ? rect.left : rect.right - menuWidth;
    left = Math.max(8, Math.min(left, window.innerWidth - menuWidth - 8));

    menu.style.top = `${Math.round(top)}px`;
    menu.style.left = `${Math.round(left)}px`;
  };

  const openMenu = () => {
    if (menuButtons.length === 0) return;
    menu.classList.remove('hidden');
    positionMenu();
    trigger.setAttribute('aria-expanded', 'true');
    const firstEnabled = menuButtons.find((b) => !b.disabled);
    if (firstEnabled) firstEnabled.focus();
  };

  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    if (menu.classList.contains('hidden')) openMenu();
    else closeMenu();
  });

  menu.addEventListener('keydown', (e) => {
    const enabled = menuButtons.filter((b) => !b.disabled);
    if (enabled.length === 0) return;
    const currentIdx = enabled.indexOf(document.activeElement);

    if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu({ restoreFocus: true });
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = enabled[(currentIdx + 1) % enabled.length];
      next.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = enabled[(currentIdx - 1 + enabled.length) % enabled.length];
      prev.focus();
    }
  });

  document.addEventListener('click', (e) => {
    if (!wrapper.contains(e.target)) closeMenu();
  });

  window.addEventListener('scroll', () => closeMenu(), true);
  window.addEventListener('resize', () => closeMenu());

  wrapper.appendChild(trigger);
  wrapper.appendChild(menu);
  return wrapper;
}
