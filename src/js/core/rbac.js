import { clearSession, getEffectivePermissions, getLoginRouteForSurface, getSession, requireAuth } from './session.js';

/**
 * Complete MonieWay permission catalogue grouped by module.
 * Format: module.resource.action (or module.action when resource === module).
 */
export const PERMISSION_CATALOGUE = [
  {
    module: 'dashboard',
    label: 'Dashboard',
    permissions: [
      { key: 'dashboard.view', label: 'View dashboard' },
      { key: 'dashboard.portfolio.view', label: 'View savings portfolio metrics' },
      { key: 'dashboard.company.view', label: 'View company overview metrics' }
    ]
  },
  {
    module: 'customers',
    label: 'Customers',
    permissions: [
      { key: 'customers.view', label: 'View customers' },
      { key: 'customers.create', label: 'Create and onboard customers' },
      { key: 'customers.edit', label: 'Edit customer profiles' },
      { key: 'customers.reassign', label: 'Reassign customer agent' },
      { key: 'customers.deactivate', label: 'Activate or deactivate customers' },
      { key: 'customers.pin.reset', label: 'Reset customer PIN' }
    ]
  },
  {
    module: 'accounts',
    label: 'Accounts',
    permissions: [
      { key: 'accounts.view', label: 'View customer accounts and balances' }
    ]
  },
  {
    module: 'booklets',
    label: 'Booklets & Batches',
    permissions: [
      { key: 'booklets.view', label: 'View booklets and inventory batches' },
      { key: 'booklets.batch.create', label: 'Generate new booklet batches' },
      { key: 'booklets.batch.assign', label: 'Assign booklet batches to agents' },
      { key: 'booklets.assign', label: 'Assign booklets to customer accounts' },
      { key: 'booklets.qr.print', label: 'Generate and print QR sheets' }
    ]
  },
  {
    module: 'agents',
    label: 'Agents',
    permissions: [
      { key: 'agents.view', label: 'View agents and daily targets' },
      { key: 'agents.create', label: 'Create new agents' },
      { key: 'agents.edit', label: 'Edit agent targets and commission overrides' },
      { key: 'agents.pin.reset', label: 'Reset agent PIN' }
    ]
  },
  {
    module: 'collections',
    label: 'Collections',
    permissions: [
      { key: 'collections.view', label: 'View collections ledger' },
      { key: 'collections.create', label: 'Record cash collections' },
      { key: 'collections.adjust.request', label: 'Request collection edit or reversal' },
      { key: 'collections.reverse.approve', label: 'Approve or decline collection adjustments' }
    ]
  },
  {
    module: 'reconciliation',
    label: 'Reconciliation',
    permissions: [
      { key: 'reconciliation.view', label: 'View daily reconciliation board' },
      { key: 'reconciliation.deposit.record', label: 'Record bank deposits' },
      { key: 'reconciliation.resolve', label: 'Resolve deposit variances' },
      { key: 'reconciliation.lock', label: 'Lock or reopen reconciliation day' }
    ]
  },
  {
    module: 'withdrawals',
    label: 'Withdrawals',
    permissions: [
      { key: 'withdrawals.view', label: 'View withdrawal requests' },
      { key: 'withdrawals.create', label: 'Create withdrawal requests' },
      { key: 'withdrawals.approve', label: 'Approve or decline withdrawals' },
      { key: 'withdrawals.payout', label: 'Record withdrawal payouts' }
    ]
  },
  {
    module: 'grants',
    label: 'Grants',
    permissions: [
      { key: 'grants.view', label: 'View grant pool, eligibility and applications' },
      { key: 'grants.decide', label: 'Approve or decline grant applications' },
      { key: 'grants.disburse', label: 'Record grant disbursements' }
    ]
  },
  {
    module: 'reports',
    label: 'Reports',
    permissions: [
      { key: 'reports.view', label: 'Access Reports workspace' },
      { key: 'reports.export', label: 'Export reports as CSV or print' },
      { key: 'reports.daily_collections.view', label: 'Report: Daily collection summary' },
      { key: 'reports.agent_performance.view', label: 'Report: Agent performance' },
      { key: 'reports.package_term.view', label: 'Report: Collections by package and term' },
      { key: 'reports.deposits_variances.view', label: 'Report: Deposits and variances' },
      { key: 'reports.savings_portfolio.view', label: 'Report: Savings portfolio and balances' },
      { key: 'reports.upcoming_maturities.view', label: 'Report: Upcoming maturities' },
      { key: 'reports.interest_liability.view', label: 'Report: Interest liability estimate' },
      { key: 'reports.withdrawals.view', label: 'Report: Withdrawals and forfeited interest' },
      { key: 'reports.commission_statement.view', label: 'Report: Commission statement per agent' },
      { key: 'reports.grant_pool.view', label: 'Report: Grant pool and awards' },
      { key: 'reports.customer_growth.view', label: 'Report: Customer growth' }
    ]
  },
  {
    module: 'notifications',
    label: 'Notifications & Issues',
    permissions: [
      { key: 'notifications.view', label: 'View notifications' },
      { key: 'issues.view', label: 'View operational issues' },
      { key: 'issues.manage', label: 'Create, update and resolve issues' }
    ]
  },
  {
    module: 'audit',
    label: 'Audit Log',
    permissions: [
      { key: 'audit.view', label: 'View immutable audit trail' }
    ]
  },
  {
    module: 'settings',
    label: 'Settings',
    permissions: [
      { key: 'settings.view', label: 'Access Settings control centre' },
      { key: 'settings.general.view', label: 'View general company settings' },
      { key: 'settings.general.edit', label: 'Edit general company settings' },
      { key: 'settings.branding.view', label: 'View branding settings' },
      { key: 'settings.branding.edit', label: 'Edit branding and accent colour' },
      { key: 'settings.labels.view', label: 'View configurable labels and wording' },
      { key: 'settings.labels.edit', label: 'Edit configurable labels and wording' },
      { key: 'settings.rates.view', label: 'View savings terms, packages and interest matrix' },
      { key: 'settings.rates.edit', label: 'Edit savings terms, packages and interest matrix' },
      { key: 'settings.rules.view', label: 'View collection, withdrawal and continuity rules' },
      { key: 'settings.rules.edit', label: 'Edit collection, withdrawal and continuity rules' },
      { key: 'settings.commission.view', label: 'View agent commission rules' },
      { key: 'settings.commission.edit', label: 'Edit agent commission rules' },
      { key: 'settings.grants.view', label: 'View grant policy settings' },
      { key: 'settings.grants.edit', label: 'Edit grant policy and application fields' },
      { key: 'settings.roles.view', label: 'View roles and permission matrices' },
      { key: 'settings.roles.manage', label: 'Manage roles and permission matrices' },
      { key: 'settings.staff.view', label: 'View staff user accounts' },
      { key: 'settings.staff.manage', label: 'Full staff management access' },
      { key: 'settings.staff.create', label: 'Create new staff accounts' },
      { key: 'settings.staff.edit', label: 'Edit staff details and assign roles' },
      { key: 'settings.staff.password.reset', label: 'Reset staff passwords' },
      { key: 'settings.staff.suspend', label: 'Suspend or lift suspension on staff' },
      { key: 'settings.staff.sessions.revoke', label: 'Force sign out staff sessions' },
      { key: 'settings.staff.deactivate', label: 'Deactivate or activate staff accounts' },
      { key: 'settings.staff.delete', label: 'Delete staff accounts' }
    ]
  },
  {
    module: 'agent_app',
    label: 'Agent PWA',
    permissions: [
      { key: 'agent_app.access', label: 'Access Agent PWA' },
      { key: 'agent_app.onboard', label: 'Onboard new customers from Agent PWA' },
      { key: 'agent_app.adjust.request', label: 'Submit collection edit or reversal requests' },
      { key: 'agent_app.earnings.view', label: 'View own commission earnings in Agent PWA' },
      { key: 'agent_app.others_totals.view', label: "View other agents' totals" }
    ]
  },
  {
    module: 'customer_portal',
    label: 'Customer Portal',
    permissions: [
      { key: 'customer_portal.access', label: 'Access Customer Portal' },
      { key: 'customer_portal.interest.view', label: 'View projected interest in Customer Portal' },
      { key: 'customer_portal.withdrawal.request', label: 'Request withdrawals in Customer Portal' },
      { key: 'customer_portal.grant.apply', label: 'Apply for Grants in Customer Portal' }
    ]
  }
];

