import { initAdminShell } from './shell.js';
import {
  createDataTable,
  openModal,
  renderButton,
  renderFormField,
  renderSearchableSelect,
  renderStatCard
} from '../components/index.js';
import { escapeHtml } from '../core/format.js';
import { can } from '../core/rbac.js';
import { toast } from '../core/ui.js';
import { agentsService, bookletsService } from '../services/index.js';
import { openGenerateBatchModal } from './booklet-modals.js';

async function initBookletBatches() {
  const generateBtn = renderButton({
    label: 'Generate batch',
    variant: 'primary',
    size: 'sm',
    attrs: { 'data-can': 'booklets.batch.create' }
  });

  const shell = await initAdminShell({
    pageId: 'booklets',
    title: 'Batches & stock',
    subtitle: 'Generate pre-printed ranges, assign stock to agents and print A4 QR sheets',
    breadcrumb: [
      { label: 'Admin', href: '/admin/dashboard.html' },
      { label: 'Booklets', href: '/admin/booklets/index.html' },
      { label: 'Batches & stock' }
    ],
    permission: 'booklets.view',
    primaryAction: generateBtn
  });

  if (!shell) return;

  const agentsRes = await agentsService.list({ pageSize: Infinity });
  const agents = agentsRes.items || [];

  const stockStatsHost = document.createElement('div');
  const stockTableCard = document.createElement('section');
  stockTableCard.className = 'card space-y-3';

  async function refreshStockSummary() {
    const summary = await bookletsService.getStockSummary();
    const statsGrid = document.createElement('div');
    statsGrid.className = 'grid grid-cols-1 sm:grid-cols-3 gap-4';
    statsGrid.append(
      renderStatCard({ label: 'Total unused booklets', value: String(summary.totalUnused), subtext: 'Available across all batches' }),
      renderStatCard({ label: 'Head Office stock', value: String(summary.headOfficeUnused), subtext: 'Unassigned to agents' }),
      renderStatCard({ label: 'Agent-held stock', value: String(summary.agentHeldUnused), subtext: 'Ready for customer onboarding' })
    );
    stockStatsHost.replaceChildren(statsGrid);

    stockTableCard.innerHTML = '<h2 class="section-title">Unused stock per agent</h2>';
    const wrap = document.createElement('div');
    wrap.className = 'border border-border rounded-[var(--radius)] overflow-x-auto';
    wrap.innerHTML = `
      <table class="table">
        <thead><tr><th>Agent</th><th>Zone</th><th class="num">Unused booklets</th></tr></thead>
        <tbody>
          ${summary.byAgent.map((row) => `
            <tr>
              <td class="font-medium">${escapeHtml(row.agentName)}</td>
              <td class="text-text-muted">${escapeHtml(row.zone || '—')}</td>
              <td class="num">${row.unusedCount}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
    stockTableCard.appendChild(wrap);
  }

  function openAssignBatchModal(batchRow) {
    const agentCtrl = renderSearchableSelect({
      value: batchRow.assignedAgentId || '',
      placeholder: 'Select field agent',
      options: agents.map((a) => ({ value: a.id, label: `${a.name} — ${a.zone}` }))
    });
    const errEl = document.createElement('p');
    errEl.className = 'field-error hidden';
    const body = document.createElement('div');
    body.className = 'space-y-3';
    body.append(
      renderFormField({ label: 'Assign unused booklets in batch to agent', required: true, control: agentCtrl.element }),
      errEl
    );

    const saveBtn = renderButton({
      label: 'Assign batch',
      variant: 'primary',
      size: 'sm',
      onClick: async () => {
        const agentId = agentCtrl.getValue();
        if (!agentId) {
          errEl.textContent = 'Select an agent.';
          errEl.classList.remove('hidden');
          return;
        }
        await bookletsService.assignBatch(batchRow.id, agentId);
        modal.close();
        toast('Batch assigned to agent');
        await refreshStockSummary();
        tableApi.reload();
      }
    });

    const modal = openModal({
      title: `Assign batch (${batchRow.rangeLabel})`,
      size: 'sm',
      content: body,
      footer: [
        renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
        saveBtn
      ]
    });
  }

  let tableApi = null;

  generateBtn.addEventListener('click', () => {
    openGenerateBatchModal({
      agents,
      onCreated: async () => {
        await refreshStockSummary();
        tableApi?.reload();
      }
    });
  });

  tableApi = createDataTable({
    pageSize: 10,
    searchPlaceholder: 'Search batch ID, range or agent...',
    columns: [
      { key: 'id', label: 'Batch ID', sortable: true },
      { key: 'rangeLabel', label: 'ID range' },
      { key: 'count', label: 'Total', type: 'number', sortable: true },
      { key: 'assignedCount', label: 'Assigned', type: 'number', sortable: true },
      { key: 'unusedCount', label: 'Unused', type: 'number', sortable: true },
      { key: 'assignedAgentName', label: 'Stock holder', sortable: true },
      { key: 'createdAt', label: 'Created', type: 'date', sortable: true }
    ],
    can: (perm) => can(perm, shell.session),
    rowActions: [
      {
        label: 'Print A4 QR sheet',
        permission: 'booklets.qr.print',
        onClick: (row) => { window.location.href = `/admin/booklets/print.html?batchId=${encodeURIComponent(row.id)}`; }
      },
      {
        label: 'Assign to agent',
        permission: 'booklets.batch.assign',
        onClick: (row) => openAssignBatchModal(row)
      }
    ],
    exportFilename: 'monieway-booklet-batches.csv',
    fetchData: (params) => bookletsService.listBatches(params)
  });

  await refreshStockSummary();
  shell.contentEl.append(stockStatsHost, tableApi.element, stockTableCard);
  shell.refreshPermissions();
}

export const initPage = initBookletBatches;
if (!window.__MW_ADMIN_ROUTER__) initBookletBatches();
