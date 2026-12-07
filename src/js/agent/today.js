import dayjs from 'dayjs';
import { initAgentShell, navigateAgent } from './shell.js';
import { openAdjustmentRequestModal } from './adjustment-modal.js';
import {
  renderButton,
  renderEmptyState,
  renderErrorState,
  renderFileInput,
  renderFormField,
  renderInput,
  renderKvList,
  renderMoneyInput,
  renderSkeleton,
  renderTabs
} from '../components/index.js';
import { escapeHtml, formatBookletId, formatDate, formatMoney } from '../core/format.js';
import { can } from '../core/rbac.js';
import { on } from '../core/store.js';
import { toast } from '../core/ui.js';
import { agentsService, collectionsService, reconciliationService } from '../services/index.js';

const ENTRY_STATUS_LABELS = {
  posted: 'Posted',
  adjusted: 'Adjusted',
  reversed: 'Reversed',
  'pending-adjustment': 'Pending approval'
};

const DEPOSIT_STATUS_LABELS = {
  matched: 'Matched',
  shortfall: 'Shortfall',
  excess: 'Excess',
  pending: 'Pending deposit'
};

async function initTodayPage() {
  const shell = await initAgentShell({
    pageId: 'today',
    title: 'Today & history',
    permission: 'collections.view'
  });
  if (!shell) return;

  const { contentEl, session } = shell;
  const todayStr = dayjs().format('YYYY-MM-DD');
  const params = new URLSearchParams(window.location.search);
  const initialTab = params.get('tab') || 'entries';
  const canAdjust = can('agent_app.adjust.request', session) || can('collections.adjust.request', session);
  const canDeposit = can('reconciliation.deposit.record', session);

  const tabsHost = document.createElement('div');
  contentEl.appendChild(tabsHost);

  function buildEntriesTab() {
    const panel = document.createElement('div');
    panel.className = 'space-y-4';

    async function load() {
      panel.replaceChildren(renderSkeleton({ variant: 'card', rows: 4 }));
      try {
        const [summary, entriesRes] = await Promise.all([
          agentsService.getPerformance(session.userId, todayStr),
          collectionsService.list({
            filters: { agentId: session.userId, fromDate: todayStr, toDate: todayStr },
            sortBy: 'timestamp',
            sortDir: 'desc',
            pageSize: 100
          })
        ]);

        const entries = entriesRes.items || [];
        const collected = Number(summary.totalCollected || 0);
        const target = Number(summary.dailyTarget || 0);
        const pct = target > 0 ? Math.round((collected / target) * 100) : 0;

        panel.innerHTML = '';

        const headCard = document.createElement('section');
        headCard.className = 'card p-4 space-y-2';
        headCard.innerHTML = `
          <div class="text-[12px] text-text-muted">${escapeHtml(formatDate(todayStr, 'dddd, DD MMM YYYY'))}</div>
          <div class="flex items-baseline justify-between gap-2">
            <div class="text-[22px] font-semibold text-text tabular-nums">${escapeHtml(formatMoney(collected))}</div>
            <div class="text-[13px] text-text-muted tabular-nums">Target ${escapeHtml(formatMoney(target))} (${pct}%)</div>
          </div>
          <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, pct)}%"></div></div>
        `;
        panel.appendChild(headCard);

        if (entries.length === 0) {
          panel.appendChild(renderEmptyState({
            title: 'No entries today',
            message: 'Scan a booklet QR code to record your first collection for today.',
            actionLabel: can('collections.create', session) ? 'Scan booklet' : '',
            onAction: can('collections.create', session) ? () => { navigateAgent('/agent/scan.html'); } : null
          }));
          return;
        }

        const listCard = document.createElement('section');
        listCard.className = 'card p-0 divide-y divide-border overflow-hidden';

        for (const entry of entries) {
          const row = document.createElement('div');
          row.className = 'p-3.5 flex items-center justify-between gap-3';

          const left = document.createElement('div');
          left.className = 'min-w-0 space-y-0.5';
          left.innerHTML = `
            <div class="text-[14px] font-medium text-text truncate">${escapeHtml(entry.customerName)}</div>
            <div class="text-[12px] text-text-muted tabular-nums">
              ${escapeHtml(formatBookletId(entry.bookletId))} · ${escapeHtml(ENTRY_STATUS_LABELS[entry.status] || entry.status)} · ${entry.syncState === 'queued' ? 'Queued' : 'Synced'}
            </div>
          `;

          const right = document.createElement('div');
          right.className = 'flex items-center gap-2 shrink-0';

          const amt = document.createElement('span');
          amt.className = `text-[14px] font-semibold tabular-nums ${entry.status === 'reversed' ? 'line-through text-text-muted' : 'text-text'}`;
          amt.textContent = formatMoney(entry.amount);
          right.appendChild(amt);

          if (canAdjust && entry.status !== 'reversed' && entry.status !== 'pending-adjustment') {
            right.appendChild(renderButton({
              label: 'Edit',
              variant: 'ghost',
              size: 'sm',
              className: 'min-h-[36px]',
              onClick: () => openAdjustmentRequestModal({ entry, onSubmitted: load })
            }));
          }

          row.append(left, right);
          listCard.appendChild(row);
        }

        panel.appendChild(listCard);
      } catch (err) {
        panel.replaceChildren(renderErrorState({
          title: "Unable to load today's entries",
          message: err?.message || 'An unexpected error occurred.',
          onRetry: load
        }));
      }
    }

    on('collections:synced', load);
    on('collections:adjusted', load);
    load();
    return panel;
  }

  function buildEodTab() {
    const panel = document.createElement('div');
    panel.className = 'space-y-4';

    async function load() {
      panel.replaceChildren(renderSkeleton({ variant: 'card', rows: 4 }));
      try {
        const [entriesRes, board] = await Promise.all([
          collectionsService.list({
            filters: { agentId: session.userId, fromDate: todayStr, toDate: todayStr },
            pageSize: 200
          }),
          reconciliationService.getDailyBoard(todayStr)
        ]);

        const entries = (entriesRes.items || []).filter((e) => e.status !== 'reversed');
        const expectedTotal = entries.reduce((s, e) => s + Number(e.amount || 0), 0);
        const rec = board.find((r) => r.agentId === session.userId);

        const byPkg = new Map();
        for (const e of entries) {
          const name = e.packageName || 'Other';
          const curr = byPkg.get(name) || { name, visits: 0, total: 0 };
          curr.visits += 1;
          curr.total += Number(e.amount || 0);
          byPkg.set(name, curr);
        }

        panel.innerHTML = '';

        // Summary card
        const sumCard = document.createElement('section');
        sumCard.className = 'card p-4 space-y-3';
        sumCard.innerHTML = `<div class="text-[14px] font-semibold text-text">End of day summary (${escapeHtml(formatDate(todayStr))})</div>`;
        sumCard.appendChild(renderKvList({
          items: [
            { label: 'Total cash to deposit', value: formatMoney(expectedTotal) },
            { label: 'Customer visits', value: String(entries.length) },
            { label: 'Recorded deposit', value: formatMoney(rec?.depositedAmount || 0) },
            { label: 'Variance', value: formatMoney(rec?.variance ?? -expectedTotal) },
            { label: 'Reconciliation status', value: DEPOSIT_STATUS_LABELS[rec?.status || 'pending'] || 'Pending deposit' }
          ]
        }));
        panel.appendChild(sumCard);

        // Per-package breakdown
        const pkgCard = document.createElement('section');
        pkgCard.className = 'card p-4 space-y-2';
        pkgCard.innerHTML = '<div class="text-[14px] font-semibold text-text">Breakdown by package</div>';
        if (byPkg.size === 0) {
          pkgCard.innerHTML += '<p class="text-[13px] text-text-muted">No posted collections for today yet.</p>';
        } else {
          const tableWrap = document.createElement('div');
          tableWrap.className = 'border border-border rounded-[var(--radius)] overflow-x-auto';
          tableWrap.innerHTML = `
            <table class="table">
              <thead><tr><th>Package</th><th class="num">Visits</th><th class="num">Collected</th></tr></thead>
              <tbody>
                ${Array.from(byPkg.values()).map((r) => `
                  <tr>
                    <td class="font-medium">${escapeHtml(r.name)}</td>
                    <td class="num">${r.visits}</td>
                    <td class="num">${escapeHtml(formatMoney(r.total))}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          `;
          pkgCard.appendChild(tableWrap);
        }
        panel.appendChild(pkgCard);

        // Deposit record form
        if (canDeposit && !rec?.locked) {
          const depCard = document.createElement('section');
          depCard.className = 'card p-4 space-y-3';
          depCard.innerHTML = `
            <div class="space-y-0.5">
              <div class="text-[14px] font-semibold text-text">Record bank deposit</div>
              <p class="text-[12px] text-text-muted">Submitted deposits appear directly on your supervisor's reconciliation board.</p>
            </div>
          `;

          const amtIn = renderMoneyInput({ value: expectedTotal || '' });
          amtIn.input.classList.add('min-h-[44px]');
          const refIn = renderInput({ placeholder: 'e.g. ZEN-991042' });
          refIn.classList.add('min-h-[44px]');
          let slipUrl = '';
          const slipIn = renderFileInput({
            accept: 'image/*',
            label: 'Upload teller / slip photo (optional)',
            helper: 'PNG or JPG',
            onChange: (_f, dataUrl) => { slipUrl = dataUrl || ''; }
          });
          const noteIn = renderInput({ placeholder: 'Optional deposit note' });
          noteIn.classList.add('min-h-[44px]');

          const errEl = document.createElement('p');
          errEl.className = 'field-error hidden';

          const saveBtn = renderButton({
            label: 'Submit deposit record',
            variant: 'primary',
            type: 'submit',
            className: 'w-full min-h-[48px]'
          });

          const form = document.createElement('form');
          form.className = 'space-y-3';
          form.append(
            renderFormField({ label: 'Amount deposited (NGN)', required: true, control: amtIn.element }),
            renderFormField({ label: 'Bank reference', required: true, control: refIn }),
            renderFormField({ label: 'Deposit slip photo', control: slipIn }),
            renderFormField({ label: 'Note', control: noteIn }),
            errEl,
            saveBtn
          );

          form.addEventListener('submit', async (e) => {
            e.preventDefault();
            errEl.classList.add('hidden');
            const amt = Number(amtIn.getValue() || 0);
            const ref = refIn.value.trim();
            if (!amt || amt <= 0 || !ref) {
              errEl.textContent = 'Deposit amount and bank reference are required.';
              errEl.classList.remove('hidden');
              return;
            }
            saveBtn.disabled = true;
            try {
              await reconciliationService.recordDeposit({
                agentId: session.userId,
                date: todayStr,
                amount: amt,
                reference: ref,
                slipUrl,
                note: noteIn.value.trim(),
                source: 'agent_app'
              });
              toast.success('Bank deposit recorded');
              await load();
            } catch (err) {
              errEl.textContent = err?.message || 'Unable to record deposit.';
              errEl.classList.remove('hidden');
              saveBtn.disabled = false;
            }
          });

          depCard.appendChild(form);
          panel.appendChild(depCard);
        } else if (rec?.locked) {
          const lockCard = document.createElement('section');
          lockCard.className = 'card p-4 text-[13px] text-text-muted';
          lockCard.textContent = 'Today has been locked by management and can no longer be edited.';
          panel.appendChild(lockCard);
        }
      } catch (err) {
        panel.replaceChildren(renderErrorState({
          title: 'Unable to load end of day summary',
          message: err?.message || 'An unexpected error occurred.',
          onRetry: load
        }));
      }
    }

    load();
    return panel;
  }

  function buildHistoryTab() {
    const panel = document.createElement('div');
    panel.className = 'space-y-3';

    async function load() {
      panel.replaceChildren(renderSkeleton({ variant: 'lines', rows: 6 }));
      try {
        const [days, recRes] = await Promise.all([
          agentsService.getDailyCollections(session.userId),
          reconciliationService.listReconciliations({ filters: { agentId: session.userId }, pageSize: 120 })
        ]);
        const recMap = new Map((recRes.items || []).map((r) => [r.date, r]));

        if (!days || days.length === 0) {
          panel.replaceChildren(renderEmptyState({ message: 'No historical collections recorded yet.' }));
          return;
        }

        const listCard = document.createElement('section');
        listCard.className = 'card p-0 divide-y divide-border overflow-hidden';

        for (const day of days.slice(0, 60)) {
          const rec = recMap.get(day.date);
          const statusLabel = DEPOSIT_STATUS_LABELS[rec?.status || 'pending'] || 'Pending deposit';

          const row = document.createElement('div');
          row.className = 'p-3.5 flex items-center justify-between gap-3';
          row.innerHTML = `
            <div class="min-w-0 space-y-0.5">
              <div class="text-[14px] font-medium text-text">${escapeHtml(formatDate(day.date))}</div>
              <div class="text-[12px] text-text-muted">${day.visits} visits · ${day.progressPercent}% of target · ${escapeHtml(statusLabel)}</div>
            </div>
            <div class="text-right shrink-0 tabular-nums">
              <div class="text-[14px] font-semibold text-text">${escapeHtml(formatMoney(day.totalAmount))}</div>
              ${rec?.depositedAmount ? `<div class="text-[11px] text-text-muted">Dep ${escapeHtml(formatMoney(rec.depositedAmount))}</div>` : ''}
            </div>
          `;
          listCard.appendChild(row);
        }

        panel.replaceChildren(listCard);
      } catch (err) {
        panel.replaceChildren(renderErrorState({
          title: 'Unable to load history',
          message: err?.message || 'An unexpected error occurred.',
          onRetry: load
        }));
      }
    }

    load();
    return panel;
  }

  tabsHost.replaceChildren(renderTabs({
    activeId: initialTab,
    items: [
      { id: 'entries', label: 'Today', content: buildEntriesTab },
      { id: 'eod', label: 'End of day', content: buildEodTab },
      { id: 'history', label: 'History', content: buildHistoryTab }
    ]
  }));
}

export const initPage = initTodayPage;
if (!window.__MW_AGENT_ROUTER__) initTodayPage();
