import { initAdminShell } from './shell.js';
import { confirmDialog, createDataTable, renderButton } from '../components/index.js';
import { escapeHtml } from '../core/format.js';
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

async function initAgentsList() {
  const addAgentBtn = renderButton({
    label: 'Add agent',
    variant: 'primary',
    size: 'sm',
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

  let tableApi = null;
  let allAgentsCache = [];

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
          const wrap = document.createElement('div');
          wrap.innerHTML = `<div class="font-medium text-text">${escapeHtml(val)}</div><div class="text-[12px] text-text-muted">${escapeHtml(row.zone || '—')}</div>`;
          return wrap;
        }
      },
      { key: 'todayCollected', label: 'Today', type: 'money', sortable: true },
      { key: 'dailyTarget', label: 'Target', type: 'money', sortable: true },
      { key: 'sevenDayAvg', label: '7-day avg', type: 'money', sortable: true },
      { key: 'customerCount', label: 'Customers', type: 'number', sortable: true },
      { key: 'bookletStock', label: `${bookletLabel} stock`, type: 'number', sortable: true },
      { key: 'depositStatus', label: 'Deposit status', render: (v) => DEPOSIT_STATUS_LABELS[v] || 'Pending' },
      { key: 'status', label: 'Status', sortable: true, render: (v) => (v === 'active' ? 'Active' : 'Inactive') }
    ],
    can: (perm) => can(perm, shell.session),
    rowActions: [
      {
        label: 'View details',
        permission: 'agents.view',
        onClick: (row) => { window.location.href = `/admin/agents/detail.html?id=${encodeURIComponent(row.id)}`; }
      },
      {
        label: 'Edit',
        permission: 'agents.edit',
        onClick: (row) => openAgentFormModal({ agent: row, onSaved: () => tableApi.reload() })
      },
      {
        label: 'Set target',
        permission: 'agents.edit',
        onClick: (row) => openSetTargetModal({ agent: row, onSaved: () => tableApi.reload() })
      },
      {
        label: 'Reset PIN',
        permission: 'agents.pin.reset',
        onClick: async (row) => {
          const ok = await confirmDialog({
            title: 'Reset agent PIN',
            message: `Reset PIN for ${row.name} back to default (1234)?`,
            confirmLabel: 'Reset PIN'
          });
          if (!ok) return;
          await agentsService.resetPin(row.id, '1234');
          toast('Agent PIN reset to 1234');
        }
      },
      {
        label: 'Bulk reassign customers',
        permission: 'customers.reassign',
        onClick: (row) => openBulkReassignFromAgentModal({
          agent: row,
          agents: allAgentsCache,
          onSaved: () => tableApi.reload()
        })
      },
      {
        label: 'Deactivate',
        danger: true,
        permission: 'agents.edit',
        hidden: (row) => row.status !== 'active',
        onClick: async (row) => {
          const ok = await confirmDialog({
            title: 'Deactivate agent',
            message: `Deactivate ${row.name}? They will no longer be able to log in to the Agent App.`,
            confirmLabel: 'Deactivate',
            danger: true
          });
          if (!ok) return;
          await agentsService.update(row.id, { status: 'inactive' });
          toast('Agent deactivated');
          tableApi.reload();
        }
      },
      {
        label: 'Reactivate',
        permission: 'agents.edit',
        hidden: (row) => row.status === 'active',
        onClick: async (row) => {
          await agentsService.update(row.id, { status: 'active' });
          toast('Agent reactivated');
          tableApi.reload();
        }
      }
    ],
    onRowClick: (row) => {
      window.location.href = `/admin/agents/detail.html?id=${encodeURIComponent(row.id)}`;
    },
    exportFilename: 'monieway-agents.csv',
    emptyMessage: 'No field agents found.',
    fetchData: async (params) => {
      const [res, all] = await Promise.all([
        agentsService.list(params),
        agentsService.list({ pageSize: Infinity })
      ]);
      allAgentsCache = all.items || [];
      return res;
    }
  });

  shell.contentEl.appendChild(tableApi.element);
  shell.refreshPermissions();
}

export const initPage = initAgentsList;
if (!window.__MW_ADMIN_ROUTER__) initAgentsList();
