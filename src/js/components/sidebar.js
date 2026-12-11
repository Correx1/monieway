import { renderBrandMark } from '../core/branding.js';
import { getVisibleAdminModules } from '../core/rbac.js';
import { getTheme, onThemeChange, toggleTheme } from '../core/theme.js';
import { renderIcon } from './icon.js';

const GROUP_ORDER = ['Platform', 'Operations', 'System'];

function getInitials(name = '') {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'MW';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Render the Admin Portal permanently dark left sidebar driven by the RBAC module registry.
 * Desktop: fixed 264px (or collapsed 68px rail); mobile: slide-over drawer.
 */
export function renderSidebar({
  activeModuleId = '',
  session = null,
  branding = null,
  collapsed = false,
  modules = null,
  homeHref = '/admin/dashboard.html',
  showSearch = true,
  passwordLabel = 'Change password',
  statusDot = null,
  onNavigate,
  onToggleCollapse,
  onOpenSearch,
  onOpenProfile,
  onOpenChangePassword,
  onLogout
} = {}) {
  let isCollapsed = Boolean(collapsed);
  let currentModuleId = activeModuleId;
  let mobileOpen = false;
  let userMenuOpen = false;
  let currentBranding = branding;
  let customModules = Array.isArray(modules) ? modules : null;

  const root = document.createElement('div');

  const backdrop = document.createElement('div');
  backdrop.className = 'hidden fixed inset-0 bg-black/60 z-40 md:hidden';
  backdrop.addEventListener('click', () => setMobileOpen(false));

  const aside = document.createElement('aside');
  aside.setAttribute('aria-label', 'Primary navigation');

  // Top brand + collapse toggle row
  const brandHeader = document.createElement('div');
  brandHeader.className = 'h-[76px] px-4 border-b border-white/10 flex items-center justify-between gap-2 shrink-0';

  const brandSlot = document.createElement('a');
  brandSlot.href = homeHref;
  brandSlot.className = 'min-w-0 flex items-center';

  const headerActions = document.createElement('div');
  headerActions.className = 'flex items-center gap-1 shrink-0';

  const collapseBtn = document.createElement('button');
  collapseBtn.type = 'button';
  collapseBtn.className = 'hidden md:inline-flex items-center justify-center w-8 h-8 rounded-lg text-white/85 hover:text-white hover:bg-white/10 transition-colors cursor-pointer';
  collapseBtn.setAttribute('aria-label', 'Toggle sidebar width');
  collapseBtn.title = 'Toggle sidebar';
  collapseBtn.appendChild(renderIcon('panel-left', { size: 17 }));
  collapseBtn.addEventListener('click', () => onToggleCollapse?.());

  const mobileCloseBtn = document.createElement('button');
  mobileCloseBtn.type = 'button';
  mobileCloseBtn.className = 'inline-flex md:hidden items-center justify-center w-8 h-8 rounded-lg text-white/85 hover:text-white hover:bg-white/10 transition-colors cursor-pointer';
  mobileCloseBtn.setAttribute('aria-label', 'Close navigation menu');
  mobileCloseBtn.appendChild(renderIcon('x', { size: 17 }));
  mobileCloseBtn.addEventListener('click', () => setMobileOpen(false));

  headerActions.append(collapseBtn, mobileCloseBtn);
  brandHeader.append(brandSlot, headerActions);

  // Scrollable grouped nav
  const nav = document.createElement('nav');
  nav.className = 'flex-1 overflow-y-auto mw-sidebar-scroll px-3 py-3 space-y-5';

  // Pinned theme toggle + user footer
  const footer = document.createElement('div');
  footer.className = 'p-3 border-t border-white/10 relative shrink-0 space-y-1.5';

  const themeBtn = document.createElement('button');
  themeBtn.type = 'button';
  themeBtn.setAttribute('aria-label', 'Toggle color theme');

  const themeLeft = document.createElement('span');
  themeLeft.className = 'flex items-center gap-2.5 min-w-0';
  const themeIconSlot = document.createElement('span');
  themeIconSlot.className = 'inline-flex items-center justify-center shrink-0';
  const themeLabel = document.createElement('span');
  themeLabel.textContent = 'Dark mode';
  themeLeft.append(themeIconSlot, themeLabel);

  const themePill = document.createElement('span');
  const themeKnob = document.createElement('span');
  themePill.appendChild(themeKnob);
  themeBtn.append(themeLeft, themePill);

  const syncThemeToggle = (theme = getTheme()) => {
    const isDark = theme === 'dark';
    const nextLabel = isDark ? 'Switch to light mode' : 'Switch to dark mode';
    themeBtn.title = nextLabel;
    themeBtn.setAttribute('aria-label', nextLabel);
    themeBtn.setAttribute('aria-pressed', String(isDark));
    themeIconSlot.replaceChildren(renderIcon(isDark ? 'sun' : 'moon', {
      size: 16,
      className: isDark ? 'text-amber-300' : 'text-white/80'
    }));
    themeLabel.textContent = isDark ? 'Dark mode' : 'Dark mode';
    themePill.className = `w-8 h-[18px] rounded-full p-0.5 transition-colors inline-flex items-center shrink-0 ${
      isDark ? 'bg-accent justify-end' : 'bg-white/20 justify-start'
    } ${isCollapsed ? 'md:hidden' : ''}`.trim();
    themeKnob.className = 'w-3.5 h-3.5 rounded-full bg-white shadow-xs transition-transform';
  };

  syncThemeToggle(getTheme());
  themeBtn.addEventListener('click', () => {
    const next = toggleTheme();
    syncThemeToggle(next);
  });
  onThemeChange((nextTheme) => syncThemeToggle(nextTheme));

  const userTrigger = document.createElement('button');
  userTrigger.type = 'button';
  userTrigger.setAttribute('aria-haspopup', 'menu');
  userTrigger.setAttribute('aria-expanded', 'false');

  const userAvatar = document.createElement('span');
  userAvatar.className = 'relative w-11 h-11 rounded-full bg-white/15 border border-white/25 text-white text-[14px] font-semibold inline-flex items-center justify-center shrink-0';

  const userAvatarText = document.createElement('span');
  const userAvatarDot = document.createElement('span');
  userAvatarDot.className = 'hidden absolute bottom-0 right-0 w-3 h-3 rounded-full ring-2 ring-[#09090B]';
  userAvatarDot.setAttribute('aria-hidden', 'true');
  userAvatar.append(userAvatarText, userAvatarDot);

  function setStatusDot(nextStatus = null) {
    if (nextStatus === 'online') {
      userAvatarDot.className = 'absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[#22C55E] ring-2 ring-[#09090B]';
    } else if (nextStatus === 'offline') {
      userAvatarDot.className = 'absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[#EF4444] ring-2 ring-[#09090B]';
    } else {
      userAvatarDot.className = 'hidden absolute bottom-0 right-0 w-3 h-3 rounded-full ring-2 ring-[#09090B]';
    }
  }
  setStatusDot(statusDot);

  const userInfoWrap = document.createElement('span');
  userInfoWrap.className = 'min-w-0 flex-1 text-left';

  const userNameEl = document.createElement('span');
  userNameEl.className = 'block text-[13.5px] font-medium text-white truncate';

  userInfoWrap.appendChild(userNameEl);

  const userChevron = renderIcon('chevrons-up-down', { size: 14, className: 'text-white/75' });
  userTrigger.append(userAvatar, userInfoWrap, userChevron);

  const userMenu = document.createElement('div');
  userMenu.setAttribute('role', 'menu');

  const closeUserMenu = () => {
    userMenuOpen = false;
    userMenu.classList.add('hidden');
    userTrigger.setAttribute('aria-expanded', 'false');
  };

  const toggleUserMenu = () => {
    userMenuOpen = !userMenuOpen;
    if (userMenuOpen) {
      userMenu.classList.remove('hidden');
      userTrigger.setAttribute('aria-expanded', 'true');
    } else {
      closeUserMenu();
    }
  };

  userTrigger.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleUserMenu();
  });

  const renderUserFooter = () => {
    const displayName = session?.name || 'Account';
    const roleLabel = session?.roleName || session?.surface || 'Staff';
    userAvatarText.textContent = getInitials(displayName);
    userNameEl.textContent = displayName;
    userTrigger.title = `${displayName} (${roleLabel})`;

    userMenu.innerHTML = '';

    const menuHeader = document.createElement('div');
    menuHeader.className = 'px-3 py-2 border-b border-[#26262A]';
    const mhName = document.createElement('div');
    mhName.className = 'text-[13px] font-medium text-white truncate';
    mhName.textContent = displayName;
    const mhRole = document.createElement('div');
    mhRole.className = 'text-[11px] text-[#71717A] truncate';
    mhRole.textContent = roleLabel;
    menuHeader.append(mhName, mhRole);
    userMenu.appendChild(menuHeader);

    const list = document.createElement('div');
    list.className = 'p-1.5 space-y-0.5';

    const menuEntries = [
      ...(typeof onOpenProfile === 'function' ? [{ label: 'Profile', icon: 'user', action: () => onOpenProfile() }] : []),
      ...(typeof onOpenChangePassword === 'function' ? [{ label: passwordLabel, icon: 'lock', action: () => onOpenChangePassword() }] : []),
      { label: 'Switch demo account', icon: 'refresh-cw', action: () => { window.location.href = '/?choose=1'; } },
      { divider: true },
      { label: 'Log out', icon: 'log-out', danger: true, action: () => onLogout?.() }
    ];

    for (const entry of menuEntries) {
      if (entry.divider) {
        const div = document.createElement('div');
        div.className = 'my-1 border-t border-[#26262A]';
        list.appendChild(div);
        continue;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('role', 'menuitem');
      btn.className = `w-full flex items-center gap-2.5 px-2.5 h-9 rounded-lg text-[13px] transition-colors cursor-pointer ${
        entry.danger
          ? 'text-[#F87171] hover:bg-[#1F1518]'
          : 'text-[#D4D4D8] hover:text-white hover:bg-[#1B1B1F]'
      }`;
      btn.appendChild(renderIcon(entry.icon, {
        size: 15,
        className: entry.danger ? 'text-[#F87171]' : 'text-[#71717A]'
      }));
      const txt = document.createElement('span');
      txt.textContent = entry.label;
      btn.appendChild(txt);
      btn.addEventListener('click', () => {
        closeUserMenu();
        setMobileOpen(false);
        entry.action?.();
      });
      list.appendChild(btn);
    }

    userMenu.appendChild(list);
  };

  footer.append(themeBtn, userTrigger, userMenu);
  aside.append(brandHeader, nav, footer);
  root.append(backdrop, aside);

  document.addEventListener('click', (e) => {
    if (userMenuOpen && !footer.contains(e.target)) closeUserMenu();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && userMenuOpen) closeUserMenu();
  });

  const renderBrand = () => {
    brandSlot.replaceChildren(renderBrandMark(currentBranding, { compact: isCollapsed, onDark: true }));
  };

  const renderNavItems = () => {
    const itemsList = customModules || getVisibleAdminModules(session);
    nav.innerHTML = '';

    const grouped = new Map();
    for (const mod of itemsList) {
      const groupName = mod.group || 'Platform';
      if (!grouped.has(groupName)) grouped.set(groupName, []);
      grouped.get(groupName).push(mod);
    }

    const orderedGroups = [
      ...GROUP_ORDER.filter((g) => grouped.has(g)),
      ...Array.from(grouped.keys()).filter((g) => !GROUP_ORDER.includes(g))
    ];

    orderedGroups.forEach((groupName, index) => {
      const items = grouped.get(groupName) || [];
      if (items.length === 0) return;

      const section = document.createElement('div');

      const heading = document.createElement('div');
      heading.className = `px-3 pb-2 text-[12px] font-medium text-white/60 tracking-[0.01em] ${
        isCollapsed ? 'md:hidden' : ''
      }`.trim();
      heading.textContent = groupName;
      section.appendChild(heading);

      if (isCollapsed && index > 0) {
        const divider = document.createElement('div');
        divider.className = 'hidden md:block my-2 mx-2 border-t border-white/10';
        section.appendChild(divider);
      }

      const list = document.createElement('div');
      list.className = 'space-y-1';

      for (const mod of items) {
        const isActive = mod.id === currentModuleId;
        const link = document.createElement('a');
        link.href = mod.route;
        link.title = mod.label;
        if (isActive) {
          link.setAttribute('aria-current', 'page');
        }
        link.className = [
          'flex items-center gap-3 px-3 h-10 rounded-lg text-[14px] leading-none transition-colors border',
          isCollapsed ? 'md:justify-center md:px-0' : '',
          isActive
            ? 'bg-white/[0.14] border-white/[0.18] text-white font-semibold'
            : 'border-transparent text-white/90 hover:text-white hover:bg-white/[0.08]'
        ].filter(Boolean).join(' ');

        link.appendChild(renderIcon(mod.icon, {
          size: 18,
          className: isActive ? 'text-white' : 'text-white/80'
        }));

        const labelSpan = document.createElement('span');
        labelSpan.className = `truncate ${isCollapsed ? 'md:hidden' : ''}`.trim();
        labelSpan.textContent = mod.label;
        link.appendChild(labelSpan);

        link.addEventListener('click', (e) => {
          if (typeof onNavigate === 'function') {
            onNavigate(mod, e);
          }
          setMobileOpen(false);
        });

        list.appendChild(link);
      }

      section.appendChild(list);
      nav.appendChild(section);
    });
  };

  const syncLayoutClasses = () => {
    aside.className = [
      'fixed top-0 left-0 bottom-0 z-50 mw-dark-sidebar border-r flex flex-col transition-all duration-150',
      isCollapsed ? 'w-[264px] md:w-[68px]' : 'w-[264px]',
      mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
    ].join(' ');

    brandSlot.className = `min-w-0 flex items-center ${isCollapsed ? 'md:hidden' : ''}`.trim();
    headerActions.className = `flex items-center gap-1 shrink-0 ${isCollapsed ? 'md:mx-auto' : ''}`.trim();

    themeBtn.className = [
      'w-full h-9 rounded-lg text-[13px] font-medium text-white/85 hover:text-white hover:bg-white/[0.08] flex items-center transition-colors cursor-pointer',
      isCollapsed ? 'px-2.5 justify-between md:justify-center md:px-0' : 'px-2.5 justify-between'
    ].join(' ');
    themeLabel.className = `truncate ${isCollapsed ? 'md:hidden' : ''}`.trim();
    syncThemeToggle(getTheme());

    userTrigger.className = [
      'w-full flex items-center gap-2.5 h-14 rounded-lg hover:bg-white/[0.08] transition-colors cursor-pointer',
      isCollapsed ? 'px-2.5 justify-between md:justify-center md:px-0' : 'px-2.5 justify-between'
    ].join(' ');
    userInfoWrap.className = `min-w-0 flex-1 text-left ${isCollapsed ? 'md:hidden' : ''}`.trim();
    userChevron.setAttribute('class', `shrink-0 text-white/75 ${isCollapsed ? 'md:hidden' : ''}`.trim());

    userMenu.className = [
      'mw-dark-surface rounded-xl absolute bottom-full mb-2 z-50',
      userMenuOpen ? '' : 'hidden',
      isCollapsed ? 'left-3 right-3 md:right-auto md:left-2 md:w-56' : 'left-3 right-3'
    ].filter(Boolean).join(' ');

    if (mobileOpen) {
      backdrop.classList.remove('hidden');
    } else {
      backdrop.classList.add('hidden');
    }
  };

  function setActive(nextModuleId) {
    currentModuleId = nextModuleId || '';
    renderNavItems();
  }

  function setMobileOpen(open) {
    mobileOpen = Boolean(open);
    syncLayoutClasses();
  }

  function setCollapsed(nextCollapsed) {
    isCollapsed = Boolean(nextCollapsed);
    closeUserMenu();
    renderBrand();
    renderNavItems();
    syncLayoutClasses();
  }

  function setModules(nextModules) {
    customModules = Array.isArray(nextModules) ? nextModules : null;
    renderNavItems();
  }

  function refresh(nextSession = session) {
    session = nextSession;
    renderNavItems();
    renderUserFooter();
  }

  function updateBranding(nextBranding) {
    currentBranding = nextBranding;
    renderBrand();
  }

  renderBrand();
  renderNavItems();
  renderUserFooter();
  syncLayoutClasses();

  return {
    element: root,
    isCollapsed: () => isCollapsed,
    setCollapsed,
    toggleCollapse: () => setCollapsed(!isCollapsed),
    openMobile: () => setMobileOpen(true),
    closeMobile: () => setMobileOpen(false),
    setActive,
    setModules,
    setStatusDot,
    refresh,
    updateBranding
  };
}
