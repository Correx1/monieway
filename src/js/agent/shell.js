import { applyBranding, getCachedBranding } from '../core/branding.js';
import { applyPermissions, can, requirePermission } from '../core/rbac.js';
import { getSession } from '../core/session.js';
import { beginPageScope, clearPageScope, on } from '../core/store.js';
import { applyTheme } from '../core/theme.js';
import { toast } from '../core/ui.js';
import {
  openModal,
  renderBreadcrumb,
  renderButton,
  renderFormField,
  renderInput,
  renderSidebar,
  renderTopbar
} from '../components/index.js';
import { authService } from '../services/index.js';
import { getPendingSyncCount, isOfflineMode, syncAgentQueue } from './offline.js';

const SIDEBAR_COLLAPSED_KEY = 'monieway_agent_sidebar_collapsed';

const AGENT_SIDEBAR_MODULES = [
  { id: 'home', group: 'Workspace', label: 'Dashboard', route: '/agent/index.html', icon: 'layout-grid', permission: 'agent_app.access' },
  { id: 'scan', group: 'Workspace', label: 'Scan & Collect', route: '/agent/scan.html', icon: 'qr-code', permission: 'collections.create' },
  { id: 'customers', group: 'Workspace', label: 'My Customers', route: '/agent/customers.html', icon: 'users', permission: 'customers.view' },
  { id: 'onboard', group: 'Workspace', label: 'Onboard Customer', route: '/agent/onboard.html', icon: 'plus', permission: 'agent_app.onboard' },
  { id: 'today', group: 'Activity', label: 'Today & History', route: '/agent/today.html', icon: 'calendar', permission: 'collections.view' },
  { id: 'profile', group: 'Account', label: 'Profile & Earnings', route: '/agent/profile.html', icon: 'user', permission: 'agent_app.access' }
];

const ROUTE_LOADERS = {
  '/agent/index.html': {
    moduleId: 'home',
    title: 'Dashboard',
    load: () => import('./home.js')
  },
  '/agent/scan.html': {
    moduleId: 'scan',
    title: 'Scan & Collect',
    load: () => import('./scan.js')
  },
  '/agent/collect.html': {
    moduleId: 'scan',
    title: 'Record collection',
    load: () => import('./collect.js')
  },
  '/agent/customers.html': {
    moduleId: 'customers',
    title: 'My Customers',
    load: () => import('./customers.js')
  },
  '/agent/customer-detail.html': {
    moduleId: 'customers',
    title: 'Customer details',
    load: () => import('./customer-detail.js')
  },
  '/agent/onboard.html': {
    moduleId: 'onboard',
    title: 'Onboard Customer',
    load: () => import('./onboard.js')
  },
  '/agent/today.html': {
    moduleId: 'today',
    title: 'Today & History',
    load: () => import('./today.js')
  },
  '/agent/profile.html': {
    moduleId: 'profile',
    title: 'Profile & Earnings',
    load: () => import('./profile.js')
  }
};

function normalizeAgentPath(pathname = '') {
  if (pathname === '/agent' || pathname === '/agent/' || pathname === '/agent/index.html') {
    return '/agent/index.html';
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

function registerAgentServiceWorker() {
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  }
}

function renderPageSkeleton() {
  const wrap = document.createElement('div');
  wrap.dataset.shellSkeleton = 'true';
  wrap.className = 'space-y-6';
  wrap.setAttribute('aria-label', 'Loading content');

  const kpiGrid = document.createElement('div');
  kpiGrid.className = 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4';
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

  const contentCard = document.createElement('div');
  contentCard.className = 'card space-y-4';
  contentCard.innerHTML = `
    <div class="flex items-center justify-between gap-3 pb-3 border-b border-border">
      <div class="skeleton h-4 w-48"></div>
      <div class="skeleton h-8 w-28"></div>
    </div>
    <div class="space-y-3">
      <div class="skeleton h-9 w-full"></div>
      <div class="skeleton h-9 w-full"></div>
      <div class="skeleton h-9 w-full"></div>
    </div>
  `;

  wrap.append(kpiGrid, contentCard);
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

function closeTransientOverlays() {
  for (const overlay of document.querySelectorAll('.modal-backdrop, .drawer-backdrop')) {
    overlay.remove();
  }
}

export async function navigateAgent(targetUrl, { pushState = true } = {}) {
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

  const normalizedPath = normalizeAgentPath(parsed.pathname);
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
    window.history.pushState({ agentRoute: nextRelative }, '', nextRelative);
  }

  window.scrollTo({ top: 0 });
  shellInstance.sidebar.setActive(route.moduleId);
  shellInstance.setHeader({ title: route.title });
  document.title = `MonieWay — ${route.title}`;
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
    errBox.textContent = err?.message || 'Unable to load page.';
    shellInstance.activeMount?.replaceChildren(errBox);
  }
}

