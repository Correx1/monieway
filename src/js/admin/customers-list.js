import { initAdminShell } from './shell.js';
import { confirmDialog, createDataTable, renderButton, renderStatCard } from '../components/index.js';
import { formatMoney, formatPhone } from '../core/format.js';
import { can } from '../core/rbac.js';
import { toast } from '../core/ui.js';
import { agentsService, customersService, settingsService } from '../services/index.js';
import { openReassignAgentModal } from './customer-modals.js';

function navigateTo(url) {
  if (typeof window.__MW_NAVIGATE__ === 'function') {
    window.__MW_NAVIGATE__(url);
  } else {
    window.location.href = url;
  }
}

function getInitials(name = '') {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CU';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const AVATAR_TONES = [
  'bg-emerald-50 text-emerald-700 border-emerald-200',
  'bg-sky-50 text-sky-700 border-sky-200',
  'bg-amber-50 text-amber-700 border-amber-200',
  'bg-violet-50 text-violet-700 border-violet-200'
];

function getToneForId(id = '') {
  let hash = 0;
  const s = String(id || '');
  for (let i = 0; i < s.length; i += 1) {
    hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

function renderCustomerAvatar(row) {
  const makeInitials = () => {
    const circle = document.createElement('div');
    circle.className = `w-9 h-9 rounded-full border text-[12px] font-semibold flex items-center justify-center shrink-0 select-none ${getToneForId(row.id)}`;
    circle.textContent = getInitials(row.name);
    circle.setAttribute('aria-hidden', 'true');
    return circle;
  };
  if (row.photoUrl) {
    const img = document.createElement('img');
    img.src = row.photoUrl;
    img.alt = row.name || 'Customer';
    img.className = 'w-9 h-9 rounded-full object-cover border border-border bg-surface-muted shrink-0';
    img.addEventListener('error', () => img.replaceWith(makeInitials()));
    return img;
  }
  return makeInitials();
}

async function initCustomersList() {
  const newCustomerBtn = renderButton({
    label: 'New customer',
    variant: 'primary',
    size: 'sm',
    icon: 'plus',
    attrs: { 'data-can': 'customers.create' },
    onClick: () => navigateTo('/admin/customers/new.html')
  });

  const shell = await initAdminShell({
    pageId: 'customers',
    title: 'Customers',
    subtitle: 'Manage onboarded savers, assigned agents and booklets',
    breadcrumb: [{ label: 'Admin', href: '/admin/dashboard.html' }, { label: 'Customers' }],
    permission: 'customers.view',
    primaryAction: newCustomerBtn
  });

  if (!shell) return;

  const [agentsRes, packages, labels] = await Promise.all([
    agentsService.list({ pageSize: Infinity }),
    settingsService.getGroup('packages'),
    settingsService.getGroup('labels')
  ]);

  const agents = agentsRes.items || [];
  const bookletLabel = labels.booklet || 'Booklet';
  const agentLabel = labels.agent || 'Agent';

  const statsGrid = document.createElement('div');
  statsGrid.className = 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4';
  shell.contentEl.appendChild(statsGrid);

  let tableApi = null;

  async function refreshStats() {
    try {
      const res = await customersService.list({ page: 1, pageSize: 1000 });
      const items = res?.items || [];
      const total = items.length;
      const activeCount = items.filter((c) => c.status === 'active').length;
      const inactiveCount = total - activeCount;
      const totalBooklets = items.reduce((s, c) => s + Number(c.bookletCount || 0), 0);
      const totalSavings = items.reduce((s, c) => s + Number(c.totalBalance || 0), 0);

      statsGrid.replaceChildren(
        renderStatCard({
          label: 'Total customers',
          value: total,
          subtext: 'Onboarded savers',
          icon: 'users'
        }),
        renderStatCard({
          label: 'Active customers',
          value: activeCount,
          subtext: `${inactiveCount} inactive`,
          icon: 'check-circle-2'
        }),
        renderStatCard({
          label: `Assigned ${bookletLabel.toLowerCase()}s`,
          value: totalBooklets,
          subtext: 'Active & historical plans',
          icon: 'book-open'
        }),
        renderStatCard({
          label: 'Total savings',
          value: formatMoney(totalSavings),
          subtext: 'Combined customer balances',
          icon: 'wallet'
        })
      );
    } catch {
      // Keep existing stats if refresh fails
    }
  }

  function reloadAll() {
    refreshStats();
    tableApi?.reload();
  }

  tableApi = createDataTable({
    pageSize: 15,
    searchPlaceholder: `Search name, phone or ${bookletLabel.toLowerCase()} ID...`,
    initialSort: { sortBy: 'createdAt', sortDir: 'desc' },
    filters: [
      {
        key: 'agentId',
        label: agentLabel,
        options: agents.map((a) => ({ value: a.id, label: a.name }))
      },
      {
        key: 'status',
        label: 'Status',
        options: [
          { value: 'active', label: 'Active' },
          { value: 'inactive', label: 'Inactive' }
        ]
      },
      {
        key: 'packageId',
        label: 'Package',
        options: (packages || []).map((p) => ({ value: p.id, label: p.name }))
      }
    ],
    columns: [
      {
        key: 'name',
        label: 'Customer',
        sortable: true,
        render: (v, row) => {
          const box = document.createElement('div');
          box.className = 'flex items-center gap-3 min-w-0';
          box.appendChild(renderCustomerAvatar(row));

          const txt = document.createElement('div');
          txt.className = 'min-w-0';

          const nameEl = document.createElement('div');
          nameEl.className = 'font-medium text-text truncate';
          nameEl.textContent = v || '—';

          const subEl = document.createElement('div');
          subEl.className = 'text-[12px] text-text-muted tabular-nums truncate';
          subEl.textContent = `${formatPhone(row.phone)} · ${row.id}`;

          txt.append(nameEl, subEl);
          box.appendChild(txt);
          return box;
        }
      },
      { key: 'agentName', label: agentLabel, sortable: true },
      {
        key: 'bookletCount',
        label: `${bookletLabel}s`,
        type: 'number',
        sortable: true,
        render: (v) => {
          const count = Number(v || 0);
          const pill = document.createElement('span');
          pill.className = 'mw-badge mw-badge-neutral tabular-nums';
          pill.textContent = `${count} ${bookletLabel.toLowerCase()}${count === 1 ? '' : 's'}`;
          return pill;
        }
      },
      { key: 'totalBalance', label: 'Total balance', type: 'money', sortable: true },
      {
        key: 'status',
        label: 'Status',
        sortable: true,
        render: (v) => (v === 'active' ? 'Active' : 'Inactive')
      },
      { key: 'createdAt', label: 'Created', type: 'date', sortable: true }
    ],
    selectable: true,
    can: (perm) => can(perm, shell.session),
    bulkActions: [
      {
        label: `Reassign ${agentLabel.toLowerCase()}`,
        permission: 'customers.reassign',
        onClick: (ids) => {
          openReassignAgentModal({
            customerIds: ids,
            agents,
            onSaved: () => {
              tableApi.clearSelection();
              reloadAll();
            }
          });
        }
      }
    ],
    rowActions: [
      {
        label: 'View details',
        icon: 'eye',
        permission: 'customers.view',
        onClick: (row) => navigateTo(`/admin/customers/detail.html?id=${encodeURIComponent(row.id)}`)
      },
      {
        label: 'Edit profile',
        icon: 'pencil',
        permission: 'customers.edit',
        onClick: (row) => navigateTo(`/admin/customers/detail.html?id=${encodeURIComponent(row.id)}&edit=1`)
      },
      {
        label: `Reassign ${agentLabel.toLowerCase()}`,
        icon: 'refresh-cw',
        permission: 'customers.reassign',
        onClick: (row) => {
          openReassignAgentModal({
            customerIds: [row.id],
            currentAgentId: row.agentId,
            customerName: row.name,
            agents,
            onSaved: () => reloadAll()
          });
        }
      },
      {
        label: 'Set inactive',
        icon: 'sliders-horizontal',
        danger: false,
        permission: 'customers.deactivate',
        hidden: (row) => row.status !== 'active',
        onClick: async (row) => {
          const ok = await confirmDialog({
            title: 'Set customer status to Inactive?',
            message: `${row.name}'s savings history and booklets remain intact. They will be paused from collections and portal login until set active again.`,
            confirmLabel: 'Set inactive',
            danger: false
          });
          if (!ok) return;
          await customersService.setStatus(row.id, 'inactive');
          toast.success('Customer status set to Inactive');
          reloadAll();
        }
      },
      {
        label: 'Set active',
        icon: 'check-circle-2',
        permission: 'customers.deactivate',
        hidden: (row) => row.status === 'active',
        onClick: async (row) => {
          await customersService.setStatus(row.id, 'active');
          toast.success('Customer status set to Active');
          reloadAll();
        }
      }
    ],
    onRowClick: (row) => navigateTo(`/admin/customers/detail.html?id=${encodeURIComponent(row.id)}`),
    exportFilename: 'monieway-customers.csv',
    emptyTitle: 'No customers found',
    emptyMessage: 'Adjust your search or filters, or onboard a new customer.',
    fetchData: (params) => customersService.list(params)
  });

  await refreshStats();
  shell.contentEl.appendChild(tableApi.element);
  shell.refreshPermissions();
}

export const initPage = initCustomersList;
if (!window.__MW_ADMIN_ROUTER__) initCustomersList();
