import { initAdminShell } from './shell.js';
import { confirmDialog, createDataTable, renderButton, renderStatCard } from '../components/index.js';
import { formatMoney } from '../core/format.js';
import { can } from '../core/rbac.js';
import { toast } from '../core/ui.js';
import { agentsService, settingsService } from '../services/index.js';
import { openAgentFormModal, openBulkReassignFromAgentModal, openSetTargetModal } from './agent-modals.js';

const DEPOSIT_STATUS_LABELS = {
  matched: 'Matched',
  shortfall: 'Shortfall',
  excess: 'Excess',
  pending: 'Pending'
};

const AVATAR_TONES = [
  'bg-emerald-50 text-emerald-700 border-emerald-200',
  'bg-sky-50 text-sky-700 border-sky-200',
  'bg-amber-50 text-amber-700 border-amber-200',
  'bg-violet-50 text-violet-700 border-violet-200'
];

function navigateTo(url) {
  if (typeof window.__MW_NAVIGATE__ === 'function') {
    window.__MW_NAVIGATE__(url);
  } else {
    window.location.href = url;
  }
}

function getInitials(name = '') {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getToneForId(id = '') {
  let hash = 0;
  const s = String(id || '');
  for (let i = 0; i < s.length; i += 1) {
    hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

async function initAgentsList() {
  const addAgentBtn = renderButton({
    label: 'Add agent',
    variant: 'primary',
    size: 'sm',
    icon: 'plus',
    attrs: { 'data-can': 'agents.create' }
  });

  const shell = await initAdminShell({
    pageId: 'agents',
    title: 'Agents',
    subtitle: 'Field collection targets, booklet stock, deposits and commissions',
    breadcrumb: [{ label: 'Admin', href: '/admin/dashboard.html' }, { label: 'Agents' }],
    permission: 'agents.view',
    primaryAction: addAgentBtn
  });

  if (!shell) return;

  const labels = await settingsService.getGroup('labels');
  const agentLabel = labels.agent || 'Agent';
  const bookletLabel = labels.booklet || 'Booklet';

  const statsGrid = document.createElement('div');
  statsGrid.className = 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4';
  shell.contentEl.appendChild(statsGrid);

  let tableApi = null;
  let allAgentsCache = [];

  function renderStatsFromList(items = []) {
    const total = items.length;
    const activeCount = items.filter((a) => a.status === 'active').length;
    const inactiveCount = total - activeCount;
    const todayTotal = items.reduce((s, a) => s + Number(a.todayCollected || 0), 0);
    const totalTarget = items.reduce((s, a) => s + Number(a.dailyTarget || 0), 0);
    const targetPct = totalTarget > 0 ? Math.round((todayTotal / totalTarget) * 100) : 0;
    const totalCustomers = items.reduce((s, a) => s + Number(a.customerCount || 0), 0);
    const totalStock = items.reduce((s, a) => s + Number(a.bookletStock || 0), 0);
    const lowStockCount = items.filter((a) => Number(a.bookletStock || 0) <= 10).length;

    statsGrid.replaceChildren(
      renderStatCard({
        label: `Total ${agentLabel.toLowerCase()}s`,
        value: total,
        subtext: `${activeCount} active · ${inactiveCount} inactive`,
        icon: 'users'
      }),
      renderStatCard({
        label: 'Collected today',
        value: formatMoney(todayTotal),
        subtext: `of ${formatMoney(totalTarget)} target`,
        progress: Math.max(0, Math.min(100, targetPct)),
        icon: 'wallet'
      }),
      renderStatCard({
        label: 'Assigned customers',
        value: totalCustomers,
        subtext: 'Across all field zones',
        icon: 'user'
      }),
      renderStatCard({
        label: `Unused ${bookletLabel.toLowerCase()}s`,
        value: totalStock,
        subtext: `${lowStockCount} agent${lowStockCount === 1 ? '' : 's'} low stock`,
        icon: 'book-open'
      })
    );
  }

  addAgentBtn.addEventListener('click', () => {
    openAgentFormModal({ onSaved: () => tableApi?.reload() });
  });

  tableApi = createDataTable({
    pageSize: 15,
    searchPlaceholder: `Search ${agentLabel.toLowerCase()} name, phone or zone...`,
    filters: [
      {
        key: 'status',
        label: 'Status',
        options: [
          { value: 'active', label: 'Active' },
          { value: 'inactive', label: 'Inactive' }
        ]
      }
    ],
    columns: [
      {
        key: 'name',
        label: agentLabel,
        sortable: true,
        render: (val, row) => {
          const box = document.createElement('div');
          box.className = 'flex items-center gap-3 min-w-0';

          const avatar = document.createElement('div');
          avatar.className = `w-9 h-9 rounded-full border text-[12px] font-semibold flex items-center justify-center shrink-0 select-none ${getToneForId(row.id)}`;
          avatar.textContent = getInitials(val);
          avatar.setAttribute('aria-hidden', 'true');

          const txt = document.createElement('div');
          txt.className = 'min-w-0';

          const nameEl = document.createElement('div');
          nameEl.className = 'font-medium text-text truncate';
          nameEl.textContent = val || '—';

          const subEl = document.createElement('div');
          subEl.className = 'text-[12px] text-text-muted truncate';
          subEl.textContent = row.zone || '—';

          txt.append(nameEl, subEl);
          box.append(avatar, txt);
          return box;
        }
      },
      {
        key: 'todayCollected',
        label: 'Today vs target',
        sortable: true,
        render: (val, row) => {
          const todayAmt = Number(val || 0);
          const targetAmt = Number(row.dailyTarget || 0);
          const pct = targetAmt > 0 ? Math.max(0, Math.min(100, Math.round((todayAmt / targetAmt) * 100))) : 0;

          const box = document.createElement('div');
          box.className = 'min-w-[116px] space-y-1';

          const top = document.createElement('div');
          top.className = 'flex items-baseline justify-between gap-2 tabular-nums';

          const amtEl = document.createElement('span');
          amtEl.className = 'font-semibold text-text';
          amtEl.textContent = formatMoney(todayAmt);

          const tgtEl = document.createElement('span');
          tgtEl.className = 'text-[11px] text-text-muted';
          tgtEl.textContent = `/ ${formatMoney(targetAmt)}`;

          top.append(amtEl, tgtEl);

          const track = document.createElement('div');
          track.className = 'progress-track';
          const fill = document.createElement('div');
          fill.className = 'progress-fill';
          fill.style.width = `${pct}%`;
          track.appendChild(fill);

          box.append(top, track);
          return box;
        }
      },
      { key: 'sevenDayAvg', label: '7-day avg', type: 'money', sortable: true },
      { key: 'customerCount', label: 'Customers', type: 'number', sortable: true },
      { key: 'depositStatus', label: 'Deposit', render: (v) => DEPOSIT_STATUS_LABELS[v] || 'Pending' },
      { key: 'status', label: 'Status', sortable: true, render: (v) => (v === 'active' ? 'Active' : 'Inactive') }
    ],
    can: (perm) => can(perm, shell.session),
    rowActions: [
      {
        label: 'View details',
        icon: 'eye',
        permission: 'agents.view',
        onClick: (row) => navigateTo(`/admin/agents/detail.html?id=${encodeURIComponent(row.id)}`)
      },
      {
        label: 'Edit',
        icon: 'pencil',
        permission: 'agents.edit',
        onClick: (row) => openAgentFormModal({ agent: row, onSaved: () => tableApi.reload() })
      },
      {
        label: 'Set target',
        icon: 'sliders-horizontal',
        permission: 'agents.edit',
        onClick: (row) => openSetTargetModal({ agent: row, onSaved: () => tableApi.reload() })
      },
      {
        label: 'Reset PIN',
        icon: 'lock',
        permission: 'agents.pin.reset',
        onClick: async (row) => {
          const ok = await confirmDialog({
            title: 'Reset agent PIN',
            message: `Reset PIN for ${row.name} back to default (1234)?`,
            confirmLabel: 'Reset PIN'
          });
          if (!ok) return;
          await agentsService.resetPin(row.id, '1234');
          toast.success('Agent PIN reset to 1234');
        }
      },
      {
        label: 'Bulk reassign customers',
        icon: 'refresh-cw',
        permission: 'customers.reassign',
        onClick: (row) => openBulkReassignFromAgentModal({
          agent: row,
          agents: allAgentsCache,
          onSaved: () => tableApi.reload()
        })
      },
      {
        label: 'Set inactive',
        icon: 'sliders-horizontal',
        danger: false,
        permission: 'agents.edit',
        hidden: (row) => row.status !== 'active',
        onClick: async (row) => {
          const ok = await confirmDialog({
            title: `Set ${agentLabel.toLowerCase()} status to Inactive?`,
            message: `${row.name}'s historical collections remain intact. They will be paused from signing in to the Agent App until set active again.`,
            confirmLabel: 'Set inactive',
            danger: false
          });
          if (!ok) return;
          await agentsService.update(row.id, { status: 'inactive' });
          toast.success(`${agentLabel} status set to Inactive`);
          tableApi.reload();
        }
      },
      {
        label: 'Set active',
        icon: 'check-circle-2',
        permission: 'agents.edit',
        hidden: (row) => row.status === 'active',
        onClick: async (row) => {
          await agentsService.update(row.id, { status: 'active' });
          toast.success(`${agentLabel} status set to Active`);
          tableApi.reload();
        }
      }
    ],
    onRowClick: (row) => navigateTo(`/admin/agents/detail.html?id=${encodeURIComponent(row.id)}`),
    exportFilename: 'monieway-agents.csv',
    emptyMessage: 'No field agents found.',
    fetchData: async (params) => {
      const [res, all] = await Promise.all([
        agentsService.list(params),
        agentsService.list({ pageSize: Infinity })
      ]);
      allAgentsCache = all.items || [];
      renderStatsFromList(allAgentsCache);
      return res;
    }
  });

  shell.contentEl.appendChild(tableApi.element);
  shell.refreshPermissions();
}

export const initPage = initAgentsList;
if (!window.__MW_ADMIN_ROUTER__) initAgentsList();
