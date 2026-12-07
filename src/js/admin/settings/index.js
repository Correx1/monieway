import { initAdminShell } from '../shell.js';
import { renderEmptyState, renderErrorState, renderIcon, renderSelect, renderSkeleton } from '../../components/index.js';
import { can } from '../../core/rbac.js';
import { renderGeneralSettings } from './general.js';
import { renderBrandingSettings } from './branding.js';
import { renderLabelsSettings } from './labels.js';
import { renderRatesSettings } from './rates.js';
import { renderRulesSettings } from './rules.js';
import { renderCommissionSettings } from './commission.js';
import { renderGrantsSettings } from './grants.js';
import { renderRolesSettings } from './roles.js';
import { renderStaffSettings } from './staff.js';

const SETTINGS_SECTIONS = [
  {
    id: 'general',
    label: 'General',
    icon: 'settings',
    viewPerm: ['settings.general.view', 'settings.general.edit', 'settings.view'],
    render: ({ session }) => renderGeneralSettings({ session })
  },
  {
    id: 'branding',
    label: 'Branding',
    icon: 'pencil',
    viewPerm: ['settings.branding.view', 'settings.branding.edit', 'settings.view'],
    render: ({ session }) => renderBrandingSettings({ session })
  },
  {
    id: 'labels',
    label: 'Labels & wording',
    icon: 'file-text',
    viewPerm: ['settings.labels.view', 'settings.labels.edit', 'settings.general.edit', 'settings.view'],
    render: ({ session }) => renderLabelsSettings({ session })
  },
  {
    id: 'rates',
    label: 'Terms & packages',
    icon: 'calendar',
    viewPerm: ['settings.rates.view', 'settings.rates.edit'],
    render: ({ session }) => renderRatesSettings({ session })
  },
  {
    id: 'rules',
    label: 'Operational rules',
    icon: 'sliders-horizontal',
    viewPerm: ['settings.rules.view', 'settings.rules.edit'],
    render: ({ session }) => renderRulesSettings({ session })
  },
  {
    id: 'commission',
    label: 'Commission',
    icon: 'wallet',
    viewPerm: ['settings.commission.view', 'settings.commission.edit'],
    render: ({ session }) => renderCommissionSettings({ session })
  },
  {
    id: 'grants',
    label: 'Grant policy',
    icon: 'award',
    viewPerm: ['settings.grants.view', 'settings.grants.edit'],
    render: ({ session }) => renderGrantsSettings({ session })
  },
  {
    id: 'roles',
    label: 'Roles & permissions',
    icon: 'shield',
    viewPerm: ['settings.roles.view', 'settings.roles.manage'],
    render: ({ session }) => renderRolesSettings({ session })
  },
  {
    id: 'staff',
    label: 'Staff users',
    icon: 'users',
    viewPerm: [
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
    render: ({ session }) => renderStaffSettings({ session })
  }
];

async function initSettingsPage() {
  const shell = await initAdminShell({
    pageId: 'settings',
    title: 'Settings',
    subtitle: 'Central control centre for company details, branding, wording and system rules',
    breadcrumb: [{ label: 'Admin', href: '/admin/dashboard.html' }, { label: 'Settings' }],
    permission: [
      'settings.view',
      'settings.general.view',
      'settings.general.edit',
      'settings.branding.view',
      'settings.branding.edit',
      'settings.labels.view',
      'settings.labels.edit',
      'settings.rates.view',
      'settings.rates.edit',
      'settings.rules.view',
      'settings.rules.edit',
      'settings.commission.view',
      'settings.commission.edit',
      'settings.grants.view',
      'settings.grants.edit',
      'settings.roles.view',
      'settings.roles.manage',
      'settings.staff.view',
      'settings.staff.manage',
      'settings.staff.create',
      'settings.staff.edit',
      'settings.staff.password.reset',
      'settings.staff.suspend',
      'settings.staff.sessions.revoke',
      'settings.staff.deactivate',
      'settings.staff.delete'
    ]
  });

  if (!shell) return;

  const visibleSections = SETTINGS_SECTIONS.filter((s) => can(s.viewPerm, shell.session));
  if (visibleSections.length === 0) {
    shell.contentEl.replaceChildren(renderEmptyState({
      title: 'No settings sections available',
      message: 'Your current role does not have permission to view any settings group.'
    }));
    return;
  }

  const params = new URLSearchParams(window.location.search);
  const requested = params.get('section') || params.get('group');
  let activeSection = visibleSections.find((s) => s.id === requested) || visibleSections[0];

  const layout = document.createElement('div');
  layout.className = 'grid grid-cols-1 lg:grid-cols-[256px_1fr] gap-6 items-start';

  const navCol = document.createElement('div');
  navCol.className = 'lg:sticky lg:top-[96px]';
  const mainCol = document.createElement('div');
  mainCol.className = 'min-w-0';

  layout.append(navCol, mainCol);
  shell.contentEl.appendChild(layout);

  function renderNav() {
    navCol.innerHTML = '';

    // Mobile selector
    const mobileWrap = document.createElement('div');
    mobileWrap.className = 'lg:hidden';
    mobileWrap.appendChild(renderSelect({
      value: activeSection.id,
      options: visibleSections.map((s) => ({ value: s.id, label: s.label })),
      onChange: (val) => selectSection(val)
    }));
    navCol.appendChild(mobileWrap);

    // Desktop sub-navigation
    const card = document.createElement('nav');
    card.setAttribute('aria-label', 'Settings sections');
    card.className = 'hidden lg:block card p-2 space-y-1 lg:max-h-[calc(100vh-116px)] lg:overflow-y-auto';

    for (const sec of visibleSections) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isSelected = sec.id === activeSection.id;
      btn.className = [
        'w-full flex items-center gap-2.5 text-left px-3 py-2 rounded-lg text-[13px] transition-colors cursor-pointer',
        isSelected
          ? 'bg-surface-muted text-accent font-medium'
          : 'text-text hover:bg-surface-muted'
      ].join(' ');
      if (sec.icon) {
        btn.appendChild(renderIcon(sec.icon, {
          size: 15,
          strokeWidth: 1.75,
          className: isSelected ? 'text-accent' : 'text-text-muted'
        }));
      }
      const labelEl = document.createElement('span');
      labelEl.className = 'truncate';
      labelEl.textContent = sec.label;
      btn.appendChild(labelEl);
      btn.addEventListener('click', () => selectSection(sec.id));
      card.appendChild(btn);
    }

    navCol.appendChild(card);
  }

  function selectSection(sectionId) {
    const found = visibleSections.find((s) => s.id === sectionId);
    if (!found || found.id === activeSection.id) return;
    activeSection = found;
    const url = new URL(window.location.href);
    url.searchParams.set('section', activeSection.id);
    url.searchParams.delete('group');
    window.history.replaceState({}, '', url);
    renderNav();
    renderBody();
  }

  async function renderBody() {
    mainCol.replaceChildren(renderSkeleton({ variant: 'card', rows: 5 }));
    try {
      const node = await activeSection.render({ session: shell.session });
      mainCol.replaceChildren(node);
    } catch (err) {
      mainCol.replaceChildren(renderErrorState({
        title: `Unable to load ${activeSection.label.toLowerCase()}`,
        message: err?.message || 'An unexpected error occurred.',
        onRetry: renderBody
      }));
    }
  }

  renderNav();
  await renderBody();
}

export const initPage = initSettingsPage;
if (!window.__MW_ADMIN_ROUTER__) initSettingsPage();
