import { applyBranding, getCachedBranding } from '../core/branding.js';
import { applyPermissions, requirePermission } from '../core/rbac.js';
import { clearPreviewRole, getPreviewRole, getSession } from '../core/session.js';
import { beginPageScope, clearPageScope, on } from '../core/store.js';
import { applyTheme } from '../core/theme.js';
import { toast } from '../core/ui.js';
import { renderBreadcrumb, renderButton, renderSidebar, renderTopbar } from '../components/index.js';
import { authService } from '../services/auth.service.js';

const SIDEBAR_COLLAPSED_KEY = 'monieway_sidebar_collapsed';

const ROUTE_LOADERS = {
  '/admin/dashboard.html': {
    moduleId: 'dashboard',
    title: 'Dashboard',
    load: () => import('./dashboard.js')
  },
  '/admin/customers/index.html': {
    moduleId: 'customers',
    title: 'Customers',
    load: () => import('./customers-list.js')
  },
  '/admin/customers/new.html': {
    moduleId: 'customers',
    title: 'New customer',
    load: () => import('./customer-new.js')
  },
  '/admin/customers/detail.html': {
    moduleId: 'customers',
    title: 'Customer details',
    load: () => import('./customer-detail.js')
  },
  '/admin/booklets/index.html': {
    moduleId: 'booklets',
    title: 'Accounts & Booklets',
    load: () => import('./booklets-list.js')
  },
  '/admin/booklets/batches.html': {
    moduleId: 'booklets',
    title: 'Booklet batches',
    load: () => import('./booklet-batches.js')
  },
  '/admin/booklets/detail.html': {
    moduleId: 'booklets',
    title: 'Booklet details',
    load: () => import('./booklet-detail.js')
  },
  '/admin/agents/index.html': {
    moduleId: 'agents',
    title: 'Agents',
    load: () => import('./agents-list.js')
  },
  '/admin/agents/detail.html': {
    moduleId: 'agents',
    title: 'Agent details',
    load: () => import('./agent-detail.js')
  },
  '/admin/collections.html': {
    moduleId: 'collections',
    title: 'Collections',
    load: () => import('./collections.js')
  },
  '/admin/reconciliation.html': {
    moduleId: 'reconciliation',
    title: 'Reconciliation',
    load: () => import('./reconciliation.js')
  },
  '/admin/withdrawals.html': {
    moduleId: 'withdrawals',
    title: 'Withdrawals',
    load: () => import('./withdrawals.js')
  },
  '/admin/grants.html': {
    moduleId: 'grants',
    title: 'Grants',
    load: () => import('./grants.js')
  },
  '/admin/reports.html': {
    moduleId: 'reports',
    title: 'Reports',
    load: () => import('./reports/index.js')
  },
  '/admin/notifications.html': {
    moduleId: 'notifications',
    title: 'Notifications',
    load: () => import('./notifications.js')
  },
  '/admin/issues.html': {
    moduleId: 'issues',
    title: 'Issues',
    load: () => import('./issues.js')
  },
  '/admin/audit.html': {
    moduleId: 'audit',
    title: 'Audit Log',
    load: () => import('./audit.js')
  },
  '/admin/settings.html': {
    moduleId: 'settings',
    title: 'Settings',
    load: () => import('./settings/index.js')
  }
};

function normalizeAdminPath(pathname = '') {
  if (pathname === '/admin' || pathname === '/admin/' || pathname === '/admin/index.html') {
    return '/admin/dashboard.html';
  }
  return pathname;
}

function readCollapsedState() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
    }
  } catch {
    // Ignore storage read failure
  }
  return false;
}

function writeCollapsedState(collapsed) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(Boolean(collapsed)));
    }
  } catch {
    // Ignore storage write failure
  }
}

function renderPageSkeleton() {
  const wrap = document.createElement('div');
  wrap.dataset.shellSkeleton = 'true';
  wrap.className = 'space-y-6';
  wrap.setAttribute('aria-label', 'Loading content');

  const kpiGrid = document.createElement('div');
  kpiGrid.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4';

  for (let i = 0; i < 4; i += 1) {
    const card = document.createElement('div');
    card.className = 'card space-y-3';
    card.innerHTML = `
      <div class="skeleton h-3 w-24"></div>
      <div class="skeleton h-7 w-32"></div>
      <div class="skeleton h-3 w-20"></div>
    `;
    kpiGrid.appendChild(card);
  }

  const tableCard = document.createElement('div');
  tableCard.className = 'card space-y-4';

  const tableHead = document.createElement('div');
  tableHead.className = 'flex items-center justify-between gap-3 pb-3 border-b border-border';
  tableHead.innerHTML = `
    <div class="skeleton h-4 w-48"></div>
    <div class="skeleton h-8 w-28"></div>
  `;

  const rows = document.createElement('div');
  rows.className = 'space-y-3';
  for (let i = 0; i < 6; i += 1) {
    const line = document.createElement('div');
    line.className = 'skeleton h-9 w-full';
    rows.appendChild(line);
  }

  tableCard.append(tableHead, rows);
  wrap.append(kpiGrid, tableCard);
  return wrap;
}

