import { initAdminShell } from './shell.js';
import {
  createDataTable,
  openDrawer,
  openModal,
  renderButton,
  renderDateInput,
  renderEmptyState,
  renderFormField,
  renderInput,
  renderKvList,
  renderSearchableSelect,
  renderSelect,
  renderStatCard,
  renderTextarea
} from '../components/index.js';
import { escapeHtml, formatBookletId, formatDate, formatDateTime, formatMoney } from '../core/format.js';
import { can } from '../core/rbac.js';
import { on } from '../core/store.js';
import { toast } from '../core/ui.js';
import { agentsService, customersService, settingsService, withdrawalsService } from '../services/index.js';

const STATUS_LABELS = {
  pending: 'Pending',
  approved: 'Approved',
  declined: 'Declined',
  paid: 'Paid'
};

const ORIGIN_LABELS = {
  customer: 'Customer portal',
  agent: 'Agent app',
  staff: 'Admin staff'
};

async function initWithdrawalsPage() {
  const createBtn = renderButton({
    label: 'New withdrawal request',
    variant: 'primary',
    size: 'sm',
    attrs: { 'data-can': 'withdrawals.create' }
  });

  const shell = await initAdminShell({
    pageId: 'withdrawals',
    title: 'Withdrawals',
    subtitle: 'Review withdrawal requests, interest forfeiture and payouts',
    breadcrumb: [{ label: 'Admin', href: '/admin/dashboard.html' }, { label: 'Withdrawals' }],
    permission: 'withdrawals.view',
    primaryAction: createBtn
  });

  if (!shell) return;

  const [agentsRes, customersRes, labels, withdrawalRules] = await Promise.all([
    agentsService.list({ pageSize: Infinity }),
    customersService.list({ pageSize: Infinity }),
    settingsService.getGroup('labels'),
    settingsService.getGroup('withdrawalRules')
  ]);

  const agents = agentsRes.items || [];
  const customers = customersRes.items || [];
  const bookletLabel = labels.booklet || 'Booklet';
  const interestLabel = labels.interest || 'Interest';
  const agentLabel = labels.agent || 'Agent';

  const statsHost = document.createElement('div');
  let tableApi = null;

  async function refreshStats() {
    const allRes = await withdrawalsService.list({ pageSize: Infinity });
    const items = allRes.items || [];
    const pending = items.filter((w) => w.status === 'pending');
    const approved = items.filter((w) => w.status === 'approved');
    const paid = items.filter((w) => w.status === 'paid');

    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-1 sm:grid-cols-3 gap-4';
    grid.append(
      renderStatCard({
        label: 'Pending approval',
        value: String(pending.length),
        subtext: `Payable: ${formatMoney(pending.reduce((s, w) => s + Number(w.payable || 0), 0))}`
      }),
      renderStatCard({
        label: 'Approved awaiting payout',
        value: String(approved.length),
        subtext: `Payable: ${formatMoney(approved.reduce((s, w) => s + Number(w.payable || 0), 0))}`
      }),
      renderStatCard({
        label: 'Paid out',
        value: formatMoney(paid.reduce((s, w) => s + Number(w.payable || 0), 0)),
        subtext: `${paid.length} completed withdrawal${paid.length === 1 ? '' : 's'}`
      })
    );
    statsHost.replaceChildren(grid);
  }

  function refreshAll() {
    refreshStats();
    tableApi?.reload();
  }

  const CHANNEL_LABELS = { cash: 'Cash at office', transfer: 'Bank transfer' };
  function getPayoutChannelOptions() {
    const raw = Array.isArray(withdrawalRules?.payoutChannels) && withdrawalRules.payoutChannels.length > 0
      ? withdrawalRules.payoutChannels
      : (withdrawalRules?.payoutChannel ? [withdrawalRules.payoutChannel] : []);
    return raw.length > 0
      ? raw.map((c) => ({ value: c, label: CHANNEL_LABELS[c] || c }))
      : [{ value: '', label: 'No payout channel configured' }];
  }

  async function openCreateRequestModal() {
    const customerSelect = renderSearchableSelect({
      value: customers[0]?.id || '',
      placeholder: 'Select customer',
      options: customers
        .filter((c) => c.bookletCount > 0)
        .map((c) => ({ value: c.id, label: `${c.name} (${c.phone})` }))
    });

    const bookletSlot = document.createElement('div');
    const previewSlot = document.createElement('div');
    const channelOptions = getPayoutChannelOptions();
    const channelSelect = renderSelect({
      value: withdrawalRules?.payoutChannel || channelOptions[0]?.value || '',
      options: channelOptions
    });
    const noteInput = renderTextarea({ rows: 2, placeholder: 'Optional request note...' });
    const errEl = document.createElement('p');
    errEl.className = 'field-error hidden';

    let selectedBookletId = '';

    async function loadCustomerBooklets(customerId) {
      bookletSlot.innerHTML = '';
      previewSlot.innerHTML = '';
      selectedBookletId = '';
      if (!customerId) return;

      const cus = await customersService.getById(customerId);
      const eligibleBooklets = (cus.booklets || []).filter((b) => b.status === 'active' || b.status === 'matured');
      if (eligibleBooklets.length === 0) {
        bookletSlot.appendChild(renderEmptyState({ message: `No active or matured ${bookletLabel.toLowerCase()}s for this customer.` }));
        return;
      }

      selectedBookletId = eligibleBooklets[0].id;
      const bSelect = renderSelect({
        value: selectedBookletId,
        options: eligibleBooklets.map((b) => ({
          value: b.id,
          label: `${formatBookletId(b.id)} — ${formatMoney(b.balance)} (${b.status})`
        })),
        onChange: (val) => {
          selectedBookletId = val;
          loadPreview(val);
        }
      });
      bookletSlot.appendChild(renderFormField({ label: bookletLabel, required: true, control: bSelect }));
      await loadPreview(selectedBookletId);
    }

    async function loadPreview(bookletId) {
      previewSlot.innerHTML = '';
      if (!bookletId) return;
      const p = await withdrawalsService.preview(bookletId);

      const box = document.createElement('div');
      box.className = 'space-y-3';

      if (p.interestForfeited > 0) {
        const warn = document.createElement('div');
        warn.className = 'p-3 border border-danger rounded-[var(--radius)] text-[13px] text-danger bg-surface';
        warn.textContent = `Early withdrawal before maturity (${formatDate(p.maturityDate)}): ${formatMoney(p.interestForfeited)} ${interestLabel.toLowerCase()} will be forfeited. Principal only is payable.`;
        box.appendChild(warn);
      }

      box.appendChild(renderKvList({
        items: [
          { label: 'Withdrawal type', value: p.type === 'matured' ? 'Matured' : 'Early' },
          { label: 'Principal balance', value: formatMoney(p.principal), numeric: true },
          { label: `${interestLabel} earned (${p.ratePercent}%)`, value: formatMoney(p.interestEarned), numeric: true },
          { label: `${interestLabel} forfeited`, value: formatMoney(p.interestForfeited), numeric: true },
          { label: 'Withdrawal fee', value: formatMoney(p.fee), numeric: true },
          { label: 'Net payable', value: formatMoney(p.payable), numeric: true }
        ]
      }));

      previewSlot.appendChild(box);
    }

    const origCustomerChange = customerSelect.element;
    // Wrap searchable select with onChange by listening to hidden input or re-creating with callback
    const cusSelectCtrl = renderSearchableSelect({
      value: customers.find((c) => c.bookletCount > 0)?.id || '',
      placeholder: 'Select customer',
      options: customers
        .filter((c) => c.bookletCount > 0)
        .map((c) => ({ value: c.id, label: `${c.name} (${c.phone})` })),
      onChange: (val) => loadCustomerBooklets(val)
    });
    void origCustomerChange;
    void customerSelect;

    const body = document.createElement('div');
    body.className = 'space-y-3';
    body.append(
      renderFormField({ label: 'Customer', required: true, control: cusSelectCtrl.element }),
      bookletSlot,
      previewSlot,
      renderFormField({ label: 'Payout channel', control: channelSelect }),
      renderFormField({ label: 'Note', control: noteInput }),
      errEl
    );

    const submitBtn = renderButton({
      label: 'Submit request',
      variant: 'primary',
      size: 'sm',
      onClick: async () => {
        errEl.classList.add('hidden');
        if (!selectedBookletId) {
          errEl.textContent = `Select a ${bookletLabel.toLowerCase()} to withdraw from.`;
          errEl.classList.remove('hidden');
          return;
        }
        submitBtn.disabled = true;
        try {
          await withdrawalsService.createRequest({
            bookletId: selectedBookletId,
            channel: channelSelect.value,
            note: noteInput.value,
            origin: 'staff'
          });
          modal.close();
          toast('Withdrawal request submitted');
          refreshAll();
        } catch (err) {
          errEl.textContent = err?.message || 'Unable to create withdrawal request.';
          errEl.classList.remove('hidden');
          submitBtn.disabled = false;
        }
      }
    });

    await loadCustomerBooklets(cusSelectCtrl.getValue());

    const modal = openModal({
      title: 'New withdrawal request',
      size: 'md',
      content: body,
      footer: [
        renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
        submitBtn
      ]
    });
  }

  createBtn.addEventListener('click', openCreateRequestModal);

  async function openReviewDrawer(withdrawalId) {
    const detail = await withdrawalsService.getById(withdrawalId);
    const body = document.createElement('div');
    body.className = 'space-y-5';

    if (detail.interestForfeited > 0) {
      const warn = document.createElement('div');
      warn.className = 'p-3 border border-danger rounded-[var(--radius)] text-[13px] text-danger bg-surface';
      warn.textContent = `Early withdrawal: ${formatMoney(detail.interestForfeited)} ${interestLabel.toLowerCase()} forfeited under Settings rules.`;
      body.appendChild(warn);
    }

    body.appendChild(renderKvList({
      items: [
        { label: 'Request ID', value: detail.id },
        { label: 'Status', value: STATUS_LABELS[detail.status] || detail.status },
        { label: 'Origin', value: ORIGIN_LABELS[detail.origin] || detail.origin },
        { label: 'Customer', value: detail.customer?.name || 'Unknown' },
        { label: agentLabel, value: detail.agent?.name || 'Unassigned' },
        { label: bookletLabel, value: formatBookletId(detail.bookletId) },
        { label: 'Type', value: detail.type === 'matured' ? 'Matured' : 'Early' },
        { label: 'Principal', value: formatMoney(detail.principal), numeric: true },
        { label: `${interestLabel} earned`, value: formatMoney(detail.interestEarned), numeric: true },
        { label: `${interestLabel} forfeited`, value: formatMoney(detail.interestForfeited), numeric: true },
        { label: 'Fee', value: formatMoney(detail.fee), numeric: true },
        { label: 'Payable amount', value: formatMoney(detail.payable), numeric: true },
        { label: 'Payout channel', value: CHANNEL_LABELS[detail.channel] || detail.channel || '—' },
        ...(detail.payoutReference ? [{ label: 'Payout reference', value: detail.payoutReference }] : []),
        ...(detail.note ? [{ label: 'Request note', value: detail.note }] : []),
        ...(detail.decisionNote ? [{ label: 'Decision note', value: detail.decisionNote }] : [])
      ]
    }));

    // Continuity status
    if (detail.continuity) {
      const contSec = document.createElement('div');
      contSec.className = 'space-y-2 pt-3 border-t border-border';
      contSec.innerHTML = '<div class="text-[13px] font-medium text-text">Continuity status</div>';
      contSec.appendChild(renderKvList({
        items: [
          { label: 'Continuous months', value: `${detail.continuity.continuousMonths} months` },
          { label: 'Missed working days', value: String(detail.continuity.missedDays), numeric: true },
          { label: 'Eligible for interest', value: detail.continuity.eligibleForInterest ? 'Yes' : 'No (broken streak)' }
        ]
      }));
      body.appendChild(contSec);
    }

    // Booklet ledger summary
    const ledgerSec = document.createElement('div');
    ledgerSec.className = 'space-y-2 pt-3 border-t border-border';
    ledgerSec.innerHTML = `<div class="text-[13px] font-medium text-text">${escapeHtml(bookletLabel)} ledger summary</div>`;
    ledgerSec.appendChild(renderKvList({
      items: [
        { label: 'Posted entries', value: String(detail.ledgerSummary.entriesCount), numeric: true },
        { label: 'Total collected', value: formatMoney(detail.ledgerSummary.totalCollected), numeric: true },
        { label: 'First / Last deposit', value: detail.ledgerSummary.firstDate ? `${formatDate(detail.ledgerSummary.firstDate)} → ${formatDate(detail.ledgerSummary.lastDate)}` : '—' }
      ]
    }));
    if (detail.ledgerSummary.recentEntries.length > 0) {
      const miniTable = document.createElement('div');
      miniTable.className = 'border border-border rounded-[var(--radius)] overflow-hidden';
      miniTable.innerHTML = `
        <table class="table">
          <thead><tr><th>Date</th><th class="num">Amount</th><th>Status</th></tr></thead>
          <tbody>
            ${detail.ledgerSummary.recentEntries.map((e) => `
              <tr>
                <td>${escapeHtml(formatDate(e.date))}</td>
                <td class="num">${escapeHtml(formatMoney(e.amount))}</td>
                <td>${escapeHtml(e.status)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
      ledgerSec.appendChild(miniTable);
    }
    body.appendChild(ledgerSec);

    // Manager decision area (pending + withdrawals.approve)
    if (detail.status === 'pending' && can('withdrawals.approve', shell.session)) {
      const decisionSec = document.createElement('div');
      decisionSec.className = 'space-y-3 pt-3 border-t border-border';
      decisionSec.innerHTML = '<div class="text-[13px] font-medium text-text">Manager review</div>';

      const noteInput = renderTextarea({ rows: 2, placeholder: 'Decision note (mandatory if declining)...' });
      const errEl = document.createElement('p');
      errEl.className = 'field-error hidden';

      const btnRow = document.createElement('div');
      btnRow.className = 'flex items-center gap-2';

      const approveBtn = renderButton({
        label: 'Approve',
        variant: 'primary',
        size: 'sm',
        onClick: async () => {
          errEl.classList.add('hidden');
          try {
            await withdrawalsService.decide(detail.id, { decision: 'approved', note: noteInput.value });
            drawer.close();
            toast('Withdrawal approved');
            refreshAll();
          } catch (err) {
            errEl.textContent = err?.message || 'Unable to approve.';
            errEl.classList.remove('hidden');
          }
        }
      });

      const declineBtn = renderButton({
        label: 'Decline',
        variant: 'danger',
        size: 'sm',
        onClick: async () => {
          errEl.classList.add('hidden');
          try {
            await withdrawalsService.decide(detail.id, { decision: 'declined', note: noteInput.value });
            drawer.close();
            toast('Withdrawal declined');
            refreshAll();
          } catch (err) {
            errEl.textContent = err?.message || 'Unable to decline.';
            errEl.classList.remove('hidden');
          }
        }
      });

      btnRow.append(approveBtn, declineBtn);
      decisionSec.append(renderFormField({ label: 'Review note', control: noteInput }), errEl, btnRow);
      body.appendChild(decisionSec);
    }

    // Payout step (approved + withdrawals.payout)
    if (detail.status === 'approved' && can('withdrawals.payout', shell.session)) {
      const payoutSec = document.createElement('div');
      payoutSec.className = 'space-y-3 pt-3 border-t border-border';
      payoutSec.innerHTML = '<div class="text-[13px] font-medium text-text">Record payout</div>';

      const methodOptions = getPayoutChannelOptions();
      const methodSelect = renderSelect({
        value: detail.channel || withdrawalRules?.payoutChannel || methodOptions[0]?.value || '',
        options: methodOptions
      });
      const refInput = renderInput({ placeholder: 'e.g. TRF-2026-9910 or CASH-RCPT-14' });
      const errEl = document.createElement('p');
      errEl.className = 'field-error hidden';

      const payBtn = renderButton({
        label: 'Mark as paid',
        variant: 'primary',
        size: 'sm',
        onClick: async () => {
          errEl.classList.add('hidden');
          try {
            await withdrawalsService.recordPayout(detail.id, {
              channel: methodSelect.value,
              payoutReference: refInput.value
            });
            drawer.close();
            toast('Withdrawal marked as paid');
            refreshAll();
          } catch (err) {
            errEl.textContent = err?.message || 'Unable to record payout.';
            errEl.classList.remove('hidden');
          }
        }
      });

      payoutSec.append(
        renderFormField({ label: 'Payout method', control: methodSelect }),
        renderFormField({ label: 'Payout reference', required: true, control: refInput }),
        errEl,
        payBtn
      );
      body.appendChild(payoutSec);
    }

    const drawer = openDrawer({
      title: `Withdrawal ${detail.id}`,
      subtitle: `${detail.customer?.name || 'Customer'} · ${formatBookletId(detail.bookletId)}`,
      content: body,
      footer: renderButton({ label: 'Close', variant: 'secondary', size: 'sm', onClick: () => drawer.close() })
    });
  }

  // Date filter toolbar + DataTable
  const dateBar = document.createElement('div');
  dateBar.className = 'card flex flex-wrap items-end gap-3';
  const fromInput = renderDateInput({ value: '' });
  const toInput = renderDateInput({ value: '' });
  fromInput.classList.add('w-auto');
  toInput.classList.add('w-auto');
  const clearBtn = renderButton({
    label: 'Clear dates',
    variant: 'ghost',
    size: 'sm',
    onClick: () => {
      fromInput.value = '';
      toInput.value = '';
      tableApi?.reload();
    }
  });
  dateBar.append(
    renderFormField({ label: 'From date', control: fromInput }),
    renderFormField({ label: 'To date', control: toInput }),
    clearBtn
  );

  fromInput.addEventListener('change', () => tableApi?.reload());
  toInput.addEventListener('change', () => tableApi?.reload());

  tableApi = createDataTable({
    pageSize: 15,
    searchPlaceholder: `Search customer, ${bookletLabel.toLowerCase()}, reference...`,
    filters: [
      {
        key: 'status',
        label: 'Status',
        options: [
          { value: 'pending', label: 'Pending' },
          { value: 'approved', label: 'Approved' },
          { value: 'declined', label: 'Declined' },
          { value: 'paid', label: 'Paid' }
        ]
      },
      {
        key: 'type',
        label: 'Type',
        options: [
          { value: 'matured', label: 'Matured' },
          { value: 'early', label: 'Early' }
        ]
      },
      {
        key: 'agentId',
        label: agentLabel,
        options: agents.map((a) => ({ value: a.id, label: a.name }))
      }
    ],
    columns: [
      { key: 'createdAt', label: 'Requested', type: 'date', sortable: true },
      {
        key: 'customerName',
        label: 'Customer',
        sortable: true,
        render: (v) => {
          const span = document.createElement('span');
          span.className = 'font-medium text-text whitespace-nowrap';
          span.textContent = v || '—';
          return span;
        }
      },
      {
        key: 'bookletId',
        label: bookletLabel,
        sortable: true,
        render: (v) => {
          const span = document.createElement('span');
          span.className = 'font-mono text-[12.5px] text-text whitespace-nowrap';
          span.textContent = formatBookletId(v);
          return span;
        }
      },
      { key: 'type', label: 'Type', sortable: true, render: (v) => (v === 'matured' ? 'Matured' : 'Early') },
      {
        key: 'payable',
        label: 'Payable',
        type: 'money',
        sortable: true,
        render: (v, row) => {
          const wrap = document.createElement('div');
          wrap.className = 'flex flex-col items-end leading-tight';

          const amount = document.createElement('span');
          amount.className = 'font-semibold tabular-nums text-text whitespace-nowrap';
          amount.textContent = formatMoney(v);
          wrap.appendChild(amount);

          const forfeited = Number(row.interestForfeited || 0);
          const earned = Number(row.interestEarned || 0);
          if (forfeited > 0) {
            const sub = document.createElement('span');
            sub.className = 'text-[11px] font-normal text-amber-700 tabular-nums whitespace-nowrap';
            sub.textContent = `−${formatMoney(forfeited)} forfeited`;
            wrap.appendChild(sub);
          } else if (earned > 0) {
            const sub = document.createElement('span');
            sub.className = 'text-[11px] font-normal text-emerald-700 tabular-nums whitespace-nowrap';
            sub.textContent = `+${formatMoney(earned)} ${interestLabel.toLowerCase()}`;
            wrap.appendChild(sub);
          }

          return wrap;
        }
      },
      { key: 'status', label: 'Status', sortable: true, render: (v) => STATUS_LABELS[v] || v }
    ],
    can: (perm) => can(perm, shell.session),
    rowActions: [
      {
        label: 'Review',
        icon: 'eye',
        permission: 'withdrawals.view',
        onClick: (row) => openReviewDrawer(row.id)
      }
    ],
    onRowClick: (row) => openReviewDrawer(row.id),
    exportFilename: 'monieway-withdrawals.csv',
    emptyMessage: 'No withdrawal requests match your filters.',
    fetchData: (params) => withdrawalsService.list({
      ...params,
      filters: {
        ...(params.filters || {}),
        ...(fromInput.value ? { fromDate: fromInput.value } : {}),
        ...(toInput.value ? { toDate: toInput.value } : {})
      }
    })
  });

  await refreshStats();
  shell.contentEl.append(statsHost, dateBar, tableApi.element);
  shell.refreshPermissions();

  on('withdrawals:updated', refreshAll);
}

export const initPage = initWithdrawalsPage;
if (!window.__MW_ADMIN_ROUTER__) initWithdrawalsPage();