function bindAgentRouter() {
  if (routerBound || typeof document === 'undefined' || typeof window === 'undefined') return;
  routerBound = true;
  window.__MW_AGENT_ROUTER__ = true;
  window.__MW_NAVIGATE__ = navigateAgent;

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

    const normalized = normalizeAgentPath(url.pathname);
    if (!ROUTE_LOADERS[normalized]) return;

    e.preventDefault();
    navigateAgent(`${url.pathname}${url.search}${url.hash}`, { pushState: true });
  });

  window.addEventListener('popstate', () => {
    navigateAgent(`${window.location.pathname}${window.location.search}${window.location.hash}`, {
      pushState: false
    });
  });
}

function buildShellChrome({ pageId = 'home', title = 'Dashboard', subtitle = '', breadcrumb = null } = {}) {
  const initialSession = getSession();
  const initialBranding = getCachedBranding();
  const host = document.getElementById('agent-shell') || document.getElementById('app');
  if (!host) return null;

  const visibleModules = AGENT_SIDEBAR_MODULES.filter((item) => can(item.permission, initialSession));
  let collapsed = readCollapsedState();

  const instance = {
    host,
    session: initialSession,
    branding: initialBranding,
    activeMount: null,
    activeSkeleton: null,
    activeObserver: null
  };

  function openChangePinModal() {
    const curPin = renderInput({ type: 'password', placeholder: 'Current PIN', attrs: { inputmode: 'numeric', maxlength: '6' } });
    const nextPin = renderInput({ type: 'password', placeholder: 'New 4–6 digit PIN', attrs: { inputmode: 'numeric', maxlength: '6' } });
    const errEl = document.createElement('p');
    errEl.className = 'field-error hidden';

    const form = document.createElement('form');
    form.className = 'space-y-3';
    form.append(
      renderFormField({ label: 'Current PIN', required: true, control: curPin }),
      renderFormField({ label: 'New PIN', required: true, control: nextPin }),
      errEl
    );

    const modal = openModal({
      title: 'Change Agent PIN',
      size: 'sm',
      content: form,
      footer: [
        renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
        renderButton({
          label: 'Update PIN',
          variant: 'primary',
          size: 'sm',
          onClick: async () => {
            errEl.classList.add('hidden');
            try {
              await authService.changePin({
                entityType: 'agent',
                id: instance.session.userId,
                currentPin: curPin.value,
                newPin: nextPin.value
              });
              modal.close();
              toast.success('Agent PIN updated');
            } catch (err) {
              errEl.textContent = err?.message || 'Unable to change PIN.';
              errEl.classList.remove('hidden');
            }
          }
        })
      ]
    });
  }

  const queueBtn = document.createElement('button');
  queueBtn.type = 'button';
  queueBtn.className = 'hidden h-9 px-3 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 hover:bg-amber-500/30 text-[12px] font-medium tabular-nums cursor-pointer transition-colors items-center gap-1.5';

  const handleOpenProfile = () => navigateAgent('/agent/profile.html');

  const handleLogout = async () => {
    await authService.logout();
    window.location.replace('/agent/login.html');
  };

  let topbar = null;
  const initialStatusDot = isOfflineMode() ? 'offline' : 'online';

  const sidebar = renderSidebar({
    activeModuleId: pageId,
    session: initialSession,
    branding: initialBranding,
    collapsed,
    modules: visibleModules,
    homeHref: '/agent/index.html',
    showSearch: true,
    passwordLabel: 'Change PIN',
    statusDot: initialStatusDot,
    onNavigate: (mod, event) => {
      if (mod?.route) {
        event?.preventDefault?.();
        navigateAgent(mod.route);
      }
    },
    onToggleCollapse: () => {
      collapsed = !collapsed;
      writeCollapsedState(collapsed);
      sidebar.setCollapsed(collapsed);
      syncMainOffset();
    },
    onOpenSearch: () => topbar?.openSearch(),
    onOpenProfile: handleOpenProfile,
    onOpenChangePassword: openChangePinModal,
    onLogout: handleLogout
  });

  topbar = renderTopbar({
    session: initialSession,
    branding: initialBranding,
    modules: visibleModules,
    onNavigate: (mod, event) => {
      if (mod?.route) {
        event?.preventDefault?.();
        navigateAgent(mod.route);
      }
    },
    showNotifications: true,
    notificationsHref: '',
    passwordLabel: 'Change PIN',
    statusDot: initialStatusDot,
    onOpenProfile: handleOpenProfile,
    onOpenChangePassword: openChangePinModal,
    onLogout: handleLogout,
    extraRightNodes: [queueBtn],
    onToggleMobileMenu: () => sidebar.openMobile()
  });

  const mainCol = document.createElement('div');
  const syncMainOffset = () => {
    mainCol.className = `flex-1 min-w-0 flex flex-col min-h-screen transition-all duration-150 ${
      collapsed ? 'md:pl-[68px]' : 'md:pl-[264px]'
    }`;
  };
  syncMainOffset();

  const main = document.createElement('main');
  main.className = 'flex-1';

  const container = document.createElement('div');
  container.className = 'max-w-[1440px] w-full mx-auto px-4 md:px-6 lg:px-8 py-6 space-y-6';

  const pageHeader = document.createElement('div');
  pageHeader.className = 'flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3';

  const headerLeft = document.createElement('div');
  const breadcrumbHost = document.createElement('div');
  const titleEl = document.createElement('h1');
  titleEl.className = 'page-title mt-1';
  const subtitleEl = document.createElement('p');
  subtitleEl.className = 'text-[13px] text-text-muted mt-1';

  headerLeft.append(breadcrumbHost, titleEl, subtitleEl);
  pageHeader.appendChild(headerLeft);

  function setHeader({
    title: nextTitle = 'Dashboard',
    subtitle: nextSubtitle = '',
    breadcrumb: nextBreadcrumb = null
  } = {}) {
    const crumbs = Array.isArray(nextBreadcrumb) && nextBreadcrumb.length > 0
      ? nextBreadcrumb
      : [{ label: 'Agent', href: '/agent/index.html' }, { label: nextTitle }];
    breadcrumbHost.replaceChildren(renderBreadcrumb({ items: crumbs }));
    titleEl.textContent = nextTitle;
    if (nextTitle) {
      document.title = `MonieWay — ${nextTitle}`;
    }
    subtitleEl.textContent = nextSubtitle;
    subtitleEl.classList.toggle('hidden', !nextSubtitle);
  }

  setHeader({ title, subtitle, breadcrumb });

  const pageContentHost = document.createElement('div');
  pageContentHost.id = 'agent-content';
  pageContentHost.className = 'space-y-6';

  container.append(pageHeader, pageContentHost);
  main.appendChild(container);
  mainCol.append(topbar.element, main);

  host.className = 'min-h-screen bg-bg text-text flex overflow-x-hidden';
  host.replaceChildren(sidebar.element, mainCol);

  const refreshConnectivityUi = async () => {
    const offline = isOfflineMode();
    const nextDot = offline ? 'offline' : 'online';
    topbar.setStatusDot(nextDot);
    sidebar.setStatusDot(nextDot);

    const userId = instance.session?.userId;
    if (!userId) return;
    const count = await getPendingSyncCount(userId);
    if (count > 0) {
      queueBtn.textContent = `${count} queued`;
      queueBtn.classList.remove('hidden');
      queueBtn.classList.add('inline-flex');
    } else {
      queueBtn.classList.add('hidden');
      queueBtn.classList.remove('inline-flex');
    }
  };

  queueBtn.addEventListener('click', async () => {
    if (isOfflineMode()) {
      toast.error('Switch to Online first to sync queued entries.');
      return;
    }
    try {
      const res = await syncAgentQueue(instance.session.userId);
      toast.success(`Synced ${res.syncedCount} queued ${res.syncedCount === 1 ? 'entry' : 'entries'}`);
      await refreshConnectivityUi();
    } catch (err) {
      toast.error(err?.message || 'Unable to sync queue.');
    }
  });

  instance.sidebar = sidebar;
  instance.topbar = topbar;
  instance.pageContentHost = pageContentHost;
  instance.setHeader = setHeader;
  instance.refreshConnectivityUi = refreshConnectivityUi;

  // Persistent shell listeners (registered BEFORE beginPageScope so they never clear on navigation)
  on('settings:updated', (payload) => {
    if (payload?.key === 'branding' && payload.value) {
      instance.branding = payload.value;
      instance.sidebar.updateBranding(payload.value);
      instance.topbar.updateBranding(payload.value);
    }
  });
  on('notifications:updated', () => instance.topbar.refreshNotifications());
  on('agent:offline_changed', refreshConnectivityUi);
  on('agent:queue_synced', refreshConnectivityUi);
  on('collections:created', refreshConnectivityUi);
  on('collections:synced', refreshConnectivityUi);

  bindAgentRouter();
  return instance;
}