let shellInstance = null;
let routerBound = false;
let navEpoch = 0;

function resetPageMount(shell) {
  if (shell.activeObserver) {
    shell.activeObserver.disconnect();
    shell.activeObserver = null;
  }

  const host = shell.pageContentHost;
  const skeleton = renderPageSkeleton();
  const mount = document.createElement('div');
  mount.dataset.pageMount = 'true';
  mount.className = 'space-y-6';

  host.replaceChildren(skeleton, mount);

  const observer = new MutationObserver(() => {
    if (mount.childNodes.length > 0) {
      skeleton.remove();
      observer.disconnect();
      if (shell.activeObserver === observer) {
        shell.activeObserver = null;
      }
    }
  });
  observer.observe(mount, { childList: true });

  shell.activeSkeleton = skeleton;
  shell.activeMount = mount;
  shell.activeObserver = observer;
  return mount;
}

function updatePageHeader(shell, { title = '', subtitle = '', breadcrumb = [], primaryAction = null } = {}) {
  const breadEl = document.getElementById('page-breadcrumb');
  if (breadEl) {
    if (breadcrumb.length > 0) {
      breadEl.replaceChildren(renderBreadcrumb({ items: breadcrumb }));
      breadEl.classList.remove('hidden');
    } else {
      breadEl.replaceChildren();
      breadEl.classList.add('hidden');
    }
  }

  const titleEl = document.getElementById('page-title');
  if (titleEl && title) {
    titleEl.textContent = title;
  }
  if (title) {
    document.title = `MonieWay — ${title}`;
  }

  const subEl = document.getElementById('page-subtitle');
  if (subEl) {
    if (subtitle) {
      subEl.textContent = subtitle;
      subEl.classList.remove('hidden');
    } else {
      subEl.textContent = '';
      subEl.classList.add('hidden');
    }
  }

  if (shell.headerActionEl) {
    if (primaryAction instanceof Node) {
      shell.headerActionEl.replaceChildren(primaryAction);
    } else {
      shell.headerActionEl.replaceChildren();
    }
  }
}

function closeTransientOverlays() {
  for (const overlay of document.querySelectorAll('.modal-backdrop, .drawer-backdrop')) {
    overlay.remove();
  }
}

export async function navigateAdmin(targetUrl, { pushState = true } = {}) {
  if (!shellInstance) {
    window.location.href = targetUrl;
    return;
  }

  let parsed;
  try {
    parsed = new URL(targetUrl, window.location.origin);
  } catch {
    window.location.href = targetUrl;
    return;
  }

  if (parsed.origin !== window.location.origin) {
    window.location.href = targetUrl;
    return;
  }

  const normalizedPath = normalizeAdminPath(parsed.pathname);
  const route = ROUTE_LOADERS[normalizedPath];
  if (!route) {
    window.location.href = parsed.pathname + parsed.search + parsed.hash;
    return;
  }

  const epoch = ++navEpoch;

  clearPageScope();
  closeTransientOverlays();
  shellInstance.sidebar.closeMobile();

  const nextRelative = `${parsed.pathname}${parsed.search}${parsed.hash}`;
  const currentRelative = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (pushState && nextRelative !== currentRelative) {
    window.history.pushState({ adminRoute: nextRelative }, '', nextRelative);
  }

  window.scrollTo({ top: 0 });
  shellInstance.sidebar.setActive(route.moduleId);
  updatePageHeader(shellInstance, { title: route.title });
  resetPageMount(shellInstance);

  try {
    const mod = await route.load();
    if (epoch !== navEpoch) return;
    if (typeof mod?.initPage === 'function') {
      await mod.initPage();
    }
  } catch (err) {
    if (epoch !== navEpoch) return;
    if (shellInstance.activeObserver) {
      shellInstance.activeObserver.disconnect();
      shellInstance.activeObserver = null;
    }
    if (shellInstance.activeSkeleton) {
      shellInstance.activeSkeleton.remove();
    }
    const errBox = document.createElement('div');
    errBox.className = 'card text-[13px] text-danger';
    errBox.textContent = err?.message || 'Unable to load module.';
    shellInstance.activeMount?.replaceChildren(errBox);
  }
}