/**
 * Flatten the grouped permission catalogue for seeding and matrices.
 */
export function flattenPermissions() {
  const flat = [];
  for (const group of PERMISSION_CATALOGUE) {
    for (const perm of group.permissions) {
      flat.push({
        key: perm.key,
        module: group.module,
        moduleLabel: group.label,
        action: perm.key.split('.').slice(1).join('.'),
        label: perm.label
      });
    }
  }
  return flat;
}

/**
 * Admin module registry driving sidebar navigation and route metadata.
 * Permissions are checked purely via can(); role names are never inspected.
 */
export const ADMIN_MODULES = [
  {
    id: 'dashboard',
    group: 'Platform',
    label: 'Dashboard',
    route: '/admin/dashboard.html',
    icon: 'layout-grid',
    permission: 'dashboard.view',
    children: []
  },
  {
    id: 'customers',
    group: 'Platform',
    label: 'Customers',
    route: '/admin/customers/index.html',
    icon: 'users',
    permission: 'customers.view',
    children: [
      { id: 'customers-list', label: 'All customers', route: '/admin/customers/index.html', permission: 'customers.view' },
      { id: 'customers-new', label: 'New customer', route: '/admin/customers/new.html', permission: 'customers.create' }
    ]
  },
  {
    id: 'booklets',
    group: 'Platform',
    label: 'Accounts & Booklets',
    route: '/admin/booklets/index.html',
    icon: 'book-open',
    permission: 'booklets.view',
    children: [
      { id: 'booklets-inventory', label: 'Booklet inventory', route: '/admin/booklets/index.html', permission: 'booklets.view' },
      { id: 'booklets-batches', label: 'Batches & stock', route: '/admin/booklets/batches.html', permission: 'booklets.view' },
      { id: 'booklets-print', label: 'Print QR sheet', route: '/admin/booklets/print.html', permission: 'booklets.qr.print' }
    ]
  },
  {
    id: 'agents',
    group: 'Platform',
    label: 'Agents',
    route: '/admin/agents/index.html',
    icon: 'user',
    permission: 'agents.view',
    children: [
      { id: 'agents-list', label: 'All agents', route: '/admin/agents/index.html', permission: 'agents.view' }
    ]
  },
  {
    id: 'collections',
    group: 'Operations',
    label: 'Collections',
    route: '/admin/collections.html',
    icon: 'wallet',
    permission: 'collections.view',
    children: [
      { id: 'collections-ledger', label: 'Collections ledger', route: '/admin/collections.html', permission: 'collections.view' },
      { id: 'collections-adjustments', label: 'Adjustments queue', route: '/admin/collections.html?tab=adjustments', permission: 'collections.reverse.approve' }
    ]
  },
  {
    id: 'reconciliation',
    group: 'Operations',
    label: 'Reconciliation',
    route: '/admin/reconciliation.html',
    icon: 'scale',
    permission: 'reconciliation.view',
    children: []
  },
  {
    id: 'withdrawals',
    group: 'Operations',
    label: 'Withdrawals',
    route: '/admin/withdrawals.html',
    icon: 'arrow-up-right',
    permission: 'withdrawals.view',
    children: []
  },
  {
    id: 'grants',
    group: 'Operations',
    label: 'Grants',
    route: '/admin/grants.html',
    icon: 'award',
    permission: 'grants.view',
    children: []
  },
  {
    id: 'reports',
    group: 'System',
    label: 'Reports',
    route: '/admin/reports.html',
    icon: 'bar-chart-2',
    permission: 'reports.view',
    children: []
  },
  {
    id: 'notifications',
    group: 'System',
    label: 'Notifications',
    route: '/admin/notifications.html',
    icon: 'bell',
    permission: 'notifications.view',
    children: []
  },
  {
    id: 'issues',
    group: 'System',
    label: 'Issues',
    route: '/admin/issues.html',
    icon: 'alert-circle',
    permission: 'issues.view',
    children: []
  },
  {
    id: 'audit',
    group: 'System',
    label: 'Audit Log',
    route: '/admin/audit.html',
    icon: 'shield',
    permission: 'audit.view',
    children: []
  },
  {
    id: 'settings',
    group: 'System',
    label: 'Settings',
    route: '/admin/settings.html',
    icon: 'settings',
    permission: [
      'settings.view',
      'settings.general.view',
      'settings.branding.view',
      'settings.labels.view',
      'settings.rates.view',
      'settings.rules.view',
      'settings.commission.view',
      'settings.grants.view',
      'settings.roles.view',
      'settings.staff.view',
      'settings.staff.manage',
      'settings.staff.create',
      'settings.staff.edit',
      'settings.staff.password.reset',
      'settings.staff.suspend',
      'settings.staff.sessions.revoke',
      'settings.staff.deactivate',
      'settings.staff.delete'
    ],
    children: [
      { id: 'settings-general', label: 'General & Branding', route: '/admin/settings.html?section=general', permission: 'settings.general.view' },
      { id: 'settings-rates', label: 'Terms & Packages', route: '/admin/settings.html?section=rates', permission: 'settings.rates.view' },
      { id: 'settings-roles', label: 'Roles & Permissions', route: '/admin/settings.html?section=roles', permission: 'settings.roles.view' },
      { id: 'settings-staff', label: 'Staff Users', route: '/admin/settings.html?section=staff', permission: 'settings.staff.view' }
    ]
  }
];

