import dayjs from 'dayjs';
import { initCustomerShell, navigateCustomer } from './shell.js';
import {
  openModal,
  renderButton,
  renderEmptyState,
  renderErrorState,
  renderFormField,
  renderKvList,
  renderSkeleton,
  renderTextarea
} from '../components/index.js';
import { t } from '../core/config.js';
import { escapeHtml, formatBookletId, formatDate, formatMoney } from '../core/format.js';
import { can } from '../core/rbac.js';
import { toast } from '../core/ui.js';
import { bookletsService, settingsService, withdrawalsService } from '../services/index.js';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const STATUS_LABELS = {
  active: 'Active',
  matured: 'Matured',
  withdrawn: 'Withdrawn',
  closed: 'Closed'
};

function computeProgress(booklet) {
  if (!booklet.startDate || !booklet.maturityDate) return { pct: 0, daysRemaining: 0 };
  const start = dayjs(booklet.startDate).startOf('day');
  const mat = dayjs(booklet.maturityDate).startOf('day');
  const today = dayjs().startOf('day');
  const totalDays = Math.max(1, mat.diff(start, 'day'));
  const elapsed = Math.max(0, today.diff(start, 'day'));
  const daysRemaining = booklet.status === 'matured' || today.isAfter(mat) ? 0 : Math.max(0, mat.diff(today, 'day'));
  const pct = booklet.status === 'matured' || booklet.status === 'withdrawn'
    ? 100
    : Math.min(100, Math.round((elapsed / totalDays) * 100));
  return { pct, daysRemaining };
}