function bindAdminRouter() {
  if (routerBound || typeof document === 'undefined' || typeof window === 'undefined') return;
  routerBound = true;
  window.__MW_ADMIN_ROUTER__ = true;
  window.__MW_NAVIGATE__ = navigateAdmin;

  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
      return;
    }
    const anchor = e.target?.closest?.('a[href]');
    if (!anchor) return;
    if (anchor.hasAttribute('download') || anchor.getAttribute('target') === '_blank') return;

    const rawHref = anchor.getAttribute('href') || '';
    if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:')) {
      return;
    }

    let url;
    try {
      url = new URL(anchor.href, window.location.origin);
    } catch {
      return;
    }
    if (url.origin !== window.location.origin) return;

    const normalized = normalizeAdminPath(url.pathname);
    if (!ROUTE_LOADERS[normalized]) return;

    e.preventDefault();
    navigateAdmin(`${url.pathname}${url.search}${url.hash}`, { pushState: true });
  });

  window.addEventListener('popstate', () => {
    navigateAdmin(`${window.location.pathname}${window.location.search}${window.location.hash}`, {
      pushState: false
    });
  });
}

function buildShellChrome({ pageId = '', title = '', subtitle = '', breadcrumb = [], primaryAction = null }) {
  const initialSession = getSession();
  const initialBranding = getCachedBranding();

  const existingShell = document.getElementById('admin-shell');
  let shellRoot;
  let mainColumn;
  let previewBanner;
  let headerActionEl;
  let pageContentHost;
  let mainEl;

  let sidebarCollapsed = readCollapsedState();
  let sidebar;

  const syncSidebarState = (nextCollapsed) => {
    sidebarCollapsed = Boolean(nextCollapsed);
    writeCollapsedState(sidebarCollapsed);
    if (shellRoot) {
      shellRoot.dataset.sidebarCollapsed = String(sidebarCollapsed);
    }
    if (mainColumn) {
      mainColumn.classList.remove('md:pl-[240px]', 'md:pl-16');
    }
  };

  const topbar = renderTopbar({
    session: initialSession,
    branding: initialBranding,
    onToggleMobileMenu: () => sidebar?.openMobile()
  });

  sidebar = renderSidebar({
    activeModuleId: pageId,
    session: initialSession,
    branding: initialBranding,
    collapsed: sidebarCollapsed,
    onToggleCollapse: () => {
      syncSidebarState(!sidebarCollapsed);
      sidebar.setCollapsed(sidebarCollapsed);
    },
    onOpenSearch: () => topbar.openSearch(),
    onOpenProfile: () => topbar.openProfileModal(),
    onOpenChangePassword: () => topbar.openChangePasswordModal(),
    onLogout: () => topbar.logout()
  });

  if (existingShell) {
    shellRoot = existingShell;
    mainColumn = document.getElementById('admin-main-col');
    previewBanner = document.getElementById('preview-banner');
    mainEl = document.getElementById('admin-main');
    headerActionEl = document.getElementById('page-actions');
    pageContentHost = document.getElementById('page-content');

    document.getElementById('sidebar-mount')?.replaceWith(sidebar.element);
    document.getElementById('topbar-mount')?.replaceWith(topbar.element);
  } else {
    const app = document.getElementById('app');
    if (!app) return null;

    shellRoot = document.createElement('div');
    shellRoot.id = 'admin-shell';
    shellRoot.className = 'min-h-screen bg-bg text-text flex';

    mainColumn = document.createElement('div');
    mainColumn.id = 'admin-main-col';
    mainColumn.className = 'flex-1 min-w-0 flex flex-col transition-all duration-150';

    previewBanner = document.createElement('div');
    previewBanner.id = 'preview-banner';
    mainEl = document.createElement('main');
    mainEl.id = 'admin-main';
    mainEl.className = 'flex-1 p-4 sm:p-6 max-w-[1400px] w-full mx-auto space-y-6';

    const pageHeader = document.createElement('header');
    pageHeader.id = 'page-header';
    pageHeader.className = 'space-y-2';

    const breadWrap = document.createElement('div');
    breadWrap.id = 'page-breadcrumb';
    pageHeader.appendChild(breadWrap);

    const titleRow = document.createElement('div');
    titleRow.className = 'flex flex-wrap items-center justify-between gap-3';
    const titleWrap = document.createElement('div');
    titleWrap.className = 'space-y-0.5';

    const h1 = document.createElement('h1');
    h1.id = 'page-title';
    h1.className = 'page-title';
    h1.textContent = title;
    const sub = document.createElement('p');
    sub.id = 'page-subtitle';
    sub.className = 'text-[13px] text-text-muted';
    titleWrap.append(h1, sub);

    headerActionEl = document.createElement('div');
    headerActionEl.id = 'page-actions';
    headerActionEl.className = 'flex items-center gap-2';

    titleRow.append(titleWrap, headerActionEl);
    pageHeader.appendChild(titleRow);

    pageContentHost = document.createElement('div');
    pageContentHost.id = 'page-content';
    pageContentHost.className = 'space-y-6';

    mainEl.append(pageHeader, pageContentHost);
    mainColumn.append(topbar.element, previewBanner, mainEl);
    shellRoot.append(sidebar.element, mainColumn);
    app.replaceChildren(shellRoot);
  }

  syncSidebarState(sidebarCollapsed);

  const instance = {
    shellRoot,
    mainColumn,
    previewBanner,
    mainEl,
    headerActionEl,
    pageContentHost,
    sidebar,
    topbar,
    session: initialSession,
    branding: initialBranding,
    activeMount: null,
    activeSkeleton: null,
    activeObserver: null
  };

  updatePageHeader(instance, { title, subtitle, breadcrumb, primaryAction });

  const syncPreviewBanner = () => {
    if (!previewBanner) return;
    const preview = getPreviewRole();
    if (!preview) {
      previewBanner.className = 'hidden';
      previewBanner.innerHTML = '';
      return;
    }
    previewBanner.className = 'bg-surface-muted border-b border-border px-4 sm:px-6 py-2 flex items-center justify-between gap-3 text-[13px]';
    previewBanner.innerHTML = '';
    const msg = document.createElement('span');
    msg.textContent = `Previewing as ${preview.name} (Read-only verification mode — edits are disabled)`;
    const exitBtn = renderButton({
      label: 'Exit preview',
      variant: 'secondary',
      size: 'sm',
      onClick: () => {
        clearPreviewRole();
        navigateAdmin('/admin/settings.html?section=roles');
      }
    });
    previewBanner.append(msg, exitBtn);
  };
  instance.syncPreviewBanner = syncPreviewBanner;

  if (mainEl) {
    mainEl.addEventListener('submit', (e) => {
      if (!getPreviewRole()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      toast.error('Read-only role preview is active. Exit preview to make changes.');
    }, true);
  }

  instance.refreshPermissions = () => {
    instance.sidebar.refresh(instance.session);
    applyPermissions(instance.shellRoot, instance.session);
    syncPreviewBanner();
  };

  // Persistent shell listeners (registered BEFORE beginPageScope so they never clear on navigation)
  on('settings:updated', (payload) => {
    if (payload?.key === 'branding' && payload.value) {
      instance.branding = payload.value;
      instance.sidebar.updateBranding(payload.value);
      instance.topbar.updateBranding(payload.value);
    }
  });
  on('roles:updated', () => instance.refreshPermissions());
  on('notifications:updated', () => instance.topbar.refreshNotifications());

  bindAdminRouter();
  return instance;
}

/**
 * Shared Admin Portal shell called by every /admin page.
 * Keeps sidebar & topbar permanently mounted across module switches and displays a skeleton loader during transitions.
 */
export async function initAdminShell({
  pageId = '',
  title = '',
  subtitle = '',
  breadcrumb = [],
  permission = '',
  primaryAction = null
} = {}) {
  applyTheme();

  // Synchronous guard check before any paint or async delay
  const quickSession = requirePermission(permission, { surface: 'admin' });
  if (!quickSession) return null;

  const isFirstBoot = !shellInstance;
  if (isFirstBoot) {
    shellInstance = buildShellChrome({ pageId, title, subtitle, breadcrumb, primaryAction });
    if (!shellInstance) return null;
    resetPageMount(shellInstance);
  } else {
    shellInstance.sidebar.setActive(pageId);
    updatePageHeader(shellInstance, { title, subtitle, breadcrumb, primaryAction });
    if (!shellInstance.activeMount) {
      resetPageMount(shellInstance);
    }
  }

  // Refresh branding & live role permissions in background on first boot (or synchronously fast path)
  const [freshBranding, freshSession] = await Promise.all([
    isFirstBoot ? applyBranding().catch(() => shellInstance.branding) : Promise.resolve(shellInstance.branding),
    authService.getCurrentSession().catch(() => quickSession)
  ]);

  const validatedSession = requirePermission(permission, { surface: 'admin' });
  if (!validatedSession) return null;

  shellInstance.session = freshSession || validatedSession;
  if (freshBranding) {
    shellInstance.branding = freshBranding;
    shellInstance.sidebar.updateBranding(freshBranding);
    shellInstance.topbar.updateBranding(freshBranding);
  }

  shellInstance.refreshPermissions();
  beginPageScope();

  const mountEl = shellInstance.activeMount;

  return {
    contentEl: mountEl,
    headerActionEl: shellInstance.headerActionEl,
    session: shellInstance.session,
    branding: shellInstance.branding,
    setPrimaryAction(node) {
      if (!shellInstance?.headerActionEl) return;
      shellInstance.headerActionEl.innerHTML = '';
      if (node instanceof Node) {
        shellInstance.headerActionEl.appendChild(node);
        applyPermissions(shellInstance.headerActionEl, shellInstance.session);
      }
    },
    refreshPermissions: shellInstance.refreshPermissions
  };
}
