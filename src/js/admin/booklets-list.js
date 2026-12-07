import { initAdminShell } from './shell.js';
import { confirmDialog, createDataTable, renderButton } from '../components/index.js';
import { formatBookletId } from '../core/format.js';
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

async function initBookletsList() {
  const actionsWrap = document.createElement('div');
  actionsWrap.className = 'flex items-center gap-2';

  const batchesBtn = renderButton({
    label: 'Batches & stock',
    variant: 'secondary',
    size: 'sm',
    onClick: () => { window.location.href = '/admin/booklets/batches.html'; }
  });

  const generateBtn = renderButton({
    label: 'Generate batch',
    variant: 'primary',
    size: 'sm',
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

  let tableApi = null;

  generateBtn.addEventListener('click', () => {
    openGenerateBatchModal({
      agents,
      onCreated: () => tableApi?.reload()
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
      { key: 'id', label: `${bookletLabel} ID`, sortable: true, render: (v) => formatBookletId(v) },
      { key: 'status', label: 'Status', sortable: true, render: (v) => STATUS_LABELS[v] || v },
      { key: 'packageName', label: 'Package', sortable: true },
      { key: 'termMonths', label: 'Term', render: (v) => (v ? `${v} months` : '—') },
      { key: 'balance', label: 'Balance', type: 'money', sortable: true },
      { key: 'maturityDate', label: 'Maturity', type: 'date', sortable: true },
      { key: 'agentName', label: agentLabel, sortable: true },
      { key: 'customerName', label: 'Customer', sortable: true }
    ],
    can: (perm) => can(perm, shell.session),
    rowActions: [
      {
        label: 'View detail',
        permission: 'booklets.view',
        onClick: (row) => { window.location.href = `/admin/booklets/detail.html?id=${encodeURIComponent(row.id)}`; }
      },
      {
        label: 'Print QR',
        permission: 'booklets.qr.print',
        onClick: (row) => { window.location.href = `/admin/booklets/print.html?bookletId=${encodeURIComponent(row.id)}`; }
      },
      {
        label: 'Mark matured',
        permission: 'booklets.assign',
        hidden: (row) => row.status !== 'active',
        onClick: async (row) => {
          await bookletsService.setStatus(row.id, 'matured');
          toast(`${formatBookletId(row.id)} marked matured`);
          tableApi.reload();
        }
      },
      {
        label: 'Close booklet',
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
          toast(`${formatBookletId(row.id)} closed`);
          tableApi.reload();
        }
      }
    ],
    onRowClick: (row) => {
      window.location.href = `/admin/booklets/detail.html?id=${encodeURIComponent(row.id)}`;
    },
    exportFilename: 'monieway-booklets.csv',
    emptyTitle: `No ${bookletLabel.toLowerCase()}s found`,
    emptyMessage: 'Try adjusting your search or generate a new batch.',
    fetchData: (params) => bookletsService.list(params)
  });

  shell.contentEl.appendChild(tableApi.element);
  shell.refreshPermissions();
}

export const initPage = initBookletsList;
if (!window.__MW_ADMIN_ROUTER__) initBookletsList();
