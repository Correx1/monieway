import { escapeHtml, formatBookletId, formatPhone, formatRelativeTime } from '../core/format.js';
import { can, getVisibleAdminModules } from '../core/rbac.js';
import { renderBrandMark } from '../core/branding.js';
import { getTheme, onThemeChange, toggleTheme } from '../core/theme.js';
import { authService } from '../services/auth.service.js';
import { agentsService } from '../services/agents.service.js';
import { bookletsService } from '../services/booklets.service.js';
import { customersService } from '../services/customers.service.js';
import { notificationsService } from '../services/notifications.service.js';
import { renderButton } from './button.js';
import { renderFormField, renderInput } from './form-field.js';
import { renderIcon } from './icon.js';
import { renderKvList } from './kv-list.js';
import { openModal } from './modal.js';
import { showToast } from './toast.js';

function getInitials(name = '') {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'MW';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getNotificationVisual(category = '') {
  const key = String(category || '').toLowerCase();
  if (key === 'shortfall' || key === 'error' || key === 'issue') {
    return { icon: 'x-circle', color: 'text-[#EF4444]' };
  }
  if (key === 'matured' || key === 'approved' || key === 'success') {
    return { icon: 'check-circle-2', color: 'text-[#22C55E]' };
  }
  if (key === 'withdrawal' || key === 'adjustment' || key === 'low_stock' || key === 'warning') {
    return { icon: 'alert-triangle', color: 'text-[#EAB308]' };
  }
  return { icon: 'info', color: 'text-[#3B82F6]' };
}

/**
 * Render the permanently dark Admin Portal sticky top bar:
 * - Mobile drawer trigger & mobile logo
 * - Compact search trigger + Cmd/Ctrl+K global command palette
 * - Light/Dark dashboard theme toggle
 * - Notification bell with white unread dot + floating dark notifications card
 * - Circular user avatar + dark account menu
 */
export function renderTopbar({
  session = null,
  branding = null,
  modules = null,
  onNavigate = null,
  showNotifications = null,
  notificationsHref = '/admin/notifications.html',
  onOpenNotifications = null,
  passwordLabel = 'Change password',
  statusDot = null,
  onOpenProfile = null,
  onOpenChangePassword = null,
  onLogout = null,
  extraRightNodes = [],
  onToggleMobileMenu
} = {}) {
  let currentBranding = branding;
  let customModules = Array.isArray(modules) ? modules : null;
  let searchTimer = null;
  let searchModalEl = null;
  const surface = session?.surface || 'admin';

  const header = document.createElement('header');
  header.className = 'sticky top-0 z-30 h-[76px] mw-dark-topbar border-b border-white/10 px-4 sm:px-6 flex items-center justify-between gap-3';

  // Left: mobile drawer trigger + mobile logo (clean empty bar on desktop)
  const left = document.createElement('div');
  left.className = 'flex items-center gap-2.5 min-w-0';

  const mobileBtn = document.createElement('button');
  mobileBtn.type = 'button';
  mobileBtn.className = 'inline-flex md:hidden items-center justify-center w-9 h-9 rounded-lg text-white/85 hover:text-white hover:bg-white/10 transition-colors cursor-pointer';
  mobileBtn.setAttribute('aria-label', 'Open navigation menu');
  mobileBtn.appendChild(renderIcon('menu', { size: 18 }));
  mobileBtn.addEventListener('click', () => onToggleMobileMenu?.());
  left.appendChild(mobileBtn);

  const mobileBrandSlot = document.createElement('div');
  mobileBrandSlot.className = 'md:hidden shrink-0';
  mobileBrandSlot.appendChild(renderBrandMark(currentBranding, { compact: true, onDark: true }));
  left.appendChild(mobileBrandSlot);

  // Right cluster: Search (Cmd+K) + Theme Toggle + Notifications + Divider + User Avatar
  const right = document.createElement('div');
  right.className = 'flex items-center gap-2.5 shrink-0';

  // 1. Search trigger button
  const searchBtn = document.createElement('button');
  searchBtn.type = 'button';
  searchBtn.className = 'h-9 px-2.5 rounded-lg bg-white/[0.07] border border-white/15 hover:border-white/25 hover:bg-white/[0.12] inline-flex items-center gap-2 text-white/90 hover:text-white transition-colors cursor-pointer';
  searchBtn.setAttribute('aria-label', 'Open global search (Cmd+K)');
  searchBtn.appendChild(renderIcon('search', { size: 15, className: 'text-white/85' }));

  const searchKbdGroup = document.createElement('span');
  searchKbdGroup.className = 'hidden sm:inline-flex items-center gap-1';
  searchKbdGroup.innerHTML = '<kbd class="mw-kbd">⌘</kbd><kbd class="mw-kbd">K</kbd>';
  searchBtn.appendChild(searchKbdGroup);

  // 2. Dashboard Light / Dark theme toggle
  const themeBtn = document.createElement('button');
  themeBtn.type = 'button';
  themeBtn.className = 'w-9 h-9 rounded-lg bg-white/[0.07] border border-white/15 hover:border-white/25 hover:bg-white/[0.12] inline-flex items-center justify-center text-white/90 hover:text-white transition-colors cursor-pointer';

  const syncThemeButton = (theme = getTheme()) => {
    const isDark = theme === 'dark';
    const nextLabel = isDark ? 'Switch to light mode' : 'Switch to dark mode';
    themeBtn.setAttribute('aria-label', nextLabel);
    themeBtn.title = nextLabel;
    themeBtn.replaceChildren(renderIcon(isDark ? 'sun' : 'moon', { size: 16 }));
  };

  syncThemeButton(getTheme());
  themeBtn.addEventListener('click', () => {
    const next = toggleTheme();
    syncThemeButton(next);
  });
  onThemeChange((nextTheme) => syncThemeButton(nextTheme));

  // 3. Notifications bell + dark floating card
  const notifWrap = document.createElement('div');
  notifWrap.className = 'relative';

  const notifBtn = document.createElement('button');
  notifBtn.type = 'button';
  notifBtn.className = 'relative w-9 h-9 rounded-lg bg-white/[0.07] border border-white/15 hover:border-white/25 hover:bg-white/[0.12] inline-flex items-center justify-center text-white/90 hover:text-white transition-colors cursor-pointer';
  notifBtn.setAttribute('aria-label', 'Notifications');
  notifBtn.setAttribute('aria-expanded', 'false');
  notifBtn.appendChild(renderIcon('bell', { size: 16 }));

  const notifDot = document.createElement('span');
  notifDot.className = 'hidden absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-white ring-2 ring-[#000000]';
  notifBtn.appendChild(notifDot);

  const notifPopover = document.createElement('div');
  notifPopover.className = 'mw-dark-surface hidden absolute right-0 mt-2 w-[380px] sm:w-[400px] max-w-[calc(100vw-24px)] rounded-xl z-40 overflow-hidden';

  notifWrap.append(notifBtn, notifPopover);

  const closeNotif = () => {
    notifPopover.classList.add('hidden');
    notifBtn.setAttribute('aria-expanded', 'false');
  };

  // 4. Vertical divider
  const divider = document.createElement('span');
  divider.className = 'w-px h-5 bg-white/15 mx-0.5';
  divider.setAttribute('aria-hidden', 'true');

  // 5. User avatar button + dark dropdown menu
  const userWrap = document.createElement('div');
  userWrap.className = 'relative';

  const avatarBtn = document.createElement('button');
  avatarBtn.type = 'button';
  avatarBtn.className = 'relative w-11 h-11 rounded-full bg-white/15 border border-white/25 hover:border-white/40 text-[14px] font-semibold text-white inline-flex items-center justify-center cursor-pointer transition-colors';
  avatarBtn.setAttribute('aria-label', 'Account menu');
  avatarBtn.setAttribute('aria-haspopup', 'menu');
  avatarBtn.setAttribute('aria-expanded', 'false');
  avatarBtn.title = session?.name || 'Account';

  const avatarInitialsEl = document.createElement('span');
  avatarInitialsEl.textContent = getInitials(session?.name);

  const avatarStatusDot = document.createElement('span');
  avatarStatusDot.className = 'hidden absolute bottom-0 right-0 w-3 h-3 rounded-full ring-2 ring-[#000000]';
  avatarStatusDot.setAttribute('aria-hidden', 'true');

  function setStatusDot(nextStatus = null) {
    if (nextStatus === 'online') {
      avatarStatusDot.className = 'absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[#22C55E] ring-2 ring-[#000000]';
    } else if (nextStatus === 'offline') {
      avatarStatusDot.className = 'absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[#EF4444] ring-2 ring-[#000000]';
    } else {
      avatarStatusDot.className = 'hidden absolute bottom-0 right-0 w-3 h-3 rounded-full ring-2 ring-[#000000]';
    }
  }

  avatarBtn.append(avatarInitialsEl, avatarStatusDot);
  setStatusDot(statusDot);

  const userMenu = document.createElement('div');
  userMenu.setAttribute('role', 'menu');
  userMenu.className = 'mw-dark-surface hidden absolute right-0 mt-2 w-56 rounded-xl z-40 overflow-hidden';

  const closeUserMenu = () => {
    userMenu.classList.add('hidden');
    avatarBtn.setAttribute('aria-expanded', 'false');
  };

  // Modals & session actions
  function openProfileModal() {
    const content = renderKvList({
      items: [
        { label: 'Name', value: session?.name || '—' },
        { label: 'Email', value: session?.user?.email || '—' },
        { label: 'Role', value: session?.roleName || '—' },
        { label: 'Surface', value: session?.surface || 'admin' }
      ]
    });
    const m = openModal({
      title: 'Staff profile',
      size: 'sm',
      content,
      footer: renderButton({ label: 'Close', variant: 'secondary', size: 'sm', onClick: () => m.close() })
    });
  }

  function openChangePasswordModal() {
    const curInput = renderInput({ type: 'password', placeholder: 'Current password' });
    const nextInput = renderInput({ type: 'password', placeholder: 'At least 6 characters' });
    const form = document.createElement('form');
    form.className = 'space-y-3';
    form.appendChild(renderFormField({ label: 'Current password', required: true, control: curInput }));
    form.appendChild(renderFormField({ label: 'New password', required: true, control: nextInput }));

    const errBox = document.createElement('p');
    errBox.className = 'field-error hidden';
    form.appendChild(errBox);

    const submitHandler = async (modalRef) => {
      errBox.classList.add('hidden');
      try {
        await authService.changePassword({
          userId: session.userId,
          currentPassword: curInput.value,
          newPassword: nextInput.value
        });
        modalRef.close();
        showToast({ message: 'Password updated' });
      } catch (err) {
        errBox.textContent = err?.message || 'Unable to change password.';
        errBox.classList.remove('hidden');
      }
    };

    const modal = openModal({
      title: 'Change password',
      size: 'sm',
      content: form,
      footer: [
        renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
        renderButton({ label: 'Save password', variant: 'primary', size: 'sm', onClick: () => submitHandler(modal) })
      ]
    });
  }

  async function logout() {
    await authService.logout();
    window.location.replace('/admin/login.html');
  }

  function populateUserMenu() {
    userMenu.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'px-3.5 py-2.5 border-b border-[#26262A]';
    const nameEl = document.createElement('div');
    nameEl.className = 'text-[13px] font-medium text-white truncate';
    nameEl.textContent = session?.name || 'Account';
    const roleEl = document.createElement('div');
    roleEl.className = 'text-[11px] text-[#71717A] truncate';
    roleEl.textContent = session?.roleName || session?.surface || 'Staff';
    head.append(nameEl, roleEl);
    userMenu.appendChild(head);

    const list = document.createElement('div');
    list.className = 'p-1.5 space-y-0.5';

    const items = [
      { label: 'Profile', icon: 'user', onClick: typeof onOpenProfile === 'function' ? onOpenProfile : openProfileModal },
      { label: passwordLabel, icon: 'lock', onClick: typeof onOpenChangePassword === 'function' ? onOpenChangePassword : openChangePasswordModal },
      { label: 'Switch demo account', icon: 'refresh-cw', onClick: () => { window.location.href = '/?choose=1'; } },
      { divider: true },
      { label: 'Log out', icon: 'log-out', danger: true, onClick: typeof onLogout === 'function' ? onLogout : logout }
    ];

    for (const item of items) {
      if (item.divider) {
        const div = document.createElement('div');
        div.className = 'my-1 border-t border-[#26262A]';
        list.appendChild(div);
        continue;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('role', 'menuitem');
      btn.className = `w-full flex items-center gap-2.5 px-2.5 h-9 rounded-lg text-[13px] transition-colors cursor-pointer ${
        item.danger
          ? 'text-[#F87171] hover:bg-[#1F1518]'
          : 'text-[#D4D4D8] hover:text-white hover:bg-[#1B1B1F]'
      }`;
      btn.appendChild(renderIcon(item.icon, {
        size: 15,
        className: item.danger ? 'text-[#F87171]' : 'text-[#71717A]'
      }));
      const txt = document.createElement('span');
      txt.textContent = item.label;
      btn.appendChild(txt);
      btn.addEventListener('click', () => {
        closeUserMenu();
        item.onClick?.();
      });
      list.appendChild(btn);
    }

    userMenu.appendChild(list);
  }

  populateUserMenu();
  userWrap.append(avatarBtn, userMenu);

  avatarBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    closeNotif();
    const willOpen = userMenu.classList.contains('hidden');
    if (willOpen) {
      userMenu.classList.remove('hidden');
      avatarBtn.setAttribute('aria-expanded', 'true');
    } else {
      closeUserMenu();
    }
  });

  // Notifications rendering
  async function refreshNotifications() {
    const canViewNotifications = showNotifications !== null
      ? Boolean(showNotifications)
      : can('notifications.view', session);
    if (!canViewNotifications) {
      notifWrap.classList.add('hidden');
      return;
    }
    notifWrap.classList.remove('hidden');
    try {
      const [res, totalUnread] = await Promise.all([
        notificationsService.list({ page: 1, pageSize: 8 }),
        notificationsService.getUnreadCount()
      ]);
      const items = res.items || [];
      const unread = Number(totalUnread || 0);

      if (unread > 0) {
        notifDot.classList.remove('hidden');
        notifBtn.setAttribute('aria-label', `Notifications (${unread} unread)`);
      } else {
        notifDot.classList.add('hidden');
        notifBtn.setAttribute('aria-label', 'Notifications');
      }

      notifPopover.innerHTML = '';

      const head = document.createElement('div');
      head.className = 'px-4 py-3.5 border-b border-[#26262A] flex items-center justify-between gap-2';
      const titleEl = document.createElement('span');
      titleEl.className = 'text-[15px] font-semibold text-white';
      titleEl.textContent = 'Notifications';
      head.appendChild(titleEl);

      if (unread > 0) {
        const markBtn = document.createElement('button');
        markBtn.type = 'button';
        markBtn.className = 'text-[13px] font-medium text-[#E4E4E7] hover:text-white transition-colors cursor-pointer';
        markBtn.textContent = 'Mark all as read';
        markBtn.addEventListener('click', async () => {
          markBtn.disabled = true;
          await notificationsService.markAllRead();
          await refreshNotifications();
          showToast({ message: 'All notifications marked as read', variant: 'success' });
        });
        head.appendChild(markBtn);
      }
      notifPopover.appendChild(head);

      if (items.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'px-4 py-8 text-[13px] text-[#71717A] text-center';
        empty.textContent = 'You are all caught up.';
        notifPopover.appendChild(empty);
      } else {
        const list = document.createElement('div');
        list.className = 'p-2.5 space-y-2 max-h-[400px] overflow-y-auto mw-sidebar-scroll';

        for (const n of items) {
          const visual = getNotificationVisual(n.category);
          const itemBtn = document.createElement('button');
          itemBtn.type = 'button';
          itemBtn.className = n.read
            ? 'w-full text-left px-3.5 py-3 rounded-xl border border-transparent hover:bg-[#17171A] transition-colors flex items-start gap-3 cursor-pointer'
            : 'w-full text-left p-3.5 rounded-xl bg-[#17171A] border border-[#2A2A2F] hover:border-[#3D3D45] transition-colors flex items-start gap-3 cursor-pointer';

          const iconWrap = document.createElement('span');
          iconWrap.className = 'mt-0.5 shrink-0';
          iconWrap.appendChild(renderIcon(visual.icon, { size: 17, className: visual.color }));

          const body = document.createElement('div');
          body.className = 'min-w-0 flex-1 space-y-1';

          const timeEl = document.createElement('div');
          timeEl.className = 'text-[12px] text-[#71717A]';
          timeEl.textContent = formatRelativeTime(n.createdAt);

          const textEl = document.createElement('div');
          textEl.className = 'text-[13.5px] leading-[1.45] text-[#A1A1AA]';
          textEl.innerHTML = `<span class="font-medium text-white">${escapeHtml(n.title)}</span> ${escapeHtml(n.message)}`;

          body.append(timeEl, textEl);
          itemBtn.append(iconWrap, body);

          itemBtn.addEventListener('click', async () => {
            closeNotif();
            if (!n.read) {
              await notificationsService.markRead(n.id);
              await refreshNotifications();
            }
            if (n.link && (surface === 'admin' || n.link.startsWith(`/${surface}/`))) {
              if (
                typeof window.__MW_NAVIGATE__ === 'function' &&
                n.link.startsWith('/admin/') &&
                !n.link.startsWith('/admin/booklets/print.html')
              ) {
                window.__MW_NAVIGATE__(n.link);
              } else {
                window.location.href = n.link;
              }
            } else if (typeof onOpenNotifications === 'function') {
              onOpenNotifications(n);
            }
          });
          list.appendChild(itemBtn);
        }

        notifPopover.appendChild(list);
      }

      if (notificationsHref || typeof onOpenNotifications === 'function') {
        const footer = document.createElement('div');
        footer.className = 'px-4 py-2.5 border-t border-[#26262A] text-center';
        const footerLink = document.createElement('a');
        footerLink.href = notificationsHref || '#';
        footerLink.className = 'text-[12.5px] font-medium text-[#A1A1AA] hover:text-white transition-colors';
        footerLink.textContent = 'View all notifications';
        if (typeof onOpenNotifications === 'function') {
          footerLink.addEventListener('click', (e) => {
            e.preventDefault();
            closeNotif();
            onOpenNotifications();
          });
        }
        footer.appendChild(footerLink);
        notifPopover.appendChild(footer);
      }
    } catch {
      // Ignore notification fetch failure in shell
    }
  }

  notifBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    closeUserMenu();
    const willOpen = notifPopover.classList.contains('hidden');
    if (willOpen) {
      notifPopover.classList.remove('hidden');
      notifBtn.setAttribute('aria-expanded', 'true');
    } else {
      closeNotif();
    }
  });

  // Global Command Palette Search Modal (Cmd/Ctrl+K)
  function closeSearchModal() {
    if (searchTimer) {
      clearTimeout(searchTimer);
      searchTimer = null;
    }
    if (searchModalEl) {
      searchModalEl.remove();
      searchModalEl = null;
    }
  }

  function openSearch() {
    if (searchModalEl) {
      closeSearchModal();
      return;
    }
    closeNotif();
    closeUserMenu();

    const backdrop = document.createElement('div');
    backdrop.className = 'fixed inset-0 z-50 bg-black/70 flex items-start justify-center pt-[12vh] px-4';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Search workspace');

    const panel = document.createElement('div');
    panel.className = 'mw-dark-surface w-full max-w-lg rounded-xl overflow-hidden';

    const inputRow = document.createElement('div');
    inputRow.className = 'flex items-center gap-2.5 px-4 h-12 border-b border-[#26262A]';
    inputRow.appendChild(renderIcon('search', { size: 16, className: 'text-[#71717A]' }));

    const input = document.createElement('input');
    input.type = 'search';
    input.placeholder = surface === 'agent'
      ? 'Search customers, booklets, or jump to page...'
      : surface === 'customer'
        ? 'Search booklets or jump to section...'
        : 'Search customers, booklet IDs, agents, or jump to page...';
    input.className = 'bg-transparent text-white placeholder-[#71717A] text-[14px] flex-1 outline-none';

    const escChip = document.createElement('button');
    escChip.type = 'button';
    escChip.className = 'mw-kbd cursor-pointer hover:text-white';
    escChip.textContent = 'ESC';
    escChip.addEventListener('click', closeSearchModal);

    inputRow.append(input, escChip);

    const results = document.createElement('div');
    results.className = 'max-h-[380px] overflow-y-auto mw-sidebar-scroll p-2.5 space-y-3';

    const getNavModules = () => customModules || getVisibleAdminModules(session);

    const renderQuickNav = (filterText = '') => {
      const q = filterText.trim().toLowerCase();
      const modulesList = getNavModules().filter((m) =>
        !q || m.label.toLowerCase().includes(q)
      );

      results.innerHTML = '';
      if (modulesList.length === 0) {
        results.innerHTML = '<div class="px-3 py-6 text-[13px] text-[#71717A] text-center">No matching sections found.</div>';
        return;
      }

      const heading = document.createElement('div');
      heading.className = 'px-2.5 pt-1 text-[11px] font-medium uppercase tracking-wider text-[#71717A]';
      heading.textContent = 'Quick navigation';
      results.appendChild(heading);

      const list = document.createElement('div');
      list.className = 'space-y-0.5';
      for (const mod of modulesList.slice(0, 8)) {
        const a = document.createElement('a');
        a.href = mod.route;
        a.className = 'flex items-center gap-3 px-3 h-9 rounded-lg text-[13.5px] text-[#D4D4D8] hover:text-white hover:bg-[#1B1B1F] transition-colors';
        a.appendChild(renderIcon(mod.icon, { size: 16, className: 'text-[#71717A]' }));
        const span = document.createElement('span');
        span.textContent = mod.label;
        a.appendChild(span);
        a.addEventListener('click', (e) => {
          closeSearchModal();
          if (typeof onNavigate === 'function') onNavigate(mod, e);
        });
        list.appendChild(a);
      }
      results.appendChild(list);
    };

    const runQuery = async (query) => {
      const q = query.trim();
      if (q.length < 2) {
        renderQuickNav(q);
        return;
      }

      const tasks = [];
      if (surface === 'admin') {
        if (can('customers.view', session)) {
          tasks.push(customersService.list({ search: q, pageSize: 4 }).then((r) => ({ type: 'Customers', items: r.items })));
        }
        if (can('booklets.view', session)) {
          tasks.push(bookletsService.list({ search: q, pageSize: 4 }).then((r) => ({ type: 'Booklets', items: r.items })));
        }
        if (can('agents.view', session)) {
          tasks.push(agentsService.list({ search: q, pageSize: 4 }).then((r) => ({ type: 'Agents', items: r.items })));
        }
      } else if (surface === 'agent') {
        if (can('customers.view', session)) {
          tasks.push(customersService.list({ search: q, pageSize: 4 }).then((r) => ({ type: 'Customers', items: r.items })));
        }
        if (can('booklets.view', session)) {
          tasks.push(bookletsService.list({ search: q, pageSize: 4 }).then((r) => ({ type: 'Booklets', items: r.items })));
        }
      } else if (surface === 'customer') {
        tasks.push(bookletsService.list({ filters: { customerId: session.userId }, search: q, pageSize: 6 }).then((r) => ({ type: 'Booklets', items: r.items })));
      }

      const matchingMods = getNavModules().filter((m) =>
        m.label.toLowerCase().includes(q.toLowerCase())
      );

      const groups = tasks.length > 0 ? await Promise.all(tasks) : [];
      results.innerHTML = '';
      let totalFound = 0;

      if (matchingMods.length > 0) {
        totalFound += matchingMods.length;
        const h = document.createElement('div');
        h.className = 'px-2.5 pt-1 text-[11px] font-medium uppercase tracking-wider text-[#71717A]';
        h.textContent = 'Pages';
        results.appendChild(h);

        const list = document.createElement('div');
        list.className = 'space-y-0.5';
        for (const mod of matchingMods.slice(0, 4)) {
          const a = document.createElement('a');
          a.href = mod.route;
          a.className = 'flex items-center gap-3 px-3 h-9 rounded-lg text-[13.5px] text-[#D4D4D8] hover:text-white hover:bg-[#1B1B1F] transition-colors';
          a.appendChild(renderIcon(mod.icon, { size: 15, className: 'text-[#71717A]' }));
          const span = document.createElement('span');
          span.textContent = mod.label;
          a.appendChild(span);
          a.addEventListener('click', (e) => {
            closeSearchModal();
            if (typeof onNavigate === 'function') onNavigate(mod, e);
          });
          list.appendChild(a);
        }
        results.appendChild(list);
      }

      for (const group of groups) {
        if (!group.items || group.items.length === 0) continue;
        totalFound += group.items.length;

        const heading = document.createElement('div');
        heading.className = 'px-2.5 pt-1 text-[11px] font-medium uppercase tracking-wider text-[#71717A]';
        heading.textContent = group.type;
        results.appendChild(heading);

        const list = document.createElement('div');
        list.className = 'space-y-0.5';
        for (const item of group.items) {
          const row = document.createElement('a');
          row.className = 'block px-3 py-2 rounded-lg hover:bg-[#1B1B1F] text-[13px] transition-colors';

          if (group.type === 'Customers') {
            row.href = surface === 'agent'
              ? `/agent/customer-detail.html?id=${encodeURIComponent(item.id)}`
              : `/admin/customers/detail.html?id=${encodeURIComponent(item.id)}`;
            row.innerHTML = `<span class="font-medium text-white block">${escapeHtml(item.name)}</span><span class="text-[12px] text-[#71717A]">${escapeHtml(formatPhone(item.phone))}</span>`;
          } else if (group.type === 'Booklets') {
            row.href = surface === 'customer'
              ? `/customer/booklet.html?id=${encodeURIComponent(item.id)}`
              : surface === 'agent'
                ? `/agent/collect.html?bookletId=${encodeURIComponent(item.id)}`
                : `/admin/booklets/detail.html?id=${encodeURIComponent(item.id)}`;
            row.innerHTML = `<span class="font-medium text-white tabular-nums block">${escapeHtml(formatBookletId(item.id))}</span><span class="text-[12px] text-[#71717A]">${escapeHtml(item.packageName || item.customerName)} · ${escapeHtml(item.status)}</span>`;
          } else {
            row.href = `/admin/agents/detail.html?id=${encodeURIComponent(item.id)}`;
            row.innerHTML = `<span class="font-medium text-white block">${escapeHtml(item.name)}</span><span class="text-[12px] text-[#71717A]">${escapeHtml(item.zone || formatPhone(item.phone))}</span>`;
          }
          row.addEventListener('click', () => closeSearchModal());
          list.appendChild(row);
        }
        results.appendChild(list);
      }

      if (totalFound === 0) {
        const empty = document.createElement('div');
        empty.className = 'px-3 py-8 text-[13px] text-[#71717A] text-center';
        empty.textContent = 'No matching customers, booklets, agents, or pages.';
        results.appendChild(empty);
      }
    };

    input.addEventListener('input', () => {
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(() => runQuery(input.value), 160);
    });

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeSearchModal();
    });

    panel.append(inputRow, results);
    backdrop.appendChild(panel);
    document.body.appendChild(backdrop);
    searchModalEl = backdrop;

    renderQuickNav('');
    requestAnimationFrame(() => input.focus());
  }

  searchBtn.addEventListener('click', openSearch);

  right.append(
    ...(Array.isArray(extraRightNodes) ? extraRightNodes : []),
    searchBtn,
    themeBtn,
    notifWrap,
    divider,
    userWrap
  );
  header.append(left, right);

  document.addEventListener('click', (e) => {
    if (!notifWrap.contains(e.target)) closeNotif();
    if (!userWrap.contains(e.target)) closeUserMenu();
  });

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openSearch();
      return;
    }
    if (e.key === 'Escape') {
      if (searchModalEl) closeSearchModal();
      closeNotif();
      closeUserMenu();
    }
  });

  refreshNotifications();

  return {
    element: header,
    refreshNotifications,
    openSearch,
    openProfileModal,
    openChangePasswordModal,
    logout,
    setModules(nextModules) {
      customModules = Array.isArray(nextModules) ? nextModules : null;
    },
    setStatusDot,
    updateBranding(nextBranding) {
      currentBranding = nextBranding;
      mobileBrandSlot.replaceChildren(renderBrandMark(currentBranding, { compact: true, onDark: true }));
    }
  };
}