/**
 * Shared persistent dashboard shell for every /agent page.
 * Keeps sidebar & topbar permanently mounted across module transitions with a skeleton loader.
 */
export async function initAgentShell({
  pageId = 'home',
  title = 'Dashboard',
  subtitle = '',
  breadcrumb = null,
  permission = 'agent_app.access'
} = {}) {
  registerAgentServiceWorker();
  applyTheme();

  const quickSession = requirePermission(permission, { surface: 'agent' });
  if (!quickSession) return null;

  const isFirstBoot = !shellInstance;
  if (isFirstBoot) {
    shellInstance = buildShellChrome({ pageId, title, subtitle, breadcrumb });
    if (!shellInstance) return null;
    resetPageMount(shellInstance);
  } else {
    shellInstance.sidebar.setActive(pageId);
    shellInstance.setHeader({ title, subtitle, breadcrumb });
    if (!shellInstance.activeMount) {
      resetPageMount(shellInstance);
    }
  }

  const [freshBranding, freshSession] = await Promise.all([
    isFirstBoot ? applyBranding().catch(() => shellInstance.branding) : Promise.resolve(shellInstance.branding),
    authService.getCurrentSession().catch(() => quickSession)
  ]);

  const validatedSession = requirePermission(permission, { surface: 'agent' });
  if (!validatedSession) return null;

  shellInstance.session = freshSession || validatedSession;
  if (freshBranding) {
    shellInstance.branding = freshBranding;
    shellInstance.sidebar.updateBranding(freshBranding);
    shellInstance.topbar.updateBranding(freshBranding);
  }

  const nextVisibleModules = AGENT_SIDEBAR_MODULES.filter((item) => can(item.permission, shellInstance.session));
  shellInstance.sidebar.setModules(nextVisibleModules);
  shellInstance.topbar.setModules(nextVisibleModules);
  applyPermissions(shellInstance.host, shellInstance.session);
  await shellInstance.refreshConnectivityUi();
  beginPageScope();

  return {
    contentEl: shellInstance.activeMount,
    session: shellInstance.session,
    branding: shellInstance.branding,
    sidebar: shellInstance.sidebar,
    topbar: shellInstance.topbar,
    refreshConnectivityUi: shellInstance.refreshConnectivityUi,
    refreshPermissions: () => applyPermissions(shellInstance.host, shellInstance.session)
  };
}
