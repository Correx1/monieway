import dayjs from 'dayjs';
import { initAdminShell } from './shell.js';
import {
  confirmDialog,
  createDataTable,
  openModal,
  renderButton,
  renderCheckbox,
  renderDateInput,
  renderFileInput,
  renderFormField,
  renderInput,
  renderKvList,
  renderMoneyInput,
  renderSearchableSelect,
  renderSelect,
  renderSkeleton,
  renderStatCard,
  renderTabs,
  renderTextarea
} from '../components/index.js';
import { escapeHtml, formatDate, formatMoney } from '../core/format.js';
import { can } from '../core/rbac.js';
import { toast } from '../core/ui.js';
import { agentsService, reconciliationService, settingsService } from '../services/index.js';

const STATUS_LABELS = {
  matched: 'Matched',
  shortfall: 'Shortfall',
  excess: 'Excess',
  pending: 'Pending',
  resolved: 'Resolved'
};

function formatSignedMoney(amount) {
  const num = Number(amount || 0);
  if (num > 0) return `+${formatMoney(num)}`;
  return formatMoney(num);
}

async function initReconciliationPage() {
  const recordDepositBtn = renderButton({
    label: 'Record deposit',
    variant: 'primary',
    size: 'sm',
    attrs: { 'data-can': 'reconciliation.deposit.record' }
  });

  const shell = await initAdminShell({
    pageId: 'reconciliation',
    title: 'Reconciliation',
    subtitle: 'Compare daily scanned collections against bank deposits and resolve variances',
    breadcrumb: [{ label: 'Admin', href: '/admin/dashboard.html' }, { label: 'Reconciliation' }],
    permission: 'reconciliation.view',
    primaryAction: recordDepositBtn
  });

  if (!shell) return;

  const [agentsRes, labels] = await Promise.all([
    agentsService.list({ pageSize: Infinity }),
    settingsService.getGroup('labels')
  ]);
  const agents = agentsRes.items || [];
  const agentLabel = labels.agent || 'Agent';
  const todayStr = dayjs().format('YYYY-MM-DD');

  const summaryHost = document.createElement('div');
  summaryHost.className = 'space-y-4';

  let selectedBoardDate = todayStr;
  let reloadBoard = null;
  let reloadHistory = null;

  async function refreshSummary() {
    const sum = await reconciliationService.getUnresolvedSummary();
    const cards = document.createElement('div');
    cards.className = 'grid grid-cols-1 sm:grid-cols-3 gap-4';
    cards.append(
      renderStatCard({
        label: 'Unresolved shortfalls',
        value: String(sum.shortfallCount),
        subtext: `Total variance: ${formatSignedMoney(sum.totalShortfallVariance)}`
      }),
      renderStatCard({
        label: 'Pending reconciliations',
        value: String(sum.pendingCount),
        subtext: `${sum.excessCount} excess record${sum.excessCount === 1 ? '' : 's'}`
      }),
      renderStatCard({
        label: 'Shortfall policy',
        value: sum.debtTrackingEnabled ? 'Track agent debt' : 'Flag only',
        subtext: 'Configured in Reconciliation Settings'
      })
    );

    const items = [cards];
    if (sum.debtTrackingEnabled) {
      const debtCard = document.createElement('section');
      debtCard.className = 'card space-y-3';
      debtCard.innerHTML = `<h2 class="section-title">${escapeHtml(agentLabel)} shortfall balances</h2>`;
      const tableWrap = document.createElement('div');
      tableWrap.className = 'border border-border rounded-[var(--radius)] overflow-x-auto';
      tableWrap.innerHTML = `
        <table class="table">
          <thead><tr><th>${escapeHtml(agentLabel)}</th><th class="num">Shortfall items</th><th class="num">Shortfall balance</th></tr></thead>
          <tbody>
            ${sum.agentShortfallBalances.map((a) => `
              <tr>
                <td class="font-medium">${escapeHtml(a.agentName)}</td>
                <td class="num">${a.shortfallCount}</td>
                <td class="num">${escapeHtml(formatMoney(a.debtBalance))}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
      debtCard.appendChild(tableWrap);
      items.push(debtCard);
    }

    summaryHost.replaceChildren(...items);
  }

  function refreshAll() {
    refreshSummary();
    reloadBoard?.();
    reloadHistory?.();
  }

  function openRecordDepositModal({ agentId = '', date = selectedBoardDate } = {}) {
    const agentSelect = renderSearchableSelect({
      value: agentId || agents[0]?.id || '',
      options: agents.map((a) => ({ value: a.id, label: `${a.name} — ${a.zone}` }))
    });
    const dateInput = renderDateInput({ value: date || todayStr, max: todayStr });
    const amountMoney = renderMoneyInput({ value: null, placeholder: '175,000' });
    const refInput = renderInput({ placeholder: 'e.g. ZEN-20261203-01' });
    let slipUrl = '';
    const slipInput = renderFileInput({
      label: 'Attach slip image',
      helper: 'Optional bank deposit slip (PNG or JPG)',
      onChange: (_f, dataUrl) => { slipUrl = dataUrl || ''; }
    });
    const noteInput = renderTextarea({ rows: 2, placeholder: 'Optional deposit note...' });
    const errEl = document.createElement('p');
    errEl.className = 'field-error hidden';

    const body = document.createElement('div');
    body.className = 'space-y-3';
    body.append(
      renderFormField({ label: agentLabel, required: true, control: agentSelect.element }),
      (() => {
        const grid = document.createElement('div');
        grid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
        grid.append(
          renderFormField({ label: 'Collection date', required: true, control: dateInput }),
          renderFormField({ label: 'Deposited amount', required: true, control: amountMoney.element })
        );
        return grid;
      })(),
      renderFormField({ label: 'Bank reference', control: refInput }),
      renderFormField({ label: 'Deposit slip', control: slipInput }),
      renderFormField({ label: 'Note', control: noteInput }),
      errEl
    );

    const saveBtn = renderButton({
      label: 'Save deposit',
      variant: 'primary',
      size: 'sm',
      onClick: async () => {
        errEl.classList.add('hidden');
        saveBtn.disabled = true;
        try {
          await reconciliationService.recordDeposit({
            agentId: agentSelect.getValue(),
            date: dateInput.value || todayStr,
            amount: amountMoney.getValue(),
            reference: refInput.value,
            slipUrl,
            note: noteInput.value,
            source: 'manual'
          });
          modal.close();
          toast('Deposit recorded and reconciled');
          refreshAll();
        } catch (err) {
          errEl.textContent = err?.message || 'Unable to record deposit.';
          errEl.classList.remove('hidden');
          saveBtn.disabled = false;
        }
      }
    });

    const modal = openModal({
      title: 'Record bank deposit',
      size: 'md',
      content: body,
      footer: [
        renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
        saveBtn
      ]
    });
  }

  recordDepositBtn.addEventListener('click', () => openRecordDepositModal());

  async function openResolveModal(row) {
    if (!row.id) {
      toast.error('Record a deposit before resolving a variance for this row.');
      return;
    }

    const rules = await settingsService.getGroup('reconciliationRules');
    const debtTracking = rules.shortfallHandling === 'agent_debt' || Boolean(rules.allowAgentDebtTracking);

    const outcomeSelect = renderSelect({
      value: 'resolved',
      options: [
        { value: 'resolved', label: 'Mark resolved' },
        { value: 'shortfall', label: 'Keep flagged as shortfall' }
      ]
    });

    let flagShortfall = row.variance < 0;
    const flagCheck = renderCheckbox({
      label: `Flag as ${agentLabel.toLowerCase()} shortfall`,
      hint: debtTracking
        ? 'Debt tracking is enabled in Settings: shortfall amount adds to agent shortfall balance.'
        : 'Flag-only mode is enabled in Settings: noted on record without debt balance.',
      checked: flagShortfall,
      onChange: (v) => { flagShortfall = v; }
    });

    const noteInput = renderTextarea({
      rows: 2,
      value: row.resolutionNote || '',
      placeholder: 'Mandatory resolution note...'
    });
    const errEl = document.createElement('p');
    errEl.className = 'field-error hidden';

    const body = document.createElement('div');
    body.className = 'space-y-3';
    body.append(
      renderKvList({
        items: [
          { label: agentLabel, value: row.agentName },
          { label: 'Date', value: formatDate(row.date) },
          { label: 'System total', value: formatMoney(row.expectedTotal), numeric: true },
          { label: 'Deposited', value: formatMoney(row.depositedAmount), numeric: true },
          { label: 'Variance', value: formatSignedMoney(row.variance), numeric: true }
        ]
      }),
      renderFormField({ label: 'Resolution outcome', control: outcomeSelect }),
      flagCheck,
      renderFormField({ label: 'Resolution note', required: true, control: noteInput }),
      errEl
    );

    const saveBtn = renderButton({
      label: 'Save resolution',
      variant: 'primary',
      size: 'sm',
      onClick: async () => {
        errEl.classList.add('hidden');
        saveBtn.disabled = true;
        try {
          await reconciliationService.resolveVariance(row.id, {
            resolutionNote: noteInput.value,
            status: outcomeSelect.value,
            flagAgentShortfall: flagShortfall
          });
          modal.close();
          toast('Variance updated');
          refreshAll();
        } catch (err) {
          errEl.textContent = err?.message || 'Unable to resolve variance.';
          errEl.classList.remove('hidden');
          saveBtn.disabled = false;
        }
      }
    });

    const modal = openModal({
      title: 'Resolve reconciliation variance',
      size: 'md',
      content: body,
      footer: [
        renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
        saveBtn
      ]
    });
  }

  function openReopenModal(targetDateOrId, label) {
    const reasonInput = renderTextarea({ rows: 2, placeholder: 'Mandatory reason for reopening locked day...' });
    const errEl = document.createElement('p');
    errEl.className = 'field-error hidden';

    const body = document.createElement('div');
    body.className = 'space-y-3';
    const info = document.createElement('p');
    info.className = 'text-[13px] text-text-muted';
    info.textContent = `Reopening ${label} allows collection edits and deposit adjustments again.`;
    body.append(info, renderFormField({ label: 'Reason', required: true, control: reasonInput }), errEl);

    const saveBtn = renderButton({
      label: 'Reopen day',
      variant: 'primary',
      size: 'sm',
      onClick: async () => {
        errEl.classList.add('hidden');
        saveBtn.disabled = true;
        try {
          await reconciliationService.reopenDay(targetDateOrId, { reason: reasonInput.value });
          modal.close();
          toast('Reconciliation day reopened');
          refreshAll();
        } catch (err) {
          errEl.textContent = err?.message || 'Unable to reopen day.';
          errEl.classList.remove('hidden');
          saveBtn.disabled = false;
        }
      }
    });

    const modal = openModal({
      title: 'Reopen reconciliation day',
      size: 'sm',
      content: body,
      footer: [
        renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
        saveBtn
      ]
    });
  }

  // Tab 1: Daily reconciliation board
  function buildBoardTab() {
    const wrap = document.createElement('div');
    wrap.className = 'space-y-4';

    const toolbar = document.createElement('div');
    toolbar.className = 'card flex flex-wrap items-end justify-between gap-3';

    const dateInput = renderDateInput({
      value: selectedBoardDate,
      max: todayStr,
      onChange: (val) => {
        if (!val) return;
        selectedBoardDate = val;
        loadBoard();
      }
    });
    dateInput.classList.add('w-auto');

    const lockSlot = document.createElement('div');
    lockSlot.className = 'flex items-center gap-3';

    toolbar.append(renderFormField({ label: 'Reconciliation date', control: dateInput }), lockSlot);

    const host = document.createElement('div');
    host.className = 'space-y-4';

    async function loadBoard() {
      host.replaceChildren(renderSkeleton({ variant: 'table', rows: 5 }));
      const [rows, dayStatus] = await Promise.all([
        reconciliationService.getDailyBoard(selectedBoardDate),
        reconciliationService.getDayStatus(selectedBoardDate)
      ]);

      lockSlot.innerHTML = `<span class="text-[13px] text-text-muted">${dayStatus.locked ? 'Day status: Locked' : 'Day status: Open'}</span>`;
      if (can('reconciliation.lock', shell.session)) {
        lockSlot.appendChild(renderButton({
          label: dayStatus.locked ? 'Reopen day' : 'Finalise & lock day',
          variant: dayStatus.locked ? 'secondary' : 'primary',
          size: 'sm',
          onClick: async () => {
            if (dayStatus.locked) {
              openReopenModal(selectedBoardDate, formatDate(selectedBoardDate));
              return;
            }
            const ok = await confirmDialog({
              title: 'Finalise & lock day',
              message: `Lock ${formatDate(selectedBoardDate)}? Further collection edits and deposit entries for this date will be blocked.`,
              confirmLabel: 'Lock day'
            });
            if (!ok) return;
            await reconciliationService.lockDay(selectedBoardDate);
            toast('Reconciliation day locked');
            refreshAll();
          }
        }));
      }

      const systemTotal = rows.reduce((s, r) => s + Number(r.expectedTotal || 0), 0);
      const depositTotal = rows.reduce((s, r) => s + Number(r.depositedAmount || 0), 0);
      const netVariance = depositTotal - systemTotal;
      const matchedCount = rows.filter((r) => r.status === 'matched').length;

      const stats = document.createElement('div');
      stats.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4';
      stats.append(
        renderStatCard({ label: 'System total', value: formatMoney(systemTotal), subtext: 'Sum of scanned collections' }),
        renderStatCard({ label: 'Deposits recorded', value: formatMoney(depositTotal), subtext: 'Bank deposits entered' }),
        renderStatCard({ label: 'Net variance', value: formatSignedMoney(netVariance), subtext: netVariance === 0 ? 'Balanced' : 'Deposit minus system total' }),
        renderStatCard({ label: `Matched ${agentLabel.toLowerCase()}s`, value: `${matchedCount} / ${rows.length}`, subtext: formatDate(selectedBoardDate) })
      );

      const canActOnBoard = can('reconciliation.deposit.record', shell.session) || can('reconciliation.resolve', shell.session);
      const tableCard = document.createElement('section');
      tableCard.className = 'card p-0 overflow-x-auto';
      const table = document.createElement('table');
      table.className = 'table';
      table.innerHTML = `
        <thead>
          <tr>
            <th>${escapeHtml(agentLabel)}</th>
            <th class="num">System total</th>
            <th class="num">Deposit recorded</th>
            <th class="num">Variance</th>
            <th>Status</th>
            <th>Reference / note</th>
            ${canActOnBoard ? '<th class="text-right">Actions</th>' : ''}
          </tr>
        </thead>
        <tbody></tbody>
      `;

      const tbody = table.querySelector('tbody');
      for (const row of rows) {
        const tr = document.createElement('tr');
        const noteText = [row.depositReference, row.resolutionNote || row.depositNote].filter(Boolean).join(' · ') || '—';
        tr.innerHTML = `
          <td><div class="font-medium">${escapeHtml(row.agentName)}</div><div class="text-[12px] text-text-muted">${escapeHtml(row.zone || '')}</div></td>
          <td class="num">${escapeHtml(formatMoney(row.expectedTotal))}</td>
          <td class="num">${escapeHtml(formatMoney(row.depositedAmount))}</td>
          <td class="num font-medium">${escapeHtml(formatSignedMoney(row.variance))}</td>
          <td>${escapeHtml(STATUS_LABELS[row.status] || row.status)}</td>
          <td class="text-text-muted max-w-[240px] truncate">${escapeHtml(noteText)}</td>
          ${canActOnBoard ? '<td class="text-right"></td>' : ''}
        `;

        if (canActOnBoard) {
          const actCell = tr.lastElementChild;
          const btns = document.createElement('div');
          btns.className = 'inline-flex items-center gap-1';

          if (!row.locked && can('reconciliation.deposit.record', shell.session)) {
            btns.appendChild(renderButton({
              label: row.depositId ? 'Update deposit' : 'Record deposit',
              variant: 'ghost',
              size: 'sm',
              onClick: () => openRecordDepositModal({ agentId: row.agentId, date: selectedBoardDate })
            }));
          }

          if (!row.locked && row.id && row.variance !== 0 && can('reconciliation.resolve', shell.session)) {
            btns.appendChild(renderButton({
              label: 'Resolve',
              variant: 'secondary',
              size: 'sm',
              onClick: () => openResolveModal(row)
            }));
          }

          actCell.appendChild(btns);
        }

        tbody.appendChild(tr);
      }

      tableCard.appendChild(table);
      host.replaceChildren(stats, tableCard);
    }

    reloadBoard = loadBoard;
    wrap.append(toolbar, host);
    loadBoard();
    return wrap;
  }

  // Tab 2: History
  function buildHistoryTab() {
    const wrap = document.createElement('div');
    wrap.className = 'space-y-4';

    const rangeRow = document.createElement('div');
    rangeRow.className = 'card flex flex-wrap items-end gap-3';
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
        tableApi.reload();
      }
    });
    rangeRow.append(
      renderFormField({ label: 'From date', control: fromInput }),
      renderFormField({ label: 'To date', control: toInput }),
      clearBtn
    );

    let tableApi = null;
    fromInput.addEventListener('change', () => tableApi?.reload());
    toInput.addEventListener('change', () => tableApi?.reload());

    tableApi = createDataTable({
      pageSize: 15,
      searchPlaceholder: `Search ${agentLabel.toLowerCase()}, date or note...`,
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
            { value: 'matched', label: 'Matched' },
            { value: 'shortfall', label: 'Shortfall' },
            { value: 'excess', label: 'Excess' },
            { value: 'pending', label: 'Pending' },
            { value: 'resolved', label: 'Resolved' }
          ]
        }
      ],
      columns: [
        { key: 'date', label: 'Date', type: 'date', sortable: true },
        { key: 'agentName', label: agentLabel, sortable: true },
        { key: 'expectedTotal', label: 'Expected', type: 'money', sortable: true },
        { key: 'depositedAmount', label: 'Deposited', type: 'money', sortable: true },
        { key: 'variance', label: 'Variance', align: 'right', sortable: true, render: (v) => formatSignedMoney(v) },
        { key: 'status', label: 'Status', sortable: true, render: (v) => STATUS_LABELS[v] || v },
        { key: 'locked', label: 'Day lock', render: (v) => (v ? 'Locked' : 'Open') },
        { key: 'resolutionNote', label: 'Note' }
      ],
      can: (perm) => can(perm, shell.session),
      rowActions: [
        {
          label: 'Resolve variance',
          permission: 'reconciliation.resolve',
          hidden: (row) => row.locked || row.variance === 0,
          onClick: (row) => openResolveModal(row)
        },
        {
          label: 'Lock record',
          permission: 'reconciliation.lock',
          hidden: (row) => row.locked,
          onClick: async (row) => {
            await reconciliationService.lockDay(row.id);
            toast('Record locked');
            refreshAll();
          }
        },
        {
          label: 'Reopen record',
          permission: 'reconciliation.lock',
          hidden: (row) => !row.locked,
          onClick: (row) => openReopenModal(row.id, `${row.agentName} (${formatDate(row.date)})`)
        }
      ],
      exportFilename: 'monieway-reconciliation-history.csv',
      emptyMessage: 'No reconciliation history matches your filters.',
      fetchData: (params) => reconciliationService.listReconciliations({
        ...params,
        filters: {
          ...(params.filters || {}),
          ...(fromInput.value ? { fromDate: fromInput.value } : {}),
          ...(toInput.value ? { toDate: toInput.value } : {})
        }
      })
    });

    reloadHistory = () => tableApi.reload();
    wrap.append(rangeRow, tableApi.element);
    return wrap;
  }

  await refreshSummary();

  const tabs = renderTabs({
    can: (perm) => can(perm, shell.session),
    items: [
      { id: 'board', label: 'Daily board', content: buildBoardTab },
      { id: 'history', label: 'History', content: buildHistoryTab }
    ]
  });

  shell.contentEl.append(summaryHost, tabs);
  shell.refreshPermissions();
}

export const initPage = initReconciliationPage;
if (!window.__MW_ADMIN_ROUTER__) initReconciliationPage();
