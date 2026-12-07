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

const SIDEBAR_COLLAPSED_KEY = 'monieway_customer_sidebar_collapsed';

const ROUTE_LOADERS = {
  '/customer/index.html': {
    moduleId: 'overview',
    title: 'Dashboard',
    load: () => import('./index.js')
  },
  '/customer/booklet.html': {
    moduleId: 'overview',
    title: 'Booklet details',
    load: () => import('./booklet.js')
  },
  '/customer/statement.html': {
    moduleId: 'statement',
    title: 'Account statement',
    load: () => import('./statement.js')
  }
};

function normalizeCustomerPath(pathname = '') {
  if (pathname === '/customer' || pathname === '/customer/' || pathname === '/customer/index.html') {
    return '/customer/index.html';
  }
  return pathname;
}

export function buildCustomerSidebarModules(session, { showWithdrawals = null, showGrants = null } = {}) {
  const allowWithdrawals = showWithdrawals === null
    ? can('customer_portal.withdrawal.request', session)
    : Boolean(showWithdrawals);
  const allowGrants = showGrants === null
    ? can('customer_portal.grant.apply', session)
    : Boolean(showGrants);

  const modules = [
    { id: 'overview', group: 'My Savings', label: 'Dashboard', route: '/customer/index.html?tab=overview', icon: 'layout-grid' },
    { id: 'statement', group: 'My Savings', label: 'Account Statement', route: '/customer/statement.html', icon: 'file-text' }
  ];

  if (allowWithdrawals) {
    modules.push({ id: 'withdrawals', group: 'Requests', label: 'Withdrawals', route: '/customer/index.html?tab=withdrawals', icon: 'wallet' });
  }
  if (allowGrants) {
    modules.push({ id: 'grants', group: 'Requests', label: 'Grants', route: '/customer/index.html?tab=grants', icon: 'award' });
  }

  modules.push(
    { id: 'alerts', group: 'Account', label: 'Notifications', route: '/customer/index.html?tab=alerts', icon: 'bell' },
    { id: 'profile', group: 'Account', label: 'My Profile', route: '/customer/index.html?tab=profile', icon: 'user' }
  );

  return modules;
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

export async function navigateCustomer(targetUrl, { pushState = true } = {}) {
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

  const normalizedPath = normalizeCustomerPath(parsed.pathname);
  const route = ROUTE_LOADERS[normalizedPath];
  if (!route) {
    window.location.href = parsed.pathname + parsed.search + parsed.hash;
    return;
  }

  const nextRelative = `${parsed.pathname}${parsed.search}${parsed.hash}`;
  const currentRelative = `${window.location.pathname}${window.location.search}${window.location.hash}`;

  // Fast section switch when already on /customer/index.html
  if (
    normalizedPath === '/customer/index.html' &&
    normalizeCustomerPath(window.location.pathname) === '/customer/index.html' &&
    typeof shellInstance.onSelectSection === 'function'
  ) {
    const tab = parsed.searchParams.get('tab') || 'overview';
    if (pushState && nextRelative !== currentRelative) {
      window.history.pushState({ customerRoute: nextRelative }, '', nextRelative);
    }
    shellInstance.sidebar.closeMobile();
    closeTransientOverlays();
    window.scrollTo({ top: 0 });
    shellInstance.onSelectSection(tab, { syncUrl: false });
    return;
  }

  const epoch = ++navEpoch;

  clearPageScope();
  closeTransientOverlays();
  shellInstance.onSelectSection = null;
  shellInstance.sidebar.closeMobile();

  if (pushState && nextRelative !== currentRelative) {
    window.history.pushState({ customerRoute: nextRelative }, '', nextRelative);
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

function bindCustomerRouter() {
  if (routerBound || typeof document === 'undefined' || typeof window === 'undefined') return;
  routerBound = true;
  window.__MW_CUSTOMER_ROUTER__ = true;
  window.__MW_NAVIGATE__ = navigateCustomer;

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

    const normalized = normalizeCustomerPath(url.pathname);
    if (!ROUTE_LOADERS[normalized]) return;

    e.preventDefault();
    navigateCustomer(`${url.pathname}${url.search}${url.hash}`, { pushState: true });
  });

  window.addEventListener('popstate', () => {
    navigateCustomer(`${window.location.pathname}${window.location.search}${window.location.hash}`, {
      pushState: false
    });
  });
}

function buildShellChrome({ pageId = 'overview', title = 'Dashboard', subtitle = '', breadcrumb = null, onSelectSection = null, modules = null } = {}) {
  const initialSession = getSession();
  const initialBranding = getCachedBranding();
  const host = document.getElementById('customer-shell') || document.getElementById('app');
  if (!host) return null;

  const initialModules = Array.isArray(modules) ? modules : buildCustomerSidebarModules(initialSession);
  let collapsed = readCollapsedState();

  const instance = {
    host,
    session: initialSession,
    branding: initialBranding,
    onSelectSection: typeof onSelectSection === 'function' ? onSelectSection : null,
    activeMount: null,
    activeSkeleton: null,
    activeObserver: null
  };

  function openChangePinModal() {
    const curPin = renderInput({ type: 'password', placeholder: 'Current PIN', attrs: { inputmode: 'numeric', maxlength: '6' } });
    const nextPin = renderInput({ type: 'password', placeholder: '4-6 digits', attrs: { inputmode: 'numeric', maxlength: '6' } });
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
      title: 'Change portal PIN',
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
                entityType: 'customer',
                id: instance.session.userId,
                currentPin: curPin.value,
                newPin: nextPin.value
              });
              modal.close();
              toast.success('PIN updated');
            } catch (err) {
              errEl.textContent = err?.message || 'Unable to change PIN.';
              errEl.classList.remove('hidden');
            }
          }
        })
      ]
    });
  }

  const handleOpenProfile = () => {
    if (typeof instance.onSelectSection === 'function') {
      instance.onSelectSection('profile');
    } else {
      navigateCustomer('/customer/index.html?tab=profile');
    }
  };

  const handleOpenAlerts = () => {
    if (typeof instance.onSelectSection === 'function') {
      instance.onSelectSection('alerts');
    } else {
      navigateCustomer('/customer/index.html?tab=alerts');
    }
  };

  const handleLogout = async () => {
    await authService.logout();
    window.location.replace('/customer/login.html');
  };

  const handleModuleNavigate = (mod, event) => {
    if (typeof instance.onSelectSection === 'function' && mod.id !== 'statement') {
      event?.preventDefault?.();
      instance.onSelectSection(mod.id);
    } else if (mod?.route) {
      event?.preventDefault?.();
      navigateCustomer(mod.route);
    }
  };

  let topbar = null;

  const sidebar = renderSidebar({
    activeModuleId: pageId,
    session: initialSession,
    branding: initialBranding,
    collapsed,
    modules: initialModules,
    homeHref: '/customer/index.html',
    showSearch: true,
    passwordLabel: 'Change PIN',
    onNavigate: handleModuleNavigate,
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
    modules: initialModules,
    onNavigate: handleModuleNavigate,
    showNotifications: true,
    notificationsHref: '/customer/index.html?tab=alerts',
    onOpenNotifications: handleOpenAlerts,
    passwordLabel: 'Change PIN',
    onOpenProfile: handleOpenProfile,
    onOpenChangePassword: openChangePinModal,
    onLogout: handleLogout,
    onToggleMobileMenu: () => sidebar.openMobile()
  });

  const baseSetModules = sidebar.setModules;
  sidebar.setModules = (nextModules) => {
    baseSetModules(nextModules);
    topbar.setModules(nextModules);
  };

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
      : [{ label: 'Customer', href: '/customer/index.html' }, { label: nextTitle }];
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
  pageContentHost.id = 'customer-content';
  pageContentHost.className = 'space-y-6';

  container.append(pageHeader, pageContentHost);
  main.appendChild(container);
  mainCol.append(topbar.element, main);

  host.className = 'min-h-screen bg-bg text-text flex overflow-x-hidden';
  host.replaceChildren(sidebar.element, mainCol);

  instance.sidebar = sidebar;
  instance.topbar = topbar;
  instance.pageContentHost = pageContentHost;
  instance.setHeader = setHeader;
  instance.openChangePinModal = openChangePinModal;

  // Persistent shell listeners (registered BEFORE beginPageScope)
  on('settings:updated', (payload) => {
    if (payload?.key === 'branding' && payload.value) {
      instance.branding = payload.value;
      instance.sidebar.updateBranding(payload.value);
      instance.topbar.updateBranding(payload.value);
    }
  });
  on('notifications:updated', () => instance.topbar.refreshNotifications());

  bindCustomerRouter();
  return instance;
}

