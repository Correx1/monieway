import dayjs from 'dayjs';
import { initAdminShell } from './shell.js';
import {
  confirmDialog,
  openModal,
  renderButton,
  renderEmptyState,
  renderErrorState,
  renderKvList,
  renderQrBlock,
  renderSelect,
  renderSkeleton
} from '../components/index.js';
import { APP_CONFIG } from '../core/config.js';
import { escapeHtml, formatBookletId, formatDate, formatMoney } from '../core/format.js';
import { toast } from '../core/ui.js';
import { bookletsService, settingsService, withdrawalsService } from '../services/index.js';

const CELL_STYLES = {
  paid: 'bg-surface border-accent text-text',
  missed: 'bg-surface-muted border-border text-text-muted',
  reversed: 'bg-surface border-danger text-danger',
  'non-working': 'bg-bg border-border text-text-muted opacity-60',
  'before-start': 'bg-bg border-border text-text-muted opacity-50',
  future: 'bg-bg border-border text-text-muted opacity-50',
  unstarted: 'bg-bg border-border text-text-muted opacity-50'
};

async function initBookletDetail() {
  const params = new URLSearchParams(window.location.search);
  const bookletId = params.get('id');

  const shell = await initAdminShell({
    pageId: 'booklets',
    title: bookletId ? formatBookletId(bookletId) : 'Booklet detail',
    breadcrumb: [
      { label: 'Admin', href: '/admin/dashboard.html' },
      { label: 'Booklets', href: '/admin/booklets/index.html' },
      { label: bookletId ? formatBookletId(bookletId) : 'Detail' }
    ],
    permission: 'booklets.view'
  });

  if (!shell) return;

  if (!bookletId) {
    shell.contentEl.appendChild(renderErrorState({
      title: 'Missing booklet ID',
      message: 'Select a booklet from inventory to inspect its ledger and interest terms.',
      retryLabel: 'Back to booklets',
      onRetry: () => { window.location.href = '/admin/booklets/index.html'; }
    }));
    return;
  }

  const labels = await settingsService.getGroup('labels');
  const bookletLabel = labels.booklet || 'Booklet';
  const interestLabel = labels.interest || 'Interest';

  let selectedMonth = dayjs().format('YYYY-MM');

  async function openWithdrawModal(booklet) {
    const preview = await withdrawalsService.preview(booklet.id);
    const body = document.createElement('div');
    body.className = 'space-y-3';

    const notice = document.createElement('div');
    notice.className = `p-3 border rounded-[var(--radius)] text-[13px] ${preview.isMatured ? 'border-border bg-surface-muted text-text' : 'border-danger text-danger bg-surface'}`;
    notice.textContent = preview.isMatured
      ? `Matured withdrawal: full ${preview.ratePercent}% ${interestLabel.toLowerCase()} included.`
      : `Early withdrawal before maturity (${formatDate(preview.maturityDate)}): ${formatMoney(preview.interestForfeited)} ${interestLabel.toLowerCase()} is forfeited; principal only applies.`;

    body.append(
      notice,
      renderKvList({
        items: [
          { label: 'Withdrawal type', value: preview.type === 'matured' ? 'Matured' : 'Early' },
          { label: 'Principal balance', value: formatMoney(preview.principal), numeric: true },
          { label: `${interestLabel} earned`, value: formatMoney(preview.interestEarned), numeric: true },
          { label: `${interestLabel} forfeited`, value: formatMoney(preview.interestForfeited), numeric: true },
          { label: 'Fee', value: formatMoney(preview.fee), numeric: true },
          { label: 'Net payable', value: formatMoney(preview.payable), numeric: true },
          { label: 'Default channel', value: preview.channel }
        ]
      })
    );

    const submitBtn = renderButton({
      label: 'Submit withdrawal request',
      variant: preview.isMatured ? 'primary' : 'danger',
      size: 'sm',
      onClick: async () => {
        submitBtn.disabled = true;
        try {
          await withdrawalsService.createRequest({ bookletId: booklet.id });
          modal.close();
          toast('Withdrawal request submitted for Manager approval');
          renderView();
        } catch (err) {
          toast.error(err?.message || 'Unable to submit withdrawal.');
          submitBtn.disabled = false;
        }
      }
    });

    const modal = openModal({
      title: `Initiate withdrawal — ${formatBookletId(booklet.id)}`,
      size: 'sm',
      content: body,
      footer: [
        renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
        submitBtn
      ]
    });
  }

  async function renderView() {
    shell.contentEl.replaceChildren(renderSkeleton({ variant: 'card' }));

    let booklet;
    let ledger;
    let calendar;
    try {
      [booklet, ledger, calendar] = await Promise.all([
        bookletsService.getById(bookletId),
        bookletsService.getLedger(bookletId),
        bookletsService.getCalendarLedger(bookletId, selectedMonth)
      ]);
    } catch (err) {
      shell.contentEl.replaceChildren(renderErrorState({
        title: `Unable to load ${bookletLabel.toLowerCase()}`,
        message: err?.message || 'Record not found.',
        onRetry: renderView
      }));
      return;
    }

    // Header actions
    const actionsRow = document.createElement('div');
    actionsRow.className = 'flex flex-wrap items-center gap-2';

    actionsRow.appendChild(renderButton({
      label: 'Print QR',
      variant: 'secondary',
      size: 'sm',
      icon: 'printer',
      attrs: { 'data-can': 'booklets.qr.print' },
      onClick: () => { window.location.href = `/admin/booklets/print.html?bookletId=${encodeURIComponent(booklet.id)}`; }
    }));

    if (booklet.status === 'active' || booklet.status === 'matured') {
      actionsRow.appendChild(renderButton({
        label: 'Initiate withdrawal',
        variant: 'primary',
        size: 'sm',
        attrs: { 'data-can': 'withdrawals.create' },
        onClick: () => openWithdrawModal(booklet)
      }));
    }

    if (booklet.status === 'active') {
      actionsRow.appendChild(renderButton({
        label: 'Mark matured',
        variant: 'secondary',
        size: 'sm',
        attrs: { 'data-can': 'booklets.assign' },
        onClick: async () => {
          await bookletsService.setStatus(booklet.id, 'matured');
          toast(`${formatBookletId(booklet.id)} marked matured`);
          renderView();
        }
      }));
    }

    if (booklet.status !== 'closed' && booklet.status !== 'unused') {
      actionsRow.appendChild(renderButton({
        label: 'Close',
        variant: 'danger',
        size: 'sm',
        attrs: { 'data-can': 'booklets.assign' },
        onClick: async () => {
          const ok = await confirmDialog({
            title: `Close ${bookletLabel.toLowerCase()}`,
            message: `Close ${formatBookletId(booklet.id)}?`,
            confirmLabel: 'Close',
            danger: true
          });
          if (!ok) return;
          await bookletsService.setStatus(booklet.id, 'closed');
          toast(`${formatBookletId(booklet.id)} closed`);
          renderView();
        }
      }));
    }

    shell.setPrimaryAction(actionsRow);

    // Top grid: Booklet plan details + QR block
    const topGrid = document.createElement('div');
    topGrid.className = 'grid grid-cols-1 lg:grid-cols-3 gap-4 items-start';

    const planCard = document.createElement('section');
    planCard.className = 'card lg:col-span-2 space-y-3';
    planCard.innerHTML = `<h2 class="section-title">${escapeHtml(bookletLabel)} plan details</h2>`;

    const kvItems = [
      { label: `${bookletLabel} ID`, value: formatBookletId(booklet.id) },
      { label: 'Status', value: booklet.status.charAt(0).toUpperCase() + booklet.status.slice(1) },
      { label: 'Customer', value: booklet.customer ? booklet.customer.name : 'Unused stock' },
      { label: 'Assigned agent', value: booklet.agent?.name || 'Head Office' },
      { label: 'Package', value: booklet.packageName },
      { label: 'Term', value: booklet.termMonths ? `${booklet.termMonths} months` : '—' },
      { label: 'Start / Maturity', value: booklet.startDate ? `${formatDate(booklet.startDate)} → ${formatDate(booklet.maturityDate)}` : '—' },
      { label: 'Daily amount', value: booklet.dailyAmount ? formatMoney(booklet.dailyAmount) : '—', numeric: true },
      { label: 'Current balance', value: formatMoney(booklet.balance), numeric: true }
    ];

    if (booklet.targetGoal) {
      kvItems.push({
        label: 'Target goal',
        value: `${booklet.targetGoal.title} (${formatMoney(booklet.targetGoal.targetAmount)})`
      });
    }
    if (booklet.members?.length) {
      kvItems.push({
        label: 'Group members',
        value: booklet.members.map((m) => m.name).join(', ')
      });
    }
    if (booklet.packageConfig?.dailyCeiling) {
      kvItems.push({
        label: 'Package daily ceiling',
        value: formatMoney(booklet.packageConfig.dailyCeiling),
        numeric: true
      });
    }
    if (booklet.continuity) {
      kvItems.push({
        label: 'Continuity',
        value: `${booklet.continuity.continuousMonths} continuous months · ${booklet.continuity.missedDays} missed working days`
      });
    }

    planCard.appendChild(renderKvList({ items: kvItems }));

    const qrWrap = document.createElement('div');
    qrWrap.className = 'flex justify-center lg:justify-end';
    qrWrap.appendChild(renderQrBlock({
      value: APP_CONFIG.getQrUrl(booklet.id),
      label: formatBookletId(booklet.id),
      sublabel: booklet.customer ? booklet.customer.name : 'Unused stock',
      showDownload: true
    }));

    topGrid.append(planCard, qrWrap);

    // Interest at maturity vs Early withdrawal card
    const interestCard = document.createElement('section');
    interestCard.className = 'card space-y-3';
    interestCard.innerHTML = `<h2 class="section-title">${escapeHtml(interestLabel)} &amp; early withdrawal comparison</h2>`;

    if (booklet.status === 'unused') {
      interestCard.appendChild(renderEmptyState({ message: 'Booklet has not been assigned to a customer yet.' }));
    } else {
      const [atMaturity, todayPreview] = await Promise.all([
        bookletsService.getInterestPreview(booklet.id, booklet.maturityDate || new Date()),
        bookletsService.getInterestPreview(booklet.id, new Date())
      ]);

      const compGrid = document.createElement('div');
      compGrid.className = 'grid grid-cols-1 md:grid-cols-2 gap-4';

      const matBox = document.createElement('div');
      matBox.className = 'border border-border rounded-[var(--radius)] p-4 space-y-2';
      matBox.innerHTML = `<div class="text-[13px] font-medium text-text">At maturity (${escapeHtml(formatDate(booklet.maturityDate))})</div>`;
      matBox.appendChild(renderKvList({
        items: [
          { label: 'Principal', value: formatMoney(atMaturity.principal), numeric: true },
          { label: 'Rate', value: `${atMaturity.ratePercent}%`, numeric: true },
          { label: `${interestLabel} earned`, value: formatMoney(atMaturity.interestEarned), numeric: true },
          { label: 'Projected payout', value: formatMoney(atMaturity.payable), numeric: true }
        ]
      }));

      const earlyBox = document.createElement('div');
      earlyBox.className = `border rounded-[var(--radius)] p-4 space-y-2 ${todayPreview.interestForfeited > 0 ? 'border-danger' : 'border-border'}`;
      earlyBox.innerHTML = `<div class="text-[13px] font-medium text-text">If withdrawn today (${todayPreview.isMatured ? 'Matured' : 'Early'})</div>`;
      earlyBox.appendChild(renderKvList({
        items: [
          { label: 'Principal', value: formatMoney(todayPreview.principal), numeric: true },
          { label: `${interestLabel} earned`, value: formatMoney(todayPreview.interestEarned), numeric: true },
          { label: `${interestLabel} forfeited`, value: formatMoney(todayPreview.interestForfeited), numeric: true },
          { label: 'Net payable today', value: formatMoney(todayPreview.payable), numeric: true }
        ]
      }));

      compGrid.append(matBox, earlyBox);
      interestCard.appendChild(compGrid);
    }

    // Calendar-style physical booklet grid
    const calendarCard = document.createElement('section');
    calendarCard.className = 'card space-y-4';

    const calHeader = document.createElement('div');
    calHeader.className = 'flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border';
    calHeader.innerHTML = '<div><h2 class="section-title">Physical booklet ledger grid</h2><p class="text-[12px] text-text-muted">Day-by-day record showing paid days, missed working days and amounts</p></div>';

    const monthOptions = [];
    for (let i = 0; i < 9; i += 1) {
      const m = dayjs().subtract(i, 'month');
      monthOptions.push({ value: m.format('YYYY-MM'), label: m.format('MMMM YYYY') });
    }
    const monthSelect = renderSelect({
      value: selectedMonth,
      options: monthOptions,
      onChange: (val) => {
        selectedMonth = val;
        renderView();
      }
    });
    monthSelect.classList.add('w-auto', 'min-w-[160px]');
    calHeader.appendChild(monthSelect);

    const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const calWrap = document.createElement('div');
    calWrap.className = 'overflow-x-auto';
    const calGrid = document.createElement('div');
    calGrid.className = 'grid grid-cols-7 gap-2 min-w-[480px]';

    for (const wd of weekdays) {
      const head = document.createElement('div');
      head.className = 'text-[11px] font-medium text-text-muted text-center py-1';
      head.textContent = wd;
      calGrid.appendChild(head);
    }

    for (let blank = 0; blank < calendar.firstWeekday; blank += 1) {
      calGrid.appendChild(document.createElement('div'));
    }

    for (const day of calendar.days) {
      const cell = document.createElement('div');
      cell.className = `border rounded-[var(--radius)] p-2 min-h-[68px] flex flex-col justify-between text-[12px] ${CELL_STYLES[day.state] || CELL_STYLES.unstarted}`;

      const top = document.createElement('div');
      top.className = 'flex items-center justify-between';
      top.innerHTML = `<span class="font-medium tabular-nums">${day.dayOfMonth}</span><span class="text-[10px] uppercase">${day.state === 'paid' ? 'Paid' : day.state === 'missed' ? 'Missed' : day.state === 'reversed' ? 'Rev' : ''}</span>`;

      const bottom = document.createElement('div');
      bottom.className = 'space-y-0.5';
      if (day.state === 'paid') {
        bottom.innerHTML = `<div class="font-semibold tabular-nums text-accent">${escapeHtml(formatMoney(day.amount))}</div><div class="text-[10px] text-text-muted truncate">${escapeHtml(day.agentName)}</div>`;
      } else if (day.state === 'missed') {
        bottom.innerHTML = '<div class="text-[11px] text-text-muted">No entry</div>';
      } else if (day.state === 'non-working') {
        bottom.innerHTML = '<div class="text-[10px] text-text-muted">Closed</div>';
      }

      cell.append(top, bottom);
      calGrid.appendChild(cell);
    }

    calWrap.appendChild(calGrid);
    calendarCard.append(calHeader, calWrap);

    // Tabular chronological ledger
    const ledgerCard = document.createElement('section');
    ledgerCard.className = 'card space-y-3';
    ledgerCard.innerHTML = `<h2 class="section-title">Ledger entries (${ledger.entries.length})</h2>`;

    if (ledger.entries.length === 0) {
      ledgerCard.appendChild(renderEmptyState({ message: 'No collection entries recorded on this booklet.' }));
    } else {
      const wrap = document.createElement('div');
      wrap.className = 'border border-border rounded-[var(--radius)] overflow-x-auto max-h-[360px] overflow-y-auto';
      const rowsDesc = [...ledger.entries].reverse();
      wrap.innerHTML = `
        <table class="table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Entry ID</th>
              <th>Agent</th>
              <th class="num">Amount</th>
              <th class="num">Running balance</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            ${rowsDesc.map((e) => `
              <tr>
                <td>${escapeHtml(formatDate(e.date))}</td>
                <td class="tabular-nums text-text-muted">${escapeHtml(e.id)}</td>
                <td>${escapeHtml(e.agentName)}</td>
                <td class="num">${escapeHtml(formatMoney(e.amount))}</td>
                <td class="num font-medium">${escapeHtml(formatMoney(e.runningBalance))}</td>
                <td>${escapeHtml(e.status)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
      ledgerCard.appendChild(wrap);
    }

    shell.contentEl.replaceChildren(topGrid, interestCard, calendarCard, ledgerCard);
    shell.refreshPermissions();
  }

  renderView();
}

export const initPage = initBookletDetail;
if (!window.__MW_ADMIN_ROUTER__) initBookletDetail();
