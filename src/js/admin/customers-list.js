import { initAdminShell } from './shell.js';
import { confirmDialog, createDataTable, renderButton } from '../components/index.js';
import { formatPhone } from '../core/format.js';
import { can } from '../core/rbac.js';
import { toast } from '../core/ui.js';
import { agentsService, customersService, settingsService } from '../services/index.js';
import { openEditCustomerModal, openReassignAgentModal } from './customer-modals.js';

async function initCustomersList() {
  const newCustomerBtn = renderButton({
    label: 'New customer',
    variant: 'primary',
    size: 'sm',
    attrs: { 'data-can': 'customers.create' },
    onClick: () => { window.location.href = '/admin/customers/new.html'; }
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

  let tableApi = null;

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
      { key: 'name', label: 'Customer', sortable: true },
      { key: 'phone', label: 'Phone', render: (v) => formatPhone(v) },
      { key: 'agentName', label: agentLabel, sortable: true },
      { key: 'bookletCount', label: `${bookletLabel}s`, type: 'number', sortable: true },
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
              tableApi.reload();
            }
          });
        }
      }
    ],
    rowActions: [
      {
        label: 'View details',
        permission: 'customers.view',
        onClick: (row) => { window.location.href = `/admin/customers/detail.html?id=${encodeURIComponent(row.id)}`; }
      },
      {
        label: 'Edit',
        permission: 'customers.edit',
        onClick: (row) => {
          openEditCustomerModal({
            customer: row,
            onSaved: () => tableApi.reload()
          });
        }
      },
      {
        label: `Reassign ${agentLabel.toLowerCase()}`,
        permission: 'customers.reassign',
        onClick: (row) => {
          openReassignAgentModal({
            customerIds: [row.id],
            currentAgentId: row.agentId,
            customerName: row.name,
            agents,
            onSaved: () => tableApi.reload()
          });
        }
      },
      {
        label: 'Deactivate',
        danger: true,
        permission: 'customers.deactivate',
        hidden: (row) => row.status !== 'active',
        onClick: async (row) => {
          const ok = await confirmDialog({
            title: 'Deactivate customer',
            message: `Deactivate ${row.name}? They will no longer appear as active for daily collections.`,
            confirmLabel: 'Deactivate',
            danger: true
          });
          if (!ok) return;
          await customersService.setStatus(row.id, 'inactive');
          toast('Customer deactivated');
          tableApi.reload();
        }
      },
      {
        label: 'Reactivate',
        permission: 'customers.deactivate',
        hidden: (row) => row.status === 'active',
        onClick: async (row) => {
          await customersService.setStatus(row.id, 'active');
          toast('Customer reactivated');
          tableApi.reload();
        }
      }
    ],
    onRowClick: (row) => {
      window.location.href = `/admin/customers/detail.html?id=${encodeURIComponent(row.id)}`;
    },
    exportFilename: 'monieway-customers.csv',
    emptyTitle: 'No customers found',
    emptyMessage: 'Adjust your search or filters, or onboard a new customer.',
    fetchData: (params) => customersService.list(params)
  });

  shell.contentEl.appendChild(tableApi.element);
  shell.refreshPermissions();
}

export const initPage = initCustomersList;
if (!window.__MW_ADMIN_ROUTER__) initCustomersList();