/**
 * Evaluate whether a permission list satisfies a required permission string.
 * Supports '*' and dot-prefix wildcards such as 'customers.*' or 'collections.reverse.*'.
 */
export function hasPermission(grantedPermissions = [], requiredPermission = '') {
  if (!requiredPermission) return true;
  if (!Array.isArray(grantedPermissions) || grantedPermissions.length === 0) return false;

  for (const granted of grantedPermissions) {
    if (granted === '*') return true;
    if (granted === requiredPermission) return true;
    if (granted.endsWith('.*')) {
      const prefix = granted.slice(0, -1); // keep trailing dot e.g. 'customers.'
      if (requiredPermission.startsWith(prefix)) return true;
    }
  }
  return false;
}

/**
 * Check if the current session (or provided session) holds a permission (or any in an array).
 */
export function can(permission, session = getSession()) {
  if (!permission) return true;
  if (!session) return false;
  if (Array.isArray(permission)) {
    return canAny(permission, session);
  }
  return hasPermission(getEffectivePermissions(session), permission);
}

/**
 * True if the session holds at least one of the listed permissions.
 */
export function canAny(permissions = [], session = getSession()) {
  if (!Array.isArray(permissions) || permissions.length === 0) return true;
  if (!session) return false;
  const effective = getEffectivePermissions(session);
  return permissions.some((p) => hasPermission(effective, p));
}

