import dayjs from 'dayjs';
import { initAdminShell } from './shell.js';
import {
  createDataTable,
  openDrawer,
  openModal,
  renderButton,
  renderDateInput,
  renderEmptyState,
  renderFormField,
  renderKvList,
  renderMoneyInput,
  renderSearchableSelect,
  renderSelect,
  renderSkeleton,
  renderStatCard,
  renderTabs,
  renderTextarea
} from '../components/index.js';
import { escapeHtml, formatBookletId, formatDate, formatDateTime, formatMoney } from '../core/format.js';
import { can } from '../core/rbac.js';
import { toast } from '../core/ui.js';
import { agentsService, bookletsService, collectionsService, settingsService } from '../services/index.js';

const STATUS_LABELS = {
  posted: 'Posted',
  adjusted: 'Adjusted',
  'pending-adjustment': 'Pending adjustment',
  reversed: 'Reversed'
};

async function initCollectionsPage() {
  const manualEntryBtn = renderButton({
    label: 'Manual entry',
    variant: 'primary',
    size: 'sm',
    icon: 'plus',
    attrs: { 'data-can': 'collections.create' }
  });

  const shell = await initAdminShell({
    pageId: 'collections',
    title: 'Collections',
    subtitle: 'Daily collection ledger, per-agent totals and adjustment approvals',
    breadcrumb: [{ label: 'Admin', href: '/admin/dashboard.html' }, { label: 'Collections' }],
    permission: 'collections.view',
    primaryAction: manualEntryBtn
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
  const collectionLabel = labels.collection || 'Collection';
  const todayStr = dayjs().format('YYYY-MM-DD');

  const params = new URLSearchParams(window.location.search);
  const initialTab = params.get('tab') || 'ledger';

  let reloadLedger = null;
  let reloadDaily = null;
  let reloadAdjustments = null;

  function refreshAllViews() {
    reloadLedger?.();
    reloadDaily?.();
    reloadAdjustments?.();
  }

  async function openEntryDrawer(collectionId) {
    const detail = await collectionsService.getById(collectionId);
    const body = document.createElement('div');
    body.className = 'space-y-5';

    const items = [
      { label: 'Entry ID', value: detail.id },
      { label: 'Date', value: formatDate(detail.date) },
      { label: 'Timestamp', value: formatDateTime(detail.timestamp) },
      { label: bookletLabel, value: formatBookletId(detail.bookletId) },
      { label: 'Customer', value: detail.customer?.name || 'Unknown' },
      { label: agentLabel, value: detail.agent?.name || 'Unknown' },
      { label: 'Amount', value: formatMoney(detail.amount), numeric: true },
      ...(detail.originalAmount !== undefined
        ? [{ label: 'Original amount', value: formatMoney(detail.originalAmount), numeric: true }]
        : []),
      { label: 'Status', value: STATUS_LABELS[detail.status] || detail.status },
      { label: 'Sync state', value: detail.syncState || 'synced' },
      { label: 'Signature / stamp note', value: detail.signatureNote },
      ...(detail.note ? [{ label: 'Entry note', value: detail.note }] : [])
    ];
    body.appendChild(renderKvList({ items }));

    if (detail.adjustments?.length) {
      const adjSec = document.createElement('div');
      adjSec.className = 'space-y-2 pt-3 border-t border-border';
      adjSec.innerHTML = '<div class="text-[13px] font-medium text-text">Adjustment history</div>';
      const list = document.createElement('div');
      list.className = 'divide-y divide-border border border-border rounded-[var(--radius)]';
      for (const a of detail.adjustments) {
        const row = document.createElement('div');
        row.className = 'p-2.5 text-[12px] space-y-0.5';
        row.innerHTML = `
          <div class="font-medium text-text capitalize">${escapeHtml(a.type)} · ${escapeHtml(a.status)}</div>
          <div class="text-text-muted">${escapeHtml(formatMoney(a.originalAmount))} → ${escapeHtml(formatMoney(a.newAmount))} · ${escapeHtml(a.reason)}</div>
          <div class="text-text-muted">${escapeHtml(formatDateTime(a.createdAt))}</div>
        `;
        list.appendChild(row);
      }
      adjSec.appendChild(list);
      body.appendChild(adjSec);
    }

    const auditSec = document.createElement('div');
    auditSec.className = 'space-y-2 pt-3 border-t border-border';
    auditSec.innerHTML = '<div class="text-[13px] font-medium text-text">Audit trail</div>';
    if (!detail.auditEntries?.length) {
      auditSec.appendChild(renderEmptyState({ message: 'No audit log entries recorded for this item.' }));
    } else {
      const list = document.createElement('div');
      list.className = 'divide-y divide-border border border-border rounded-[var(--radius)]';
      for (const au of detail.auditEntries) {
        const row = document.createElement('div');
        row.className = 'p-2.5 text-[12px] space-y-0.5';
        row.innerHTML = `
          <div class="font-medium text-text">${escapeHtml(au.action)}</div>
          <div class="text-text-muted">${escapeHtml(au.actorName)} · ${escapeHtml(formatDateTime(au.timestamp))}</div>
        `;
        list.appendChild(row);
      }
      auditSec.appendChild(list);
    }
    body.appendChild(auditSec);

    const footerActions = [];
    if (detail.status === 'posted' && can('collections.adjust.request', shell.session)) {
      footerActions.push(renderButton({
        label: 'Request adjustment',
        variant: 'secondary',
        size: 'sm',
        onClick: () => {
          drawer.close();
          openRequestAdjustmentModal(detail);
        }
      }));
    }
    footerActions.push(renderButton({
      label: 'Close',
      variant: 'secondary',
      size: 'sm',
      onClick: () => drawer.close()
    }));

    const drawer = openDrawer({
      title: `${collectionLabel} ${detail.id}`,
      subtitle: `${detail.customer?.name || 'Customer'} · ${formatBookletId(detail.bookletId)}`,
      content: body,
      footer: footerActions
    });
  }

  function openRequestAdjustmentModal(entry) {
    const typeSelect = renderSelect({
      value: 'edit',
      options: [
        { value: 'edit', label: 'Edit amount' },
        { value: 'reversal', label: 'Reverse entry (to ₦0)' }
      ]
    });
    const amountMoney = renderMoneyInput({ value: entry.amount });
    const amountField = renderFormField({ label: 'Requested amount', required: true, control: amountMoney.element });
    const reasonInput = renderTextarea({ rows: 2, placeholder: 'Mandatory reason for manager review...' });
    const errEl = document.createElement('p');
    errEl.className = 'field-error hidden';

    typeSelect.addEventListener('change', () => {
      amountField.classList.toggle('hidden', typeSelect.value === 'reversal');
    });

    const body = document.createElement('div');
    body.className = 'space-y-3';
    body.append(
      renderKvList({
        items: [
          { label: bookletLabel, value: formatBookletId(entry.bookletId) },
          { label: 'Original amount', value: formatMoney(entry.amount), numeric: true }
        ]
      }),
      renderFormField({ label: 'Adjustment type', control: typeSelect }),
      amountField,
      renderFormField({ label: 'Reason', required: true, control: reasonInput }),
      errEl
    );

    const submitBtn = renderButton({
      label: 'Submit request',
      variant: 'primary',
      size: 'sm',
      onClick: async () => {
        errEl.classList.add('hidden');
        try {
          await collectionsService.requestAdjustment({
            collectionId: entry.id,
            type: typeSelect.value,
            newAmount: typeSelect.value === 'edit' ? amountMoney.getValue() : 0,
            reason: reasonInput.value
          });
          modal.close();
          toast('Adjustment request submitted');
          refreshAllViews();
        } catch (err) {
          errEl.textContent = err?.message || 'Unable to submit request.';
          errEl.classList.remove('hidden');
        }
      }
    });

    const modal = openModal({
      title: 'Request collection adjustment',
      size: 'sm',
      content: body,
      footer: [
        renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
        submitBtn
      ]
    });
  }

  async function openManualEntryModal() {
    const activeRes = await bookletsService.list({ filters: { status: 'active' }, pageSize: Infinity });
    const activeBooklets = activeRes.items || [];
    if (activeBooklets.length === 0) {
      toast.error('No active booklets found.');
      return;
    }

    const bookletSelect = renderSearchableSelect({
      value: activeBooklets[0].id,
      options: activeBooklets.map((b) => ({
        value: b.id,
        label: `${formatBookletId(b.id)} — ${b.customerName} (${b.agentName})`
      }))
    });
    const dateInput = renderDateInput({ value: todayStr, max: todayStr });
    const amountMoney = renderMoneyInput({ value: activeBooklets[0].dailyAmount || 2000 });
    const reasonInput = renderTextarea({ rows: 2, placeholder: 'Mandatory reason for manual admin entry...' });
    const errEl = document.createElement('p');
    errEl.className = 'field-error hidden';

    const body = document.createElement('div');
    body.className = 'space-y-3';
    body.append(
      renderFormField({ label: bookletLabel, required: true, control: bookletSelect.element }),
      (() => {
        const grid = document.createElement('div');
        grid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
        grid.append(
          renderFormField({ label: 'Collection date', required: true, control: dateInput }),
          renderFormField({ label: 'Amount', required: true, control: amountMoney.element })
        );
        return grid;
      })(),
      renderFormField({ label: 'Reason', required: true, hint: 'Required and logged to audit trail.', control: reasonInput }),
      errEl
    );

    const saveBtn = renderButton({
      label: 'Post manual entry',
      variant: 'primary',
      size: 'sm',
      onClick: async () => {
        errEl.classList.add('hidden');
        const bookletId = bookletSelect.getValue();
        const selectedBooklet = activeBooklets.find((b) => b.id === bookletId);
        saveBtn.disabled = true;
        try {
          await collectionsService.create({
            bookletId,
            agentId: selectedBooklet?.assignedAgentId,
            date: dateInput.value || todayStr,
            amount: amountMoney.getValue(),
            isManual: true,
            reason: reasonInput.value
          });
          modal.close();
          toast('Manual collection entry posted');
          refreshAllViews();
        } catch (err) {
          errEl.textContent = err?.message || 'Unable to post entry.';
          errEl.classList.remove('hidden');
          saveBtn.disabled = false;
        }
      }
    });

    const modal = openModal({
      title: `Manual ${collectionLabel.toLowerCase()} entry`,
      size: 'md',
      content: body,
      footer: [
        renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
        saveBtn
      ]
    });
  }

  manualEntryBtn.addEventListener('click', openManualEntryModal);

  function openAdjustmentDecisionModal(adj, decision) {
    const noteInput = renderTextarea({ rows: 2, placeholder: 'Optional manager review note...' });
    const errEl = document.createElement('p');
    errEl.className = 'field-error hidden';

    const body = document.createElement('div');
    body.className = 'space-y-3';
    body.append(
      renderKvList({
        items: [
          { label: bookletLabel, value: formatBookletId(adj.bookletId) },
          { label: 'Customer', value: adj.customerName },
          { label: agentLabel, value: adj.agentName },
          { label: 'Type', value: adj.type === 'reversal' ? 'Reversal' : 'Edit amount' },
          { label: 'Original amount', value: formatMoney(adj.originalAmount), numeric: true },
          { label: 'Requested amount', value: formatMoney(adj.newAmount), numeric: true },
          { label: 'Agent reason', value: adj.reason }
        ]
      }),
      renderFormField({ label: 'Decision note', control: noteInput }),
      errEl
    );

    const confirmBtn = renderButton({
      label: decision === 'approved' ? 'Approve adjustment' : 'Decline adjustment',
      variant: decision === 'approved' ? 'primary' : 'danger',
      size: 'sm',
      onClick: async () => {
        confirmBtn.disabled = true;
        errEl.classList.add('hidden');
        try {
          await collectionsService.decideAdjustment(adj.id, { decision, note: noteInput.value });
          modal.close();
          toast(decision === 'approved' ? 'Adjustment approved and balances updated' : 'Adjustment declined');
          refreshAllViews();
        } catch (err) {
          errEl.textContent = err?.message || 'Unable to process decision.';
          errEl.classList.remove('hidden');
          confirmBtn.disabled = false;
        }
      }
    });

    const modal = openModal({
      title: decision === 'approved' ? 'Approve adjustment request' : 'Decline adjustment request',
      size: 'sm',
      content: body,
      footer: [
        renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
        confirmBtn
      ]
    });
  }

  // Build Tab 1: Ledger
  function buildLedgerTab() {
    const wrap = document.createElement('div');
    wrap.className = 'space-y-4';

    const kpiGrid = document.createElement('div');
    kpiGrid.className = 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4';

    const rangeRow = document.createElement('div');
    rangeRow.className = 'card px-4 py-3 flex flex-wrap items-center justify-between gap-3';

    let activePreset = 'all';
    const segGroup = document.createElement('div');
    segGroup.className = 'bg-surface-muted p-1 rounded-lg border border-border inline-flex flex-wrap items-center gap-1';

    const fromInput = renderDateInput({ value: '' });
    const toInput = renderDateInput({ value: '' });
    fromInput.classList.add('w-[136px]');
    toInput.classList.add('w-[136px]');
    fromInput.setAttribute('aria-label', 'From date');
    toInput.setAttribute('aria-label', 'To date');

    let tableApi = null;

    const presets = [
      { id: 'all', label: 'All time', from: '', to: '' },
      { id: 'today', label: 'Today', from: todayStr, to: todayStr },
      { id: '7d', label: 'Last 7 days', from: dayjs().subtract(6, 'day').format('YYYY-MM-DD'), to: todayStr },
      { id: 'month', label: 'This month', from: dayjs().startOf('month').format('YYYY-MM-DD'), to: todayStr }
    ];

    const presetBtns = [];
    const syncPresetStyles = () => {
      for (const btn of presetBtns) {
        const active = btn.dataset.preset === activePreset;
        btn.className = [
          'px-2.5 h-7 rounded-md text-[12.5px] transition-colors cursor-pointer',
          active
            ? 'bg-surface text-text font-medium border border-border'
            : 'text-text-muted hover:text-text border border-transparent'
        ].join(' ');
      }
    };

    const dateRight = document.createElement('div');
    dateRight.className = 'flex flex-wrap items-center gap-2';

    const sep = document.createElement('span');
    sep.className = 'text-[12px] text-text-muted';
    sep.textContent = 'to';

    const clearDatesBtn = renderButton({
      label: 'Clear',
      variant: 'ghost',
      size: 'sm',
      icon: 'x',
      onClick: () => {
        activePreset = 'all';
        fromInput.value = '';
        toInput.value = '';
        syncPresetStyles();
        syncClearBtn();
        tableApi?.reload();
      }
    });

    const syncClearBtn = () => {
      clearDatesBtn.classList.toggle('hidden', !(fromInput.value || toInput.value));
    };
    syncClearBtn();

    for (const p of presets) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.preset = p.id;
      btn.textContent = p.label;
      btn.addEventListener('click', () => {
        activePreset = p.id;
        fromInput.value = p.from;
        toInput.value = p.to;
        syncPresetStyles();
        syncClearBtn();
        tableApi?.reload();
      });
      presetBtns.push(btn);
      segGroup.appendChild(btn);
    }
    syncPresetStyles();

    fromInput.addEventListener('change', () => {
      activePreset = '';
      syncPresetStyles();
      syncClearBtn();
      tableApi?.reload();
    });
    toInput.addEventListener('change', () => {
      activePreset = '';
      syncPresetStyles();
      syncClearBtn();
      tableApi?.reload();
    });

    dateRight.append(fromInput, sep, toInput, clearDatesBtn);
    rangeRow.append(segGroup, dateRight);

    tableApi = createDataTable({
      pageSize: 15,
      searchPlaceholder: `Search entry ID, ${bookletLabel.toLowerCase()}, customer or ${agentLabel.toLowerCase()}...`,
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
            { value: 'posted', label: 'Posted' },
            { value: 'adjusted', label: 'Adjusted' },
            { value: 'pending-adjustment', label: 'Pending adjustment' },
            { value: 'reversed', label: 'Reversed' }
          ]
        },
        {
          key: 'packageId',
          label: 'Package',
          options: (packages || []).map((p) => ({ value: p.id, label: p.name }))
        }
      ],
      columns: [
        { key: 'timestamp', label: 'Time', sortable: true, render: (v) => formatDateTime(v) },
        {
          key: 'bookletId',
          label: `${bookletLabel} & customer`,
          sortable: true,
          render: (v, row) => {
            const box = document.createElement('div');
            box.className = 'min-w-0';
            const top = document.createElement('div');
            top.className = 'font-medium text-text tabular-nums whitespace-nowrap';
            top.textContent = formatBookletId(v);
            const sub = document.createElement('div');
            sub.className = 'text-[12px] text-text-muted truncate';
            sub.textContent = row.customerName || '—';
            box.append(top, sub);
            return box;
          }
        },
        { key: 'agentName', label: agentLabel, sortable: true },
        { key: 'amount', label: 'Amount', type: 'money', sortable: true },
        { key: 'status', label: 'Status', sortable: true, render: (v) => STATUS_LABELS[v] || v },
        { key: 'syncState', label: 'Sync', sortable: true }
      ],
      can: (perm) => can(perm, shell.session),
      rowActions: [
        {
          label: 'View entry detail',
          icon: 'eye',
          permission: 'collections.view',
          onClick: (row) => openEntryDrawer(row.id)
        },
        {
          label: 'Request adjustment',
          icon: 'sliders-horizontal',
          permission: 'collections.adjust.request',
          hidden: (row) => row.status !== 'posted',
          onClick: (row) => openRequestAdjustmentModal(row)
        }
      ],
      onRowClick: (row) => openEntryDrawer(row.id),
      exportFilename: 'monieway-collections-ledger.csv',
      emptyMessage: `No ${collectionLabel.toLowerCase()} entries match these filters.`,
      fetchData: async (params) => {
        const res = await collectionsService.list({
          ...params,
          filters: {
            ...(params.filters || {}),
            ...(fromInput.value ? { fromDate: fromInput.value } : {}),
            ...(toInput.value ? { toDate: toInput.value } : {})
          }
        });

        const windowLabel = fromInput.value && toInput.value
          ? `${formatDate(fromInput.value)} – ${formatDate(toInput.value)}`
          : fromInput.value
            ? `From ${formatDate(fromInput.value)}`
            : toInput.value
              ? `Up to ${formatDate(toInput.value)}`
              : 'All time';

        kpiGrid.replaceChildren(
          renderStatCard({
            label: 'Matching entries',
            value: Number(res.total || 0).toLocaleString(),
            subtext: `${res.items?.length || 0} shown on page`,
            icon: 'file-text'
          }),
          renderStatCard({
            label: 'Filtered volume',
            value: formatMoney(res.totalAmount || 0),
            subtext: 'Cumulative filtered total',
            icon: 'wallet'
          }),
          renderStatCard({
            label: 'Current page total',
            value: formatMoney(res.pageTotalAmount || 0),
            subtext: 'Visible entries sum',
            icon: 'bar-chart-2'
          }),
          renderStatCard({
            label: 'Date window',
            value: windowLabel,
            subtext: activePreset === 'all' ? 'Unfiltered period' : 'Active range filter',
            icon: 'calendar'
          })
        );
        return res;
      }
    });

    wrap.prepend(kpiGrid);
    reloadLedger = () => tableApi.reload();
    wrap.append(rangeRow, tableApi.element);
    return wrap;
  }

  // Build Tab 2: Daily grouped view
  function buildDailyTab() {
    const wrap = document.createElement('div');
    wrap.className = 'space-y-4';

    const toolbar = document.createElement('div');
    toolbar.className = 'card flex flex-wrap items-end justify-between gap-3';

    let selectedDate = todayStr;
    const dateInput = renderDateInput({
      value: selectedDate,
      max: todayStr,
      onChange: (val) => {
        if (!val) return;
        selectedDate = val;
        loadDaily();
      }
    });
    dateInput.classList.add('w-auto');

    const lockIndicator = document.createElement('div');
    lockIndicator.className = 'text-[13px] text-text-muted';
    toolbar.append(renderFormField({ label: 'Collection date', control: dateInput }), lockIndicator);

    const contentHost = document.createElement('div');
    contentHost.className = 'space-y-4';

    async function loadDaily() {
      contentHost.replaceChildren(renderSkeleton({ variant: 'card' }));
      const data = await collectionsService.getDailyGrouped(selectedDate);
      lockIndicator.textContent = data.isDayLocked ? 'Reconciliation status: Day locked' : 'Reconciliation status: Day open';

      const stats = document.createElement('div');
      stats.className = 'grid grid-cols-1 sm:grid-cols-3 gap-4';
      const totalPct = data.totalTarget > 0 ? Math.round((data.grandTotal / data.totalTarget) * 100) : 0;
      stats.append(
        renderStatCard({
          label: `Total collected (${formatDate(data.date)})`,
          value: formatMoney(data.grandTotal),
          subtext: `${totalPct}% of ${formatMoney(data.totalTarget)} combined target`,
          progress: totalPct
        }),
        renderStatCard({ label: 'Customer visits', value: String(data.totalVisits), subtext: 'Valid posted entries' }),
        renderStatCard({ label: `Active ${agentLabel.toLowerCase()}s`, value: String(data.groups.filter((g) => g.visits > 0).length), subtext: `Out of ${data.groups.length} agents` })
      );

      const groupsHost = document.createElement('div');
      groupsHost.className = 'space-y-4';

      for (const group of data.groups) {
        const card = document.createElement('section');
        card.className = 'card space-y-3';

        const head = document.createElement('div');
        head.className = 'flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-border';
        head.innerHTML = `
          <div>
            <h3 class="section-title">${escapeHtml(group.agentName)}</h3>
            <p class="text-[12px] text-text-muted">${escapeHtml(group.zone || '')} · ${group.visits} visits</p>
          </div>
          <div class="text-right space-y-1 min-w-[160px]">
            <div class="text-[14px] font-semibold tabular-nums">${escapeHtml(formatMoney(group.totalAmount))} <span class="text-[12px] font-normal text-text-muted">/ ${escapeHtml(formatMoney(group.dailyTarget))} (${group.progressPercent}%)</span></div>
            <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, group.progressPercent)}%"></div></div>
          </div>
        `;
        card.appendChild(head);

        if (group.entries.length === 0) {
          card.appendChild(renderEmptyState({ message: `No entries recorded for ${group.agentName} on this date.` }));
        } else {
          const tableWrap = document.createElement('div');
          tableWrap.className = 'border border-border rounded-[var(--radius)] overflow-x-auto max-h-[260px] overflow-y-auto';
          const table = document.createElement('table');
          table.className = 'table';
          table.innerHTML = `
            <thead>
              <tr>
                <th>Time</th>
                <th>${escapeHtml(bookletLabel)}</th>
                <th>Customer</th>
                <th class="num">Amount</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody></tbody>
          `;
          const tbody = table.querySelector('tbody');
          for (const e of group.entries) {
            const tr = document.createElement('tr');
            tr.className = 'cursor-pointer';
            tr.innerHTML = `
              <td>${escapeHtml(formatDateTime(e.timestamp, 'HH:mm'))}</td>
              <td class="tabular-nums font-medium">${escapeHtml(formatBookletId(e.bookletId))}</td>
              <td>${escapeHtml(e.customerName)}</td>
              <td class="num">${escapeHtml(formatMoney(e.amount))}</td>
              <td>${escapeHtml(STATUS_LABELS[e.status] || e.status)}</td>
            `;
            tr.addEventListener('click', () => openEntryDrawer(e.id));
            tbody.appendChild(tr);
          }
          tableWrap.appendChild(table);
          card.appendChild(tableWrap);
        }

        groupsHost.appendChild(card);
      }

      contentHost.replaceChildren(stats, groupsHost);
    }

    reloadDaily = loadDaily;
    wrap.append(toolbar, contentHost);
    loadDaily();
    return wrap;
  }

  // Build Tab 3: Adjustment requests queue
  function buildAdjustmentsTab() {
    const tableApi = createDataTable({
      pageSize: 15,
      searchPlaceholder: `Search ${bookletLabel.toLowerCase()}, customer, reason or ${agentLabel.toLowerCase()}...`,
      initialFilters: { status: 'pending' },
      filters: [
        {
          key: 'status',
          label: 'Status',
          options: [
            { value: 'pending', label: 'Pending' },
            { value: 'approved', label: 'Approved' },
            { value: 'declined', label: 'Declined' }
          ]
        }
      ],
      columns: [
        { key: 'createdAt', label: 'Requested', sortable: true, render: (v) => formatDateTime(v) },
        { key: 'agentName', label: agentLabel, sortable: true },
        { key: 'bookletId', label: bookletLabel, render: (v) => formatBookletId(v) },
        { key: 'customerName', label: 'Customer' },
        { key: 'type', label: 'Type', render: (v) => (v === 'reversal' ? 'Reversal' : 'Edit') },
        { key: 'originalAmount', label: 'Original', type: 'money', sortable: true },
        { key: 'newAmount', label: 'Requested', type: 'money', sortable: true },
        { key: 'reason', label: 'Reason' },
        { key: 'status', label: 'Status', sortable: true }
      ],
      can: (perm) => can(perm, shell.session),
      rowActions: [
        {
          label: 'View original entry',
          permission: 'collections.view',
          onClick: (row) => openEntryDrawer(row.collectionId)
        },
        {
          label: 'Approve',
          permission: 'collections.reverse.approve',
          hidden: (row) => row.status !== 'pending',
          onClick: (row) => openAdjustmentDecisionModal(row, 'approved')
        },
        {
          label: 'Decline',
          danger: true,
          permission: 'collections.reverse.approve',
          hidden: (row) => row.status !== 'pending',
          onClick: (row) => openAdjustmentDecisionModal(row, 'declined')
        }
      ],
      exportFilename: 'monieway-collection-adjustments.csv',
      emptyMessage: 'No adjustment requests matching this filter.',
      fetchData: (q) => collectionsService.listAdjustments(q)
    });

    reloadAdjustments = () => tableApi.reload();
    return tableApi.element;
  }

  const tabs = renderTabs({
    activeId: initialTab,
    can: (perm) => can(perm, shell.session),
    items: [
      { id: 'ledger', label: `${collectionLabel}s ledger`, content: buildLedgerTab },
      { id: 'daily', label: 'Daily view', content: buildDailyTab },
      { id: 'adjustments', label: 'Adjustment requests', permission: 'collections.view', content: buildAdjustmentsTab }
    ]
  });

  shell.contentEl.appendChild(tabs);
  shell.refreshPermissions();
}

export const initPage = initCollectionsPage;
if (!window.__MW_ADMIN_ROUTER__) initCollectionsPage();