async function initCustomerBookletPage() {
  const shell = await initCustomerShell({
    pageId: 'overview',
    title: 'Booklet details',
    subtitle: 'Daily collection calendar, maturity progress and early withdrawal rules',
    permission: 'customer_portal.access'
  });
  if (!shell) return;

  const { contentEl, session } = shell;
  const params = new URLSearchParams(window.location.search);
  const bookletId = String(params.get('id') || params.get('bookletId') || '').trim().toUpperCase();

  const bookletLabel = t('booklet') || 'Booklet';
  const interestLabel = t('interest') || 'Interest';
  const savingsLabel = t('savings') || 'Savings';

  if (!bookletId) {
    contentEl.replaceChildren(renderEmptyState({
      title: `No ${bookletLabel.toLowerCase()} specified`,
      message: `Select a ${bookletLabel.toLowerCase()} from your dashboard.`,
      actionLabel: 'Back to overview',
      onAction: () => { navigateCustomer('/customer/index.html'); }
    }));
    return;
  }

  let currentMonth = dayjs().format('YYYY-MM');

  async function loadPage() {
    contentEl.replaceChildren(renderSkeleton({ variant: 'card', rows: 5 }));
    try {
      const booklet = await bookletsService.getById(bookletId);
      if (booklet.customerId !== session.userId) {
        contentEl.replaceChildren(renderEmptyState({
          title: 'Access unavailable',
          message: `This ${bookletLabel.toLowerCase()} does not belong to your account.`,
          actionLabel: 'Back to overview',
          onAction: () => { navigateCustomer('/customer/index.html'); }
        }));
        return;
      }

      const [settings, maturityPreview, earlyPreview] = await Promise.all([
        settingsService.getAll(),
        bookletsService.getInterestPreview(booklet.id, booklet.maturityDate || new Date()),
        bookletsService.getInterestPreview(booklet.id, new Date())
      ]);

      const { pct, daysRemaining } = computeProgress(booklet);
      const showInterest = can('customer_portal.interest.view', session);
      const canRequestWithdrawal = can('customer_portal.withdrawal.request', session)
        && settings.withdrawalRules?.enabledForCustomerPortal !== false
        && (booklet.status === 'active' || booklet.status === 'matured')
        && Number(booklet.balance || 0) > 0;

      contentEl.innerHTML = '';

      // Top navigation & Statement link
      const topBar = document.createElement('div');
      topBar.className = 'flex items-center justify-between gap-2';
      topBar.innerHTML = '<a href="/customer/index.html" class="text-[13px] text-accent hover:underline">Back to overview</a>';
      const stmtLink = document.createElement('a');
      stmtLink.href = `/customer/statement.html?bookletId=${encodeURIComponent(booklet.id)}`;
      stmtLink.className = 'btn btn-secondary btn-sm';
      stmtLink.textContent = 'Statement & export';
      topBar.appendChild(stmtLink);
      contentEl.appendChild(topBar);

      // 1. Summary & Maturity Countdown Card
      const summaryCard = document.createElement('section');
      summaryCard.className = 'card p-4 space-y-4';
      summaryCard.innerHTML = `
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div class="text-[12px] text-text-muted tabular-nums">${escapeHtml(formatBookletId(booklet.id))} · ${escapeHtml(STATUS_LABELS[booklet.status] || booklet.status)}</div>
            <h1 class="section-title mt-0.5">${escapeHtml(booklet.packageName)} (${booklet.termMonths} months)</h1>
          </div>
          <div class="text-right">
            <div class="text-[11px] text-text-muted">Current ${escapeHtml(savingsLabel.toLowerCase())}</div>
            <div class="text-[22px] font-semibold text-text tabular-nums">${escapeHtml(formatMoney(booklet.balance))}</div>
          </div>
        </div>
        <div class="space-y-1.5">
          <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
          <div class="flex justify-between text-[12px] text-text-muted tabular-nums">
            <span>${pct}% to maturity</span>
            <span>${
              booklet.status === 'matured'
                ? `Matured on ${escapeHtml(formatDate(booklet.maturityDate))}`
                : daysRemaining === 0
                  ? 'Due for maturity'
                  : `${daysRemaining} days left (until ${escapeHtml(formatDate(booklet.maturityDate))})`
            }</span>
          </div>
        </div>
      `;
      summaryCard.appendChild(renderKvList({
        items: [
          { label: 'Start date', value: formatDate(booklet.startDate) },
          { label: 'Maturity date', value: formatDate(booklet.maturityDate) },
          { label: 'Daily plan amount', value: booklet.dailyAmount ? formatMoney(booklet.dailyAmount) : 'Flexible' },
          { label: 'Assigned agent', value: booklet.agent?.name || '—' }
        ]
      }));
      contentEl.appendChild(summaryCard);

      // 2. Interest Preview Card (permission-gated)
      if (showInterest) {
        const cont = booklet.continuity || { missedDays: 0, isBroken: false };
        const intCard = document.createElement('section');
        intCard.className = 'card p-4 space-y-3';
        intCard.innerHTML = `
          <div class="text-[14px] font-semibold text-text">${escapeHtml(interestLabel)} preview at maturity</div>
        `;
        intCard.appendChild(renderKvList({
          items: [
            { label: `${interestLabel} rate`, value: `${maturityPreview.ratePercent}%` },
            { label: 'Projected principal', value: formatMoney(maturityPreview.principal) },
            { label: `Projected ${interestLabel.toLowerCase()} earned`, value: formatMoney(maturityPreview.interestEarned) },
            { label: 'Fee at payout', value: formatMoney(maturityPreview.fee) },
            { label: 'Estimated maturity payout', value: formatMoney(maturityPreview.payable) },
            {
              label: 'Continuity status',
              value: `${cont.missedDays} missed working ${cont.missedDays === 1 ? 'day' : 'days'} · ${cont.isBroken ? 'Broken streak' : 'Continuous'}`
            }
          ]
        }));
        contentEl.appendChild(intCard);
      }

      // 3. "What happens if I withdraw early?" Panel (computed directly from Settings)
      const earlyCard = document.createElement('section');
      earlyCard.className = 'card p-4 space-y-3';
      earlyCard.innerHTML = `<div class="text-[14px] font-semibold text-text">What happens if I withdraw early?</div>`;

      const earlyRule = settings.terms?.earlyWithdrawalRule
        || (settings.terms?.earlyWithdrawalForfeitsInterest === false ? 'full_interest' : 'forfeit_all');
      const ruleExplain = earlyPreview.isMatured
        ? 'This booklet has reached maturity. Full earned interest applies with no early-withdrawal forfeiture.'
        : earlyRule === 'partial_interest' && Number(settings.terms?.earlyWithdrawalPartialPercent || 0) > 0
          ? `Per current rules, withdrawing before ${formatDate(booklet.maturityDate)} awards ${settings.terms.earlyWithdrawalPartialPercent}% of accrued ${interestLabel.toLowerCase()} and forfeits the rest.`
          : `Per current rules, withdrawing before ${formatDate(booklet.maturityDate)} returns your principal only and forfeits all accrued ${interestLabel.toLowerCase()}.`;

      const explainP = document.createElement('p');
      explainP.className = 'text-[13px] text-text-muted';
      explainP.textContent = ruleExplain;
      earlyCard.appendChild(explainP);

      earlyCard.appendChild(renderKvList({
        items: [
          { label: 'Principal saved today', value: formatMoney(earlyPreview.principal) },
          { label: `${interestLabel} payable today`, value: formatMoney(earlyPreview.interestEarned) },
          { label: `${interestLabel} forfeited if withdrawn early`, value: formatMoney(earlyPreview.interestForfeited) },
          { label: 'Withdrawal fee', value: formatMoney(earlyPreview.fee) },
          { label: 'Net amount you would receive today', value: formatMoney(earlyPreview.payable) }
        ]
      }));

      if (canRequestWithdrawal) {
        earlyCard.appendChild(renderButton({
          label: earlyPreview.isMatured ? 'Request maturity withdrawal' : 'Request early withdrawal',
          variant: 'secondary',
          className: 'w-full min-h-[44px]',
          onClick: () => openWithdrawModal(earlyPreview)
        }));
      }
      contentEl.appendChild(earlyCard);

      // 4. Physical-Booklet Calendar Ledger
      const calCard = document.createElement('section');
      calCard.className = 'card p-4 space-y-4';
      const calHeader = document.createElement('div');
      calHeader.className = 'flex items-center justify-between gap-2';
      const calTitle = document.createElement('div');
      calTitle.className = 'text-[14px] font-semibold text-text';
      calTitle.textContent = `${bookletLabel} stamp calendar`;

      const navBtns = document.createElement('div');
      navBtns.className = 'flex items-center gap-1';
      navBtns.append(
        renderButton({
          label: 'Prev',
          variant: 'secondary',
          size: 'sm',
          onClick: () => {
            currentMonth = dayjs(`${currentMonth}-01`).subtract(1, 'month').format('YYYY-MM');
            renderCalendar();
          }
        }),
        renderButton({
          label: 'Next',
          variant: 'secondary',
          size: 'sm',
          onClick: () => {
            currentMonth = dayjs(`${currentMonth}-01`).add(1, 'month').format('YYYY-MM');
            renderCalendar();
          }
        })
      );
      calHeader.append(calTitle, navBtns);

      const calBody = document.createElement('div');
      calBody.className = 'space-y-3';
      calCard.append(calHeader, calBody);
      contentEl.appendChild(calCard);

      async function renderCalendar() {
        calBody.replaceChildren(renderSkeleton({ variant: 'card', rows: 4 }));
        try {
          const cal = await bookletsService.getCalendarLedger(booklet.id, currentMonth);
          calTitle.textContent = `${bookletLabel} calendar · ${cal.monthLabel}`;
          calBody.innerHTML = '';

          const gridWrap = document.createElement('div');
          gridWrap.className = 'overflow-x-auto';

          const grid = document.createElement('div');
          grid.className = 'grid grid-cols-7 gap-1 text-[11px] min-w-[440px]';

          for (const wd of WEEKDAYS) {
            const hd = document.createElement('div');
            hd.className = 'py-1 text-center font-medium text-text-muted';
            hd.textContent = wd;
            grid.appendChild(hd);
          }

          for (let i = 0; i < cal.firstWeekday; i += 1) {
            const blank = document.createElement('div');
            blank.className = 'min-h-[60px] rounded-[var(--radius)] bg-bg';
            grid.appendChild(blank);
          }

          const activityDays = [];
          for (const d of cal.days) {
            const cell = document.createElement('div');
            let cellStyle = 'border-border bg-surface text-text-muted';
            let statusLine = '';

            if (d.state === 'paid') {
              cellStyle = 'border-accent bg-surface text-text';
              statusLine = formatMoney(d.amount);
              activityDays.push(d);
            } else if (d.state === 'missed') {
              cellStyle = 'border-border-strong bg-surface-muted text-text';
              statusLine = 'Missed';
            } else if (d.state === 'reversed') {
              cellStyle = 'border-border bg-surface-muted text-text-muted';
              statusLine = 'Reversed';
              activityDays.push(d);
            } else if (d.state === 'non-working') {
              cellStyle = 'border-border bg-bg text-text-muted';
              statusLine = 'Off';
            }

            cell.className = `min-h-[60px] p-1 border rounded-[var(--radius)] flex flex-col justify-between ${cellStyle}`;
            if (d.agentName) cell.title = `${formatDate(d.date)}: ${formatMoney(d.amount)} (${d.agentName})`;

            cell.innerHTML = `
              <span class="font-medium tabular-nums">${d.dayOfMonth}</span>
              <span class="tabular-nums truncate font-medium ${d.state === 'paid' ? 'text-text' : ''}">${escapeHtml(statusLine)}</span>
              ${d.agentName ? `<span class="truncate text-[10px] text-text-muted">${escapeHtml(d.agentName.split(' ')[0])}</span>` : ''}
            `;
            grid.appendChild(cell);
          }

          const legend = document.createElement('div');
          legend.className = 'flex flex-wrap gap-3 text-[11px] text-text-muted';
          legend.innerHTML = `
            <span>Accent border = Paid</span>
            <span>Bold border = Missed working day</span>
            <span>Off = Non-working day</span>
          `;

          gridWrap.appendChild(grid);
          calBody.append(gridWrap, legend);

          if (activityDays.length > 0) {
            const listTitle = document.createElement('div');
            listTitle.className = 'text-[12px] font-medium text-text pt-2 border-t border-border';
            listTitle.textContent = `Entries in ${cal.monthLabel}`;
            const list = document.createElement('div');
            list.className = 'divide-y divide-border border border-border rounded-[var(--radius)]';
            for (const d of activityDays) {
              const row = document.createElement('div');
              row.className = 'px-3 py-2 flex items-center justify-between text-[13px]';
              row.innerHTML = `
                <div>
                  <span class="font-medium text-text">${escapeHtml(formatDate(d.date))}</span>
                  <span class="text-text-muted text-[12px] ml-2">${escapeHtml(d.agentName || '—')}</span>
                </div>
                <span class="font-medium tabular-nums">${d.state === 'reversed' ? 'Reversed' : escapeHtml(formatMoney(d.amount))}</span>
              `;
              list.appendChild(row);
            }
            calBody.append(listTitle, list);
          }
        } catch (err) {
          calBody.replaceChildren(renderErrorState({ message: err?.message || 'Unable to load calendar.' }));
        }
      }

      await renderCalendar();

      function openWithdrawModal(preview) {
        const noteIn = renderTextarea({ rows: 2, placeholder: 'Optional note or payout preference' });
        const errEl = document.createElement('p');
        errEl.className = 'field-error hidden';

        const box = document.createElement('div');
        box.className = 'space-y-3';
        box.appendChild(renderKvList({
          items: [
            { label: 'Type', value: preview.isMatured ? 'Matured' : 'Early withdrawal' },
            { label: 'Principal', value: formatMoney(preview.principal) },
            { label: `${interestLabel} earned`, value: formatMoney(preview.interestEarned) },
            { label: `${interestLabel} forfeited`, value: formatMoney(preview.interestForfeited) },
            { label: 'Fee', value: formatMoney(preview.fee) },
            { label: 'Payable', value: formatMoney(preview.payable) }
          ]
        }));
        box.append(renderFormField({ label: 'Note', control: noteIn }), errEl);

        const modal = openModal({
          title: 'Confirm withdrawal request',
          size: 'sm',
          content: box,
          footer: [
            renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
            renderButton({
              label: 'Submit request',
              variant: 'primary',
              size: 'sm',
              onClick: async () => {
                errEl.classList.add('hidden');
                try {
                  await withdrawalsService.createRequest({
                    bookletId: booklet.id,
                    origin: 'customer',
                    note: noteIn.value.trim()
                  });
                  modal.close();
                  toast.success('Withdrawal request submitted');
                  navigateCustomer('/customer/index.html');
                } catch (err) {
                  errEl.textContent = err?.message || 'Unable to submit request.';
                  errEl.classList.remove('hidden');
                }
              }
            })
          ]
        });
      }
    } catch (err) {
      contentEl.replaceChildren(renderErrorState({
        title: `Unable to load ${bookletLabel.toLowerCase()}`,
        message: err?.message || 'Booklet not found.',
        onRetry: loadPage
      }));
    }
  }

  await loadPage();
}

export const initPage = initCustomerBookletPage;
if (!window.__MW_CUSTOMER_ROUTER__) initCustomerBookletPage();
