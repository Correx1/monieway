/**
 * Render keyboard-accessible horizontal tabs with optional RBAC permission filtering.
 * @param {{
 *   items: Array<{ id: string, label: string, content?: string | Node | (() => Node | string), permission?: string }>,
 *   activeId?: string,
 *   can?: (perm: string) => boolean,
 *   onChange?: (id: string) => void
 * }} opts
 */
export function renderTabs({
  items = [],
  activeId = '',
  can = null,
  onChange
} = {}) {
  const visibleItems = items.filter((item) => {
    if (!item.permission || typeof can !== 'function') return true;
    return can(item.permission);
  });

  const container = document.createElement('div');
  container.className = 'space-y-4';

  if (visibleItems.length === 0) {
    return container;
  }

  let currentId = visibleItems.some((item) => item.id === activeId)
    ? activeId
    : visibleItems[0].id;

  const tablist = document.createElement('div');
  tablist.className = 'flex items-center gap-1 border-b border-border overflow-x-auto overflow-y-hidden';
  tablist.setAttribute('role', 'tablist');

  const panel = document.createElement('div');
  panel.setAttribute('role', 'tabpanel');

  const tabButtons = [];

  const renderPanel = (item) => {
    panel.innerHTML = '';
    if (!item || item.content === undefined || item.content === null) return;
    const resolved = typeof item.content === 'function' ? item.content() : item.content;
    if (typeof resolved === 'string') {
      panel.innerHTML = resolved;
    } else if (resolved instanceof Node) {
      panel.appendChild(resolved);
    }
  };

  const setActive = (nextId, { focusTab = false } = {}) => {
    currentId = nextId;
    const activeItem = visibleItems.find((item) => item.id === currentId);

    tabButtons.forEach(({ id, btn }) => {
      const selected = id === currentId;
      btn.setAttribute('aria-selected', String(selected));
      btn.tabIndex = selected ? 0 : -1;
      btn.className = [
        'px-3 py-2.5 text-[14px] font-medium whitespace-nowrap border-b-2 cursor-pointer transition-colors',
        selected
          ? 'border-accent text-accent'
          : 'border-transparent text-text-muted hover:text-text'
      ].join(' ');
      if (selected && focusTab) btn.focus();
    });

    renderPanel(activeItem);
  };

  visibleItems.forEach((item, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('role', 'tab');
    btn.textContent = item.label;

    btn.addEventListener('click', () => {
      if (currentId === item.id) return;
      setActive(item.id);
      if (typeof onChange === 'function') onChange(item.id);
    });

    btn.addEventListener('keydown', (e) => {
      let nextIdx = idx;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % visibleItems.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + visibleItems.length) % visibleItems.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = visibleItems.length - 1;
      else return;

      e.preventDefault();
      const target = visibleItems[nextIdx];
      setActive(target.id, { focusTab: true });
      if (typeof onChange === 'function') onChange(target.id);
    });

    tabButtons.push({ id: item.id, btn });
    tablist.appendChild(btn);
  });

  container.appendChild(tablist);
  container.appendChild(panel);
  setActive(currentId);

  return container;
}
