import { initAdminShell } from './shell.js';
import {
  confirmDialog,
  createDataTable,
  openDrawer,
  renderButton,
  renderEmptyState,
  renderErrorState,
  renderKvList,
  renderSkeleton,
  renderTabs
} from '../components/index.js';
import { escapeHtml, formatBookletId, formatDate, formatDateTime, formatMoney, formatPhone } from '../core/format.js';
import { can } from '../core/rbac.js';
import { toast } from '../core/ui.js';
import {
  agentsService,
  auditService,
  bookletsService,
  collectionsService,
  customersService,
  settingsService,
  withdrawalsService
} from '../services/index.js';
import { openAddBookletModal, openEditCustomerModal, openReassignAgentModal } from './customer-modals.js';

async function initCustomerDetail() {
  const params = new URLSearchParams(window.location.search);
  const customerId = params.get('id');

  const shell = await initAdminShell({
    pageId: 'customers',
    title: 'Customer detail',
    breadcrumb: [
      { label: 'Admin', href: '/admin/dashboard.html' },
      { label: 'Customers', href: '/admin/customers/index.html' },
      { label: 'Detail' }
    ],
    permission: 'customers.view'
  });

  if (!shell) return;

  if (!customerId) {
    shell.contentEl.appendChild(renderErrorState({
      title: 'Missing customer ID',
      message: 'Select a customer from the Customers list to inspect their account.',
      retryLabel: 'Back to customers',
      onRetry: () => { window.location.href = '/admin/customers/index.html'; }
    }));
    return;
  }

  const [labels, packages, agentsRes] = await Promise.all([
    settingsService.getGroup('labels'),
    settingsService.getGroup('packages'),
    agentsService.list({ pageSize: Infinity })
  ]);

  const bookletLabel = labels.booklet || 'Booklet';
  const agentLabel = labels.agent || 'Agent';
  const grantLabel = labels.grant || 'Grant';
  const pkgMap = new Map((packages || []).map((p) => [p.id, p.name]));
  const agents = agentsRes.items || [];

  async function renderCustomerView() {
    shell.contentEl.replaceChildren(renderSkeleton({ variant: 'card' }));

    let summary;
    let customer;
    try {
      [customer, summary] = await Promise.all([
        customersService.getById(customerId),
        customersService.getSummary(customerId)
      ]);
    } catch (err) {
      shell.contentEl.replaceChildren(renderErrorState({
        title: 'Unable to load customer',
        message: err?.message || 'Customer record could not be loaded.',
        onRetry: renderCustomerView
      }));
      return;
    }

    const titleEl = document.querySelector('h1.page-title');
    if (titleEl) titleEl.textContent = customer.name;

    // Header action buttons (permission-gated)
    const actionsRow = document.createElement('div');
    actionsRow.className = 'flex flex-wrap items-center gap-2';

    actionsRow.appendChild(renderButton({
      label: `Add ${bookletLabel.toLowerCase()}`,
      variant: 'primary',
      size: 'sm',
      attrs: { 'data-can': 'booklets.assign' },
      onClick: () => openAddBookletModal({
        customer,
        accountId: customer.account?.id,
        onSaved: renderCustomerView
      })
    }));

    actionsRow.appendChild(renderButton({
      label: 'Edit',
      variant: 'secondary',
      size: 'sm',
      attrs: { 'data-can': 'customers.edit' },
      onClick: () => openEditCustomerModal({ customer, onSaved: renderCustomerView })
    }));

    actionsRow.appendChild(renderButton({
      label: `Reassign ${agentLabel.toLowerCase()}`,
      variant: 'secondary',
      size: 'sm',
      attrs: { 'data-can': 'customers.reassign' },
      onClick: () => openReassignAgentModal({
        customerIds: [customer.id],
        currentAgentId: customer.agentId,
        customerName: customer.name,
        agents,
        onSaved: renderCustomerView
      })
    }));

    actionsRow.appendChild(renderButton({
      label: 'Reset PIN',
      variant: 'secondary',
      size: 'sm',
      attrs: { 'data-can': 'customers.pin.reset' },
      onClick: async () => {
        const ok = await confirmDialog({
          title: 'Reset customer PIN',
          message: `Reset portal PIN for ${customer.name} back to default (1234)?`,
          confirmLabel: 'Reset PIN'
        });
        if (!ok) return;
        await customersService.resetPin(customer.id, '1234');
        toast('Customer PIN reset to 1234');
        renderCustomerView();
      }
    }));

    actionsRow.appendChild(renderButton({
      label: customer.status === 'active' ? 'Deactivate' : 'Reactivate',
      variant: customer.status === 'active' ? 'danger' : 'secondary',
      size: 'sm',
      attrs: { 'data-can': 'customers.deactivate' },
      onClick: async () => {
        const nextStatus = customer.status === 'active' ? 'inactive' : 'active';
        const ok = await confirmDialog({
          title: nextStatus === 'inactive' ? 'Deactivate customer' : 'Reactivate customer',
          message: nextStatus === 'inactive'
            ? `Deactivate ${customer.name}?`
            : `Reactivate ${customer.name}?`,
          confirmLabel: nextStatus === 'inactive' ? 'Deactivate' : 'Reactivate',
          danger: nextStatus === 'inactive'
        });
        if (!ok) return;
        await customersService.setStatus(customer.id, nextStatus);
        toast(nextStatus === 'inactive' ? 'Customer deactivated' : 'Customer reactivated');
        renderCustomerView();
      }
    }));

    shell.setPrimaryAction(actionsRow);

    // Header summary card
    const summaryCard = document.createElement('section');
    summaryCard.className = 'card flex flex-wrap items-start justify-between gap-4';

    const leftProfile = document.createElement('div');
    leftProfile.className = 'flex items-start gap-4';

    if (customer.photoUrl) {
      const img = document.createElement('img');
      img.src = customer.photoUrl;
      img.alt = customer.name;
      img.className = 'w-14 h-14 object-cover rounded-[var(--radius)] border border-border shrink-0';
      leftProfile.appendChild(img);
    } else {
      const initials = customer.name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();
      const avatar = document.createElement('div');
      avatar.className = 'w-14 h-14 rounded-[var(--radius)] bg-surface-muted border border-border flex items-center justify-center text-[16px] font-semibold text-text shrink-0';
      avatar.textContent = initials || 'CU';
      leftProfile.appendChild(avatar);
    }

    const meta = document.createElement('div');
    meta.className = 'space-y-1';
    meta.innerHTML = `
      <div class="text-[13px] text-text-muted">${escapeHtml(formatPhone(customer.phone))} · ${escapeHtml(customer.address || 'No address')}</div>
      <div class="text-[13px] text-text-muted">${escapeHtml(agentLabel)}: <span class="text-text font-medium">${escapeHtml(customer.agentName)}</span> · Status: <span class="text-text font-medium">${customer.status === 'active' ? 'Active' : 'Inactive'}</span></div>
      <div class="text-[12px] text-text-muted">Joined ${escapeHtml(formatDate(customer.createdAt))} · ${escapeHtml(grantLabel)} eligibility: ${summary.grantEligibility.eligible ? 'Eligible' : 'Not yet eligible'}</div>
    `;
    leftProfile.appendChild(meta);

    const rightTotals = document.createElement('div');
    rightTotals.className = 'text-left sm:text-right';
    rightTotals.innerHTML = `
      <div class="text-[12px] text-text-muted">Total balance (${customer.booklets.length} ${escapeHtml(bookletLabel.toLowerCase())}${customer.booklets.length === 1 ? '' : 's'})</div>
      <div class="text-[24px] font-semibold text-text tabular-nums">${escapeHtml(formatMoney(summary.totalBalance))}</div>
    `;

    summaryCard.append(leftProfile, rightTotals);

    // Tabs
    const tabs = renderTabs({
      can: (perm) => can(perm, shell.session),
      items: [
        {
          id: 'overview',
          label: 'Overview',
          content: () => {
            const grid = document.createElement('div');
            grid.className = 'grid grid-cols-1 lg:grid-cols-2 gap-4';

            const profileCard = document.createElement('div');
            profileCard.className = 'card space-y-3';
            profileCard.innerHTML = '<h2 class="section-title">Customer profile</h2>';
            profileCard.appendChild(renderKvList({
              items: [
                { label: 'Customer ID', value: customer.id },
                { label: 'Account ID', value: customer.account?.id || '—' },
                { label: 'Phone', value: formatPhone(customer.phone) },
                { label: 'Address', value: customer.address || '—' },
                { label: `Assigned ${agentLabel.toLowerCase()}`, value: customer.agentName },
                { label: 'ID document', value: customer.idNumber ? `${customer.idType} · ${customer.idNumber}` : (customer.idType || '—') },
                { label: 'BVN / NIN', value: customer.bvnNin || '—' }
              ]
            }));

            const rightCol = document.createElement('div');
            rightCol.className = 'space-y-4';

            const kinCard = document.createElement('div');
            kinCard.className = 'card space-y-3';
            kinCard.innerHTML = '<h2 class="section-title">Next of kin</h2>';
            kinCard.appendChild(renderKvList({
              items: [
                { label: 'Name', value: customer.nextOfKin?.name || '—' },
                { label: 'Phone', value: formatPhone(customer.nextOfKin?.phone) },
                { label: 'Relationship', value: customer.nextOfKin?.relationship || '—' }
              ]
            }));

            const grantCard = document.createElement('div');
            grantCard.className = 'card space-y-3';
            grantCard.innerHTML = `<h2 class="section-title">${escapeHtml(grantLabel)} eligibility</h2>`;
            grantCard.appendChild(renderKvList({
              items: [
                { label: 'Eligible', value: summary.grantEligibility.eligible ? 'Yes' : 'No' },
                { label: 'Best continuous streak', value: `${summary.grantEligibility.continuousMonths} months` },
                { label: 'Policy note', value: summary.grantEligibility.reasons[0] || '—' }
              ]
            }));

            rightCol.append(kinCard, grantCard);
            grid.append(profileCard, rightCol);
            return grid;
          }
        },
        {
          id: 'booklets',
          label: `${bookletLabel}s (${customer.booklets.length})`,
          content: () => {
            if (customer.booklets.length === 0) {
              return renderEmptyState({
                title: `No ${bookletLabel.toLowerCase()}s assigned`,
                message: `Assign a pre-printed ${bookletLabel.toLowerCase()} to start tracking daily savings.`,
                actionLabel: can('booklets.assign', shell.session) ? `Add ${bookletLabel.toLowerCase()}` : '',
                onAction: () => openAddBookletModal({
                  customer,
                  accountId: customer.account?.id,
                  onSaved: renderCustomerView
                })
              });
            }

            const wrap = document.createElement('div');
            wrap.className = 'card p-0 overflow-x-auto';
            const table = document.createElement('table');
            table.className = 'table';
            table.innerHTML = `
              <thead>
                <tr>
                  <th>${escapeHtml(bookletLabel)} ID</th>
                  <th>Package</th>
                  <th>Term</th>
                  <th>Start</th>
                  <th>Maturity</th>
                  <th class="num">Daily</th>
                  <th class="num">Balance</th>
                  <th>Status</th>
                  <th class="text-right">Preview</th>
                </tr>
              </thead>
              <tbody></tbody>
            `;

            const tbody = table.querySelector('tbody');
            for (const b of customer.booklets) {
              const tr = document.createElement('tr');
              tr.innerHTML = `
                <td class="font-medium tabular-nums"><a href="/admin/booklets/detail.html?id=${encodeURIComponent(b.id)}" class="text-accent hover:underline">${escapeHtml(formatBookletId(b.id))}</a></td>
                <td>${escapeHtml(pkgMap.get(b.packageId) || b.packageId)}</td>
                <td>${escapeHtml(String(b.termMonths || '—'))} months</td>
                <td>${escapeHtml(formatDate(b.startDate))}</td>
                <td>${escapeHtml(formatDate(b.maturityDate))}</td>
                <td class="num">${escapeHtml(formatMoney(b.dailyAmount))}</td>
                <td class="num font-medium">${escapeHtml(formatMoney(b.balance))}</td>
                <td class="capitalize">${escapeHtml(b.status)}</td>
                <td class="text-right"></td>
              `;

              const previewBtn = renderButton({
                label: 'Interest',
                variant: 'ghost',
                size: 'sm',
                onClick: async () => {
                  const preview = await bookletsService.getInterestPreview(b.id);
                  openDrawer({
                    title: `${bookletLabel} ${formatBookletId(b.id)}`,
                    subtitle: pkgMap.get(b.packageId) || b.packageId,
                    content: renderKvList({
                      items: [
                        { label: 'Principal balance', value: formatMoney(preview.principal), numeric: true },
                        { label: 'Configured rate', value: `${preview.ratePercent}%`, numeric: true },
                        { label: 'Matured', value: preview.isMatured ? 'Yes' : `No (${preview.daysRemaining} days left)` },
                        { label: 'Earned interest', value: formatMoney(preview.interestEarned), numeric: true },
                        { label: 'Forfeited if withdrawn today', value: formatMoney(preview.interestForfeited), numeric: true },
                        { label: 'Payable today', value: formatMoney(preview.payable), numeric: true }
                      ]
                    })
                  });
                }
              });
              tr.lastElementChild.appendChild(previewBtn);
              tbody.appendChild(tr);
            }

            wrap.appendChild(table);
            return wrap;
          }
        },
        {
          id: 'transactions',
          label: 'Transactions',
          content: () => createDataTable({
            pageSize: 10,
            searchPlaceholder: `Search ${bookletLabel.toLowerCase()} ID or date...`,
            filters: [
              {
                key: 'status',
                label: 'Status',
                options: [
                  { value: 'posted', label: 'Posted' },
                  { value: 'pending-adjustment', label: 'Pending adjustment' },
                  { value: 'reversed', label: 'Reversed' }
                ]
              }
            ],
            columns: [
              { key: 'date', label: 'Date', type: 'date', sortable: true },
              { key: 'bookletId', label: `${bookletLabel} ID`, render: (v) => formatBookletId(v) },
              { key: 'agentName', label: agentLabel },
              { key: 'amount', label: 'Amount', type: 'money', sortable: true },
              { key: 'status', label: 'Status', sortable: true },
              { key: 'syncState', label: 'Sync' }
            ],
            exportFilename: `customer-${customer.id}-transactions.csv`,
            emptyMessage: 'No collection entries recorded for this customer yet.',
            fetchData: (q) => collectionsService.list({
              ...q,
              filters: { ...(q.filters || {}), customerId: customer.id }
            })
          }).element
        },
        {
          id: 'withdrawals',
          label: `Withdrawals (${summary.withdrawals.length})`,
          content: () => createDataTable({
            pageSize: 10,
            searchable: false,
            columns: [
              { key: 'createdAt', label: 'Requested', type: 'date', sortable: true },
              { key: 'bookletId', label: `${bookletLabel} ID`, render: (v) => formatBookletId(v) },
              { key: 'type', label: 'Type' },
              { key: 'principal', label: 'Principal', type: 'money' },
              { key: 'interestEarned', label: 'Interest', type: 'money' },
              { key: 'interestForfeited', label: 'Forfeited', type: 'money' },
              { key: 'payable', label: 'Payable', type: 'money' },
              { key: 'status', label: 'Status' }
            ],
            exportFilename: `customer-${customer.id}-withdrawals.csv`,
            emptyMessage: 'No withdrawal requests for this customer.',
            fetchData: (q) => withdrawalsService.list({
              ...q,
              filters: { ...(q.filters || {}), customerId: customer.id }
            })
          }).element
        },
        {
          id: 'documents',
          label: 'Documents',
          content: () => {
            const box = document.createElement('div');
            box.className = 'card space-y-4';
            box.appendChild(renderKvList({
              items: [
                { label: 'ID type', value: customer.idType || '—' },
                { label: 'ID number', value: customer.idNumber || '—' },
                { label: 'BVN / NIN', value: customer.bvnNin || '—' }
              ]
            }));

            if (customer.photoUrl) {
              const photoWrap = document.createElement('div');
              photoWrap.className = 'space-y-2 pt-2 border-t border-border';
              photoWrap.innerHTML = '<div class="text-[13px] font-medium text-text">Passport photograph</div>';
              const img = document.createElement('img');
              img.src = customer.photoUrl;
              img.alt = `${customer.name} passport photo`;
              img.className = 'w-32 h-32 object-cover rounded-[var(--radius)] border border-border';
              photoWrap.appendChild(img);
              box.appendChild(photoWrap);
            } else {
              box.appendChild(renderEmptyState({
                message: 'No passport photograph uploaded yet.'
              }));
            }
            return box;
          }
        },
        {
          id: 'activity',
          label: 'Activity',
          content: () => createDataTable({
            pageSize: 10,
            searchable: false,
            exportable: false,
            columns: [
              { key: 'timestamp', label: 'When', render: (v) => formatDateTime(v), sortable: true },
              { key: 'actorName', label: 'Actor' },
              { key: 'action', label: 'Action' },
              { key: 'entity', label: 'Entity' },
              { key: 'entityId', label: 'Record ID' }
            ],
            emptyMessage: 'No activity entries recorded for this customer yet.',
            fetchData: (q) => auditService.listByCustomer(customer.id, q)
          }).element
        }
      ]
    });

    shell.contentEl.replaceChildren(summaryCard, tabs);
    shell.refreshPermissions();
  }

  await renderCustomerView();

  if (params.get('action') === 'add-booklet' && can('booklets.assign', shell.session)) {
    const customer = await customersService.getById(customerId);
    openAddBookletModal({
      customer,
      accountId: customer.account?.id,
      onSaved: renderCustomerView
    });
  }
}

export const initPage = initCustomerDetail;
if (!window.__MW_ADMIN_ROUTER__) initCustomerDetail();