/**
 * True if the session holds every listed permission.
 */
export function canAll(permissions = [], session = getSession()) {
  if (!Array.isArray(permissions) || permissions.length === 0) return true;
  if (!session) return false;
  const effective = getEffectivePermissions(session);
  return permissions.every((p) => hasPermission(effective, p));
}

/**
 * Generate the filtered Admin module list for the sidebar from ADMIN_MODULES.
 */
export function getVisibleAdminModules(session = getSession()) {
  if (!session) return [];
  return ADMIN_MODULES
    .filter((mod) => can(mod.permission, session))
    .map((mod) => ({
      ...mod,
      children: (mod.children || []).filter((child) => can(child.permission, session))
    }));
}

/**
 * Hide or disable any element inside rootElement carrying [data-can="permission"].
 * Use data-can-mode="disable" to disable instead of hiding.
 */
export function applyPermissions(rootElement = typeof document !== 'undefined' ? document : null, session = getSession()) {
  if (!rootElement || typeof rootElement.querySelectorAll !== 'function') return;
  const nodes = rootElement.querySelectorAll('[data-can]');

  for (const el of nodes) {
    const required = el.getAttribute('data-can');
    if (!required) continue;
    const mode = el.getAttribute('data-can-mode') || 'hide';
    const allowed = can(required, session);

    if (mode === 'disable') {
      el.disabled = !allowed;
      if (!allowed) {
        el.setAttribute('aria-disabled', 'true');
        el.classList?.add('opacity-50', 'pointer-events-none');
      } else {
        el.removeAttribute('aria-disabled');
        el.classList?.remove('opacity-50', 'pointer-events-none');
      }
    } else {
      el.hidden = !allowed;
      if (!allowed) {
        el.classList?.add('hidden');
      } else {
        el.classList?.remove('hidden');
      }
    }
  }
}

function defaultRedirect(url) {
  if (typeof window !== 'undefined' && window.location) {
    window.location.replace(url);
  }
}

/**
 * Route guard enforcing authentication, surface match, and required permission.
 * Redirects to /no-access.html if the user lacks the required permission.
 */
export function requirePermission(permission, { surface = 'admin', redirect = defaultRedirect } = {}) {
  const session = requireAuth({ surface, redirect });
  if (!session) return null;

  if (permission && !can(permission, session)) {
    clearSession();
    redirect(getLoginRouteForSurface(surface));
    return null;
  }

  return session;
}
