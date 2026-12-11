import { initAdminShell } from './shell.js';
import { confirmDialog, createDataTable, renderButton, renderStatCard } from '../components/index.js';
import { formatBookletId, formatMoney } from '../core/format.js';
import { can } from '../core/rbac.js';
import { toast } from '../core/ui.js';
import { agentsService, bookletsService, settingsService } from '../services/index.js';
import { openGenerateBatchModal } from './booklet-modals.js';

const STATUS_LABELS = {
  unused: 'Unused',
  active: 'Active',
  matured: 'Matured',
  withdrawn: 'Withdrawn',
  closed: 'Closed'
};

function navigateTo(url) {
  if (typeof window.__MW_NAVIGATE__ === 'function') {
    window.__MW_NAVIGATE__(url);
  } else {
    window.location.href = url;
  }
}

async function initBookletsList() {
  const actionsWrap = document.createElement('div');
  actionsWrap.className = 'flex items-center gap-2';

  const batchesBtn = renderButton({
    label: 'Batches & stock',
    variant: 'secondary',
    size: 'sm',
    icon: 'book-open',
    onClick: () => navigateTo('/admin/booklets/batches.html')
  });

  const generateBtn = renderButton({
    label: 'Generate batch',
    variant: 'primary',
    size: 'sm',
    icon: 'plus',
    attrs: { 'data-can': 'booklets.batch.create' }
  });

  actionsWrap.append(batchesBtn, generateBtn);

  const shell = await initAdminShell({
    pageId: 'booklets',
    title: 'Accounts & Booklets',
    subtitle: 'Pre-printed booklet inventory, status and running balances',
    breadcrumb: [{ label: 'Admin', href: '/admin/dashboard.html' }, { label: 'Booklets' }],
    permission: 'booklets.view',
    primaryAction: actionsWrap
  });

  if (!shell) return;

  const [agentsRes, packages, terms, labels] = await Promise.all([
    agentsService.list({ pageSize: Infinity }),
    settingsService.getGroup('packages'),
    settingsService.getGroup('terms'),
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
      const res = await bookletsService.list({ page: 1, pageSize: 2000 });
      const items = res?.items || [];
      const total = items.length;
      const activeCount = items.filter((b) => b.status === 'active').length;
      const maturedCount = items.filter((b) => b.status === 'matured').length;
      const unusedCount = items.filter((b) => b.status === 'unused').length;
      const totalBalances = items.reduce((s, b) => s + Number(b.balance || 0), 0);

      statsGrid.replaceChildren(
        renderStatCard({
          label: `Total ${bookletLabel.toLowerCase()}s`,
          value: total,
          subtext: `${activeCount} active · ${unusedCount} unused`,
          icon: 'book-open'
        }),
        renderStatCard({
          label: 'Active & matured',
          value: activeCount + maturedCount,
          subtext: `${maturedCount} ready for payout`,
          icon: 'check-circle-2'
        }),
        renderStatCard({
          label: 'Unused stock',
          value: unusedCount,
          subtext: 'Available for onboarding',
          icon: 'layout-grid'
        }),
        renderStatCard({
          label: 'Total balances',
          value: formatMoney(totalBalances),
          subtext: 'Running savings balance',
          icon: 'wallet'
        })
      );
    } catch {
      // Keep previous stats on refresh error
    }
  }

  function reloadAll() {
    refreshStats();
    tableApi?.reload();
  }

  generateBtn.addEventListener('click', () => {
    openGenerateBatchModal({
      agents,
      onCreated: reloadAll
    });
  });

  tableApi = createDataTable({
    pageSize: 15,
    searchPlaceholder: `Search ${bookletLabel.toLowerCase()} ID, customer or ${agentLabel.toLowerCase()}...`,
    initialSort: { sortBy: 'id', sortDir: 'asc' },
    filters: [
      {
        key: 'status',
        label: 'Status',
        options: [
          { value: 'unused', label: 'Unused' },
          { value: 'active', label: 'Active' },
          { value: 'matured', label: 'Matured' },
          { value: 'withdrawn', label: 'Withdrawn' },
          { value: 'closed', label: 'Closed' }
        ]
      },
      {
        key: 'packageId',
        label: 'Package',
        options: (packages || []).map((p) => ({ value: p.id, label: p.name }))
      },
      {
        key: 'termMonths',
        label: 'Term',
        options: (terms?.items || []).map((t) => ({ value: String(t.months), label: t.label }))
      },
      {
        key: 'assignedAgentId',
        label: agentLabel,
        options: agents.map((a) => ({ value: a.id, label: a.name }))
      }
    ],
    columns: [
      {
        key: 'id',
        label: bookletLabel,
        sortable: true,
        render: (v, row) => {
          const box = document.createElement('div');
          box.className = 'min-w-0';

          const idEl = document.createElement('div');
          idEl.className = 'font-medium text-text tabular-nums whitespace-nowrap';
          idEl.textContent = formatBookletId(v);

          const meta = row.status === 'unused'
            ? 'Pre-printed inventory'
            : [row.packageName || 'Unassigned', row.termMonths ? `${row.termMonths}m` : ''].filter(Boolean).join(' · ');

          const subEl = document.createElement('div');
          subEl.className = 'text-[12px] text-text-muted truncate';
          subEl.textContent = meta || '—';

          box.append(idEl, subEl);
          return box;
        }
      },
      {
        key: 'customerName',
        label: 'Customer',
        sortable: true,
        render: (v) => {
          const s = document.createElement('span');
          if (!v || v === '—') {
            s.className = 'text-text-muted text-[12.5px]';
            s.textContent = 'Unassigned';
          } else {
            s.className = 'font-medium text-text';
            s.textContent = v;
          }
          return s;
        }
      },
      {
        key: 'agentName',
        label: agentLabel,
        sortable: true,
        render: (v) => {
          const s = document.createElement('span');
          if (!v || v === '—') {
            s.className = 'text-text-muted text-[12.5px]';
            s.textContent = 'Head office';
          } else {
            s.className = 'text-text';
            s.textContent = v;
          }
          return s;
        }
      },
      { key: 'balance', label: 'Balance', type: 'money', sortable: true },
      { key: 'maturityDate', label: 'Maturity', type: 'date', sortable: true },
      { key: 'status', label: 'Status', sortable: true, render: (v) => STATUS_LABELS[v] || v }
    ],
    can: (perm) => can(perm, shell.session),
    rowActions: [
      {
        label: 'View detail',
        icon: 'eye',
        permission: 'booklets.view',
        onClick: (row) => navigateTo(`/admin/booklets/detail.html?id=${encodeURIComponent(row.id)}`)
      },
      {
        label: 'Print QR',
        icon: 'printer',
        permission: 'booklets.qr.print',
        onClick: (row) => { window.location.href = `/admin/booklets/print.html?bookletId=${encodeURIComponent(row.id)}`; }
      },
      {
        label: 'Mark matured',
        icon: 'check-circle-2',
        permission: 'booklets.assign',
        hidden: (row) => row.status !== 'active',
        onClick: async (row) => {
          await bookletsService.setStatus(row.id, 'matured');
          toast.success(`${formatBookletId(row.id)} marked matured`);
          reloadAll();
        }
      },
      {
        label: 'Close booklet',
        icon: 'x-circle',
        danger: true,
        permission: 'booklets.assign',
        hidden: (row) => row.status === 'closed' || row.status === 'unused',
        onClick: async (row) => {
          const ok = await confirmDialog({
            title: `Close ${bookletLabel.toLowerCase()}`,
            message: `Close ${formatBookletId(row.id)}? No new collections will be accepted on it.`,
            confirmLabel: 'Close',
            danger: true
          });
          if (!ok) return;
          await bookletsService.setStatus(row.id, 'closed');
          toast.info(`${formatBookletId(row.id)} closed`);
          reloadAll();
        }
      }
    ],
    onRowClick: (row) => navigateTo(`/admin/booklets/detail.html?id=${encodeURIComponent(row.id)}`),
    exportFilename: 'monieway-booklets.csv',
    emptyTitle: `No ${bookletLabel.toLowerCase()}s found`,
    emptyMessage: 'Try adjusting your search or generate a new batch.',
    fetchData: (params) => bookletsService.list(params)
  });

  await refreshStats();
  shell.contentEl.appendChild(tableApi.element);
  shell.refreshPermissions();
}

export const initPage = initBookletsList;
if (!window.__MW_ADMIN_ROUTER__) initBookletsList();
