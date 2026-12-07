import dayjs from 'dayjs';
import { initAgentShell, navigateAgent } from './shell.js';
import { openAdjustmentRequestModal } from './adjustment-modal.js';
import { isOfflineMode } from './offline.js';
import {
  openModal,
  renderButton,
  renderCheckbox,
  renderEmptyState,
  renderErrorState,
  renderFormField,
  renderInput,
  renderKvList,
  renderMoneyInput,
  renderSkeleton
} from '../components/index.js';
import { t } from '../core/config.js';
import { escapeHtml, formatBookletId, formatDate, formatMoney } from '../core/format.js';
import { can } from '../core/rbac.js';
import { toast } from '../core/ui.js';
import { bookletsService, collectionsService, settingsService } from '../services/index.js';

const ENTRY_STATUS_LABELS = {
  posted: 'Posted',
  adjusted: 'Adjusted',
  reversed: 'Reversed',
  'pending-adjustment': 'Pending approval'
};

function renderPassportAvatar(customer) {
  if (customer?.photoUrl) {
    const img = document.createElement('img');
    img.src = customer.photoUrl;
    img.alt = customer.name;
    img.className = 'w-14 h-14 rounded-[var(--radius)] object-cover border border-border bg-surface-muted shrink-0';
    return img;
  }
  const initials = String(customer?.name || 'C')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] || '')
    .join('')
    .toUpperCase();
  const box = document.createElement('div');
  box.className = 'w-14 h-14 rounded-[var(--radius)] border border-border bg-surface-muted text-text font-semibold text-[16px] flex items-center justify-center shrink-0';
  box.textContent = initials || 'C';
  return box;
}