/**
 * Shared persistent dashboard shell for the Customer Portal (/customer).
 * Keeps sidebar & topbar permanently mounted across module transitions with a skeleton loader.
 */
export async function initCustomerShell({
  pageId = 'overview',
  title = 'Dashboard',
  subtitle = '',
  breadcrumb = null,
  permission = 'customer_portal.access',
  onSelectSection = null,
  modules = null
} = {}) {
  applyTheme();

  const quickSession = requirePermission(permission, { surface: 'customer' });
  if (!quickSession) return null;

  const isFirstBoot = !shellInstance;
  if (isFirstBoot) {
    shellInstance = buildShellChrome({ pageId, title, subtitle, breadcrumb, onSelectSection, modules });
    if (!shellInstance) return null;
    resetPageMount(shellInstance);
  } else {
    shellInstance.onSelectSection = typeof onSelectSection === 'function' ? onSelectSection : null;
    if (Array.isArray(modules)) {
      shellInstance.sidebar.setModules(modules);
    }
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

  const validatedSession = requirePermission(permission, { surface: 'customer' });
  if (!validatedSession) return null;

  shellInstance.session = freshSession || validatedSession;
  if (freshBranding) {
    shellInstance.branding = freshBranding;
    shellInstance.sidebar.updateBranding(freshBranding);
    shellInstance.topbar.updateBranding(freshBranding);
  }

  applyPermissions(shellInstance.host, shellInstance.session);
  beginPageScope();

  return {
    contentEl: shellInstance.activeMount,
    session: shellInstance.session,
    branding: shellInstance.branding,
    sidebar: shellInstance.sidebar,
    topbar: shellInstance.topbar,
    setHeader: shellInstance.setHeader,
    setActiveNav: (id) => shellInstance.sidebar.setActive(id),
    openChangePinModal: shellInstance.openChangePinModal
  };
}