async function initCollectPage() {
  const shell = await initAgentShell({
    pageId: 'scan',
    title: `Collect ${t('savings', { lower: true }) || 'savings'}`,
    permission: 'collections.create'
  });
  if (!shell) return;

  const { contentEl, session } = shell;
  const params = new URLSearchParams(window.location.search);
  const bookletId = String(params.get('bookletId') || '').trim().toUpperCase();

  if (!bookletId) {
    contentEl.replaceChildren(renderEmptyState({
      title: 'No booklet selected',
      message: 'Scan a QR booklet or enter a booklet ID first.',
      actionLabel: 'Go to scan',
      onAction: () => { navigateAgent('/agent/scan.html'); }
    }));
    return;
  }

  const todayStr = dayjs().format('YYYY-MM-DD');
  const bookletLabel = t('booklet') || 'Booklet';
  const collectionLabel = t('collection') || 'Collection';

  const headerHost = document.createElement('div');
  const formHost = document.createElement('div');
  const historyHost = document.createElement('div');
  contentEl.append(headerHost, formHost, historyHost);

  let state = { booklet: null, settings: null, hasToday: false, entries: [] };

  async function loadAll() {
    headerHost.replaceChildren(renderSkeleton({ variant: 'card', rows: 3 }));
    try {
      const [booklet, settings, hasToday, ledger] = await Promise.all([
        bookletsService.getById(bookletId),
        settingsService.getAll(),
        collectionsService.hasCollectionToday(bookletId, todayStr),
        bookletsService.getLedger(bookletId)
      ]);
      state = {
        booklet,
        settings,
        hasToday,
        entries: (ledger.entries || []).slice(0, 5)
      };

      renderBookletHeader();
      renderCollectionForm();
      renderRecentEntries();
    } catch (err) {
      headerHost.replaceChildren(renderErrorState({
        title: `Unable to load ${bookletLabel.toLowerCase()}`,
        message: err?.message || 'An unexpected error occurred.',
        onRetry: loadAll
      }));
      formHost.innerHTML = '';
      historyHost.innerHTML = '';
    }
  }

  function renderBookletHeader() {
    const { booklet } = state;
    const cus = booklet.customer || {};
    const cont = booklet.continuity || { missedDays: 0, isBroken: false };

    const card = document.createElement('section');
    card.className = 'card p-4 space-y-3';

    const top = document.createElement('div');
    top.className = 'flex items-start gap-3';
    top.appendChild(renderPassportAvatar(cus));

    const meta = document.createElement('div');
    meta.className = 'min-w-0 flex-1 space-y-0.5';
    meta.innerHTML = `
      <div class="text-[16px] font-semibold text-text truncate">${escapeHtml(cus.name || 'Customer')}</div>
      <div class="text-[13px] text-text-muted tabular-nums">${escapeHtml(formatBookletId(booklet.id))} · ${escapeHtml(booklet.packageName)} (${booklet.termMonths}m)</div>
      <div class="text-[12px] ${cont.isBroken ? 'text-danger' : 'text-text-muted'}">
        ${cont.missedDays} missed working ${cont.missedDays === 1 ? 'day' : 'days'} · ${cont.isBroken ? 'Continuity broken' : 'Continuous'}
      </div>
    `;
    top.appendChild(meta);

    const figures = document.createElement('div');
    figures.className = 'grid grid-cols-2 gap-2.5 pt-3 border-t border-border';
    figures.innerHTML = `
      <div class="p-2.5 border border-border rounded-[var(--radius)]">
        <div class="text-[11px] text-text-muted">Running balance</div>
        <div class="text-[18px] font-semibold text-text tabular-nums">${escapeHtml(formatMoney(booklet.balance))}</div>
      </div>
      <div class="p-2.5 border border-border rounded-[var(--radius)]">
        <div class="text-[11px] text-text-muted">Expected today</div>
        <div class="text-[18px] font-semibold text-text tabular-nums">${escapeHtml(booklet.dailyAmount ? formatMoney(booklet.dailyAmount) : 'Flexible')}</div>
      </div>
    `;

    card.append(top, figures);
    headerHost.replaceChildren(card);
  }

  function renderSuccessCard(created, newBalance) {
    const isQueued = created.syncState === 'queued';
    const card = document.createElement('section');
    card.className = 'card p-4 space-y-4 border-accent';
    card.innerHTML = `
      <div class="space-y-1">
        <div class="text-[12px] font-medium uppercase tracking-wide text-accent">${escapeHtml(collectionLabel)} recorded</div>
        <div class="text-[22px] font-semibold text-text tabular-nums">${escapeHtml(formatMoney(created.amount))}</div>
        <div class="text-[13px] text-text-muted">
          New running balance: <span class="font-semibold text-text tabular-nums">${escapeHtml(formatMoney(newBalance))}</span> ·
          ${isQueued ? 'Queued offline for sync' : 'Synced to ledger'}
        </div>
      </div>
      <div class="p-3 border border-border rounded-[var(--radius)] bg-surface-muted text-[13px] text-text space-y-1">
        <div class="font-semibold">Stamp reminder</div>
        <p class="text-text-muted">Stamp and sign the customer's physical ${escapeHtml(bookletLabel.toLowerCase())} (${escapeHtml(formatBookletId(state.booklet.id))}) for today (${escapeHtml(formatDate(todayStr))}).</p>
      </div>
    `;

    const btnRow = document.createElement('div');
    btnRow.className = 'grid grid-cols-1 sm:grid-cols-2 gap-2.5';
    btnRow.appendChild(renderButton({
      label: 'Next scan',
      variant: 'primary',
      icon: 'qr-code',
      className: 'w-full min-h-[48px]',
      onClick: () => { navigateAgent('/agent/scan.html'); }
    }));
    btnRow.appendChild(renderButton({
      label: 'Back to Home',
      variant: 'secondary',
      className: 'w-full min-h-[48px]',
      onClick: () => { navigateAgent('/agent/index.html'); }
    }));

    card.appendChild(btnRow);
    formHost.replaceChildren(card);
  }

  function renderCollectionForm() {
    const { booklet, settings, hasToday } = state;
    const colRules = settings.collectionRules || {};
    const pkg = booklet.packageConfig || {};

    if (booklet.status !== 'active' && booklet.status !== 'matured') {
      formHost.replaceChildren(renderEmptyState({
        message: `This ${bookletLabel.toLowerCase()} is "${booklet.status}" and cannot accept collections.`
      }));
      return;
    }

    const card = document.createElement('section');
    card.className = 'card p-4 space-y-4';

    const minLimit = Math.max(Number(colRules.minAmount || 0), Number(pkg.minDailyAmount || 0)) || 0;
    const maxCandidates = [colRules.maxAmount, pkg.maxDailyAmount, pkg.dailyCeiling].filter((x) => x !== null && x !== undefined && Number(x) > 0).map(Number);
    const maxLimit = maxCandidates.length > 0 ? Math.min(...maxCandidates) : null;

    const hintParts = [];
    if (minLimit > 0) hintParts.push(`Min ${formatMoney(minLimit)}`);
    if (maxLimit !== null) hintParts.push(`Max ${formatMoney(maxLimit)}`);

    let dupConfirmed = !hasToday;
    if (hasToday) {
      const warnBox = document.createElement('div');
      warnBox.className = 'p-3 border border-border rounded-[var(--radius)] bg-surface-muted space-y-2 text-[13px]';
      warnBox.innerHTML = `<div class="font-medium text-text">Duplicate check: already collected today</div><p class="text-text-muted">A ${escapeHtml(collectionLabel.toLowerCase())} for this ${escapeHtml(bookletLabel.toLowerCase())} already exists on ${escapeHtml(formatDate(todayStr))}.</p>`;
      if (colRules.warnDuplicateSameDay !== false) {
        warnBox.appendChild(renderCheckbox({
          label: 'Confirm additional same-day collection',
          checked: false,
          onChange: (checked) => { dupConfirmed = checked; }
        }));
      } else {
        dupConfirmed = true;
      }
      card.appendChild(warnBox);
    }

    const moneyInput = renderMoneyInput({
      value: booklet.dailyAmount || '',
      placeholder: 'Enter amount'
    });
    moneyInput.input.classList.add('min-h-[48px]', 'text-[18px]', 'font-semibold');

    const noteInput = renderInput({
      placeholder: colRules.requireStampNote
        ? 'Required physical stamp/receipt note'
        : 'Optional note (e.g. cash counted at stall)'
    });
    noteInput.classList.add('min-h-[44px]');

    const errEl = document.createElement('p');
    errEl.className = 'field-error hidden';

    const offlineNote = document.createElement('p');
    offlineNote.className = 'text-[12px] text-text-muted';
    offlineNote.textContent = isOfflineMode()
      ? 'Offline mode is ON: this entry will queue locally and sync when you switch online.'
      : 'Online: this entry writes directly to the synced ledger.';

    const submitBtn = renderButton({
      label: `Record ${collectionLabel.toLowerCase()}`,
      variant: 'primary',
      type: 'submit',
      className: 'w-full min-h-[48px] text-[15px]'
    });

    const form = document.createElement('form');
    form.className = 'space-y-3';
    form.append(
      renderFormField({
        label: 'Amount collected (NGN)',
        required: true,
        hint: hintParts.join(' · ') || 'Enter cash received from customer',
        control: moneyInput.element
      }),
      renderFormField({
        label: colRules.requireStampNote ? 'Stamp note' : 'Note',
        required: Boolean(colRules.requireStampNote),
        control: noteInput
      }),
      offlineNote,
      errEl,
      submitBtn
    );

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      errEl.classList.add('hidden');

      if (!dupConfirmed) {
        errEl.textContent = 'Please confirm adding another entry on the same day.';
        errEl.classList.remove('hidden');
        return;
      }

      const amount = Number(moneyInput.getValue() || 0);
      if (!Number.isFinite(amount) || amount <= 0) {
        errEl.textContent = 'Enter a valid collection amount greater than zero.';
        errEl.classList.remove('hidden');
        return;
      }
      if (minLimit > 0 && amount < minLimit) {
        errEl.textContent = `Amount cannot be below ${formatMoney(minLimit)}.`;
        errEl.classList.remove('hidden');
        return;
      }
      if (maxLimit !== null && amount > maxLimit) {
        errEl.textContent = `Amount cannot exceed ${formatMoney(maxLimit)}.`;
        errEl.classList.remove('hidden');
        return;
      }
      const note = noteInput.value.trim();
      if (colRules.requireStampNote && !note) {
        errEl.textContent = 'A physical booklet stamp note is required by Settings.';
        errEl.classList.remove('hidden');
        return;
      }

      const newRunningTotal = Number(booklet.balance || 0) + amount;
      const syncState = isOfflineMode() ? 'queued' : 'synced';

      const summary = renderKvList({
        items: [
          { label: 'Customer', value: booklet.customer?.name || '—' },
          { label: bookletLabel, value: formatBookletId(booklet.id) },
          { label: 'Collecting now', value: formatMoney(amount) },
          { label: 'Previous balance', value: formatMoney(booklet.balance) },
          { label: 'New running total', value: formatMoney(newRunningTotal) },
          { label: 'Sync mode', value: syncState === 'queued' ? 'Queued offline' : 'Synced immediately' }
        ]
      });

      const confirmModal = openModal({
        title: `Confirm ${collectionLabel.toLowerCase()}`,
        size: 'sm',
        content: summary,
        footer: [
          renderButton({
            label: 'Back',
            variant: 'secondary',
            className: 'min-h-[44px]',
            onClick: () => confirmModal.close()
          }),
          renderButton({
            label: 'Confirm & save',
            variant: 'primary',
            className: 'min-h-[44px]',
            onClick: async () => {
              try {
                const created = await collectionsService.create({
                  bookletId: booklet.id,
                  agentId: session.userId,
                  amount,
                  date: todayStr,
                  syncState,
                  reason: note,
                  signatureNote: note || 'Customer signed & booklet stamped'
                });
                confirmModal.close();
                await shell.refreshConnectivityUi();
                const updatedBooklet = await bookletsService.getById(bookletId);
                const updatedLedger = await bookletsService.getLedger(bookletId);
                state.booklet = updatedBooklet;
                state.entries = (updatedLedger.entries || []).slice(0, 5);
                renderBookletHeader();
                renderSuccessCard(created, updatedBooklet.balance);
                renderRecentEntries();
              } catch (err) {
                confirmModal.close();
                errEl.textContent = err?.message || 'Failed to record collection.';
                errEl.classList.remove('hidden');
              }
            }
          })
        ]
      });
    });

    card.appendChild(form);
    formHost.replaceChildren(card);
  }

  function renderRecentEntries() {
    const canAdjust = can('agent_app.adjust.request', session) || can('collections.adjust.request', session);
    const card = document.createElement('section');
    card.className = 'card p-4 space-y-3';
    card.innerHTML = `<div class="text-[14px] font-semibold text-text">Last 5 entries</div>`;

    if (state.entries.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'text-[13px] text-text-muted';
      empty.textContent = `No ${collectionLabel.toLowerCase()} entries recorded for this ${bookletLabel.toLowerCase()} yet.`;
      card.appendChild(empty);
      historyHost.replaceChildren(card);
      return;
    }

    const list = document.createElement('div');
    list.className = 'divide-y divide-border border border-border rounded-[var(--radius)]';

    for (const entry of state.entries) {
      const row = document.createElement('div');
      row.className = 'p-3 flex items-center justify-between gap-3';

      const left = document.createElement('div');
      left.className = 'min-w-0 space-y-0.5';
      const statusText = ENTRY_STATUS_LABELS[entry.status] || entry.status;
      const syncText = entry.syncState === 'queued' ? 'Queued' : 'Synced';
      left.innerHTML = `
        <div class="text-[13px] font-medium text-text">${escapeHtml(formatDate(entry.date))}</div>
        <div class="text-[12px] text-text-muted">${escapeHtml(statusText)} · ${escapeHtml(syncText)}</div>
      `;

      const right = document.createElement('div');
      right.className = 'flex items-center gap-2 shrink-0';

      const amt = document.createElement('span');
      amt.className = `text-[14px] font-semibold tabular-nums ${entry.status === 'reversed' ? 'line-through text-text-muted' : 'text-text'}`;
      amt.textContent = formatMoney(entry.amount);
      right.appendChild(amt);

      if (canAdjust && entry.status !== 'reversed' && entry.status !== 'pending-adjustment') {
        right.appendChild(renderButton({
          label: 'Edit / reverse',
          variant: 'ghost',
          size: 'sm',
          className: 'min-h-[36px]',
          onClick: () => openAdjustmentRequestModal({ entry, onSubmitted: loadAll })
        }));
      }

      row.append(left, right);
      list.appendChild(row);
    }

    card.appendChild(list);
    historyHost.replaceChildren(card);
  }

  await loadAll();
}

export const initPage = initCollectPage;
if (!window.__MW_AGENT_ROUTER__) initCollectPage();
