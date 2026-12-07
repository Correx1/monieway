import dayjs from 'dayjs';
import { initCustomerShell } from './shell.js';
import {
  renderButton,
  renderDateInput,
  renderEmptyState,
  renderErrorState,
  renderFormField,
  renderSelect,
  renderSkeleton
} from '../components/index.js';
import { renderBrandMark } from '../core/branding.js';
import { t } from '../core/config.js';
import { escapeHtml, formatBookletId, formatDate, formatMoney, formatPhone } from '../core/format.js';
import { can } from '../core/rbac.js';
import { bookletsService, customersService, settingsService } from '../services/index.js';

function csvCell(val) {
  const s = val === null || val === undefined ? '' : String(val);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function initStatementPage() {
  const shell = await initCustomerShell({
    pageId: 'statement',
    title: 'Account statement',
    subtitle: 'Filter, print or export your savings collections across booklets',
    permission: 'customer_portal.access'
  });
  if (!shell) return;

  const { contentEl, session, branding } = shell;
  const params = new URLSearchParams(window.location.search);
  const initialScope = String(params.get('bookletId') || 'all').trim().toUpperCase();

  const bookletLabel = t('booklet') || 'Booklet';
  const savingsLabel = t('savings') || 'Savings';
  const interestLabel = t('interest') || 'Interest';

  contentEl.replaceChildren(renderSkeleton({ variant: 'card', rows: 4 }));

  try {
    const [summary, settings] = await Promise.all([
      customersService.getSummary(session.userId),
      settingsService.getAll()
    ]);

    const customer = summary.customer;
    const customerBooklets = summary.booklets || [];
    const enriched = await Promise.all(customerBooklets.map((b) => bookletsService.getById(b.id)));
    const ledgers = await Promise.all(customerBooklets.map((b) => bookletsService.getLedger(b.id)));

    const state = {
      scope: customerBooklets.some((b) => b.id === initialScope) ? initialScope : 'all',
      fromDate: '',
      toDate: ''
    };

    const topNav = document.createElement('div');
    topNav.className = 'flex items-center justify-between gap-2 no-print';
    topNav.innerHTML = '<a href="/customer/index.html" class="text-[13px] text-accent hover:underline">Back to overview</a>';

    const actionBtns = document.createElement('div');
    actionBtns.className = 'flex items-center gap-2';

    const csvBtn = renderButton({
      label: 'Export CSV',
      variant: 'secondary',
      size: 'sm',
      icon: 'download',
      onClick: () => exportCsv()
    });
    const printBtn = renderButton({
      label: 'Print statement',
      variant: 'primary',
      size: 'sm',
      icon: 'printer',
      onClick: () => window.print()
    });
    actionBtns.append(csvBtn, printBtn);
    topNav.appendChild(actionBtns);

    // Filter controls (hidden in print)
    const controlsCard = document.createElement('div');
    controlsCard.className = 'card p-4 no-print grid grid-cols-1 sm:grid-cols-3 gap-3';

    const scopeWrap = renderFormField({
      label: 'Statement scope',
      control: renderSelect({
        value: state.scope,
        options: [
          { value: 'all', label: `Full account (all ${bookletLabel.toLowerCase()}s)` },
          ...enriched.map((b) => ({
            value: b.id,
            label: `${formatBookletId(b.id)} · ${b.packageName}`
          }))
        ],
        onChange: (val) => { state.scope = val; renderSheet(); }
      })
    });

    const fromWrap = renderFormField({
      label: 'From date',
      control: renderDateInput({
        value: state.fromDate,
        onChange: (val) => { state.fromDate = val; renderSheet(); }
      })
    });

    const toWrap = renderFormField({
      label: 'To date',
      control: renderDateInput({
        value: state.toDate,
        onChange: (val) => { state.toDate = val; renderSheet(); }
      })
    });

    controlsCard.append(scopeWrap, fromWrap, toWrap);

    const sheetHost = document.createElement('div');
    contentEl.replaceChildren(topNav, controlsCard, sheetHost);

    let currentRows = [];

    function getFilteredData() {
      const targetBooklets = state.scope === 'all'
        ? enriched
        : enriched.filter((b) => b.id === state.scope);

      const targetIds = new Set(targetBooklets.map((b) => b.id));
      let entries = [];
      for (const l of ledgers) {
        if (!targetIds.has(l.booklet.id)) continue;
        entries.push(...(l.entries || []));
      }
      entries.sort((a, b) => (a.date === b.date ? a.timestamp.localeCompare(b.timestamp) : a.date.localeCompare(b.date)));

      // Recompute running balance across selected scope chronologically before date slicing
      let runBal = 0;
      const withRunning = entries.map((e) => {
        if (e.status !== 'reversed') runBal += Number(e.amount || 0);
        return { ...e, scopeRunningBalance: runBal };
      });

      const sliced = withRunning.filter((e) => {
        if (state.fromDate && e.date < state.fromDate) return false;
        if (state.toDate && e.date > state.toDate) return false;
        return true;
      });

      return { targetBooklets, rows: sliced };
    }

    function exportCsv() {
      const headers = ['Date', bookletLabel, 'Agent', 'Status', 'Amount (NGN)', 'Running balance (NGN)'];
      const lines = [headers.map(csvCell).join(',')];
      for (const r of currentRows) {
        lines.push([
          r.date,
          formatBookletId(r.bookletId),
          r.agentName || '',
          r.status,
          r.status === 'reversed' ? 0 : r.amount,
          r.scopeRunningBalance
        ].map(csvCell).join(','));
      }
      const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `monieway-statement-${state.scope.toLowerCase()}-${dayjs().format('YYYY-MM-DD')}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    async function renderSheet() {
      const { targetBooklets, rows } = getFilteredData();
      currentRows = rows;
      const company = settings.company || {};
      const showInterest = can('customer_portal.interest.view', session);

      const totalBalance = targetBooklets.reduce((s, b) => s + Number(b.balance || 0), 0);
      const validRows = rows.filter((r) => r.status !== 'reversed');
      const periodDeposits = validRows.reduce((s, r) => s + Number(r.amount || 0), 0);

      let totalProjectedInterest = 0;
      if (showInterest) {
        const previews = await Promise.all(
          targetBooklets
            .filter((b) => b.status === 'active' || b.status === 'matured')
            .map((b) => bookletsService.getInterestPreview(b.id, b.maturityDate || new Date()))
        );
        totalProjectedInterest = previews.reduce((s, p) => s + Number(p.interestEarned || 0), 0);
      }

      const sheet = document.createElement('section');
      sheet.className = 'card p-5 space-y-5';

      // Note: uses div.statement-header (not <header>, which @media print hides as page chrome)
      const head = document.createElement('div');
      head.className = 'statement-header flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-border';

      const brandCol = document.createElement('div');
      brandCol.className = 'space-y-1';
      brandCol.appendChild(renderBrandMark(branding));
      const addrLine = document.createElement('div');
      addrLine.className = 'text-[12px] text-text-muted';
      addrLine.textContent = [company.name, company.address, company.supportPhone || company.phone].filter(Boolean).join(' · ');
      brandCol.appendChild(addrLine);

      const titleCol = document.createElement('div');
      titleCol.className = 'text-right space-y-0.5';
      titleCol.innerHTML = `
        <div class="text-[16px] font-semibold text-text">${escapeHtml(savingsLabel)} statement</div>
        <div class="text-[12px] text-text-muted tabular-nums">Generated ${escapeHtml(dayjs().format('DD MMM YYYY, HH:mm'))}</div>
      `;
      head.append(brandCol, titleCol);

      const metaGrid = document.createElement('div');
      metaGrid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px] pb-3 border-b border-border';
      metaGrid.innerHTML = `
        <div class="space-y-0.5">
          <div class="text-[11px] uppercase tracking-wide text-text-muted">Account holder</div>
          <div class="font-medium text-text">${escapeHtml(customer.name)}</div>
          <div class="text-text-muted">${escapeHtml(formatPhone(customer.phone))}</div>
          <div class="text-text-muted">${escapeHtml(customer.address || '')}</div>
        </div>
        <div class="space-y-0.5 sm:text-right">
          <div class="text-[11px] uppercase tracking-wide text-text-muted">Statement summary</div>
          <div>Scope: <span class="font-medium">${state.scope === 'all' ? `All ${escapeHtml(bookletLabel.toLowerCase())}s (${targetBooklets.length})` : escapeHtml(formatBookletId(state.scope))}</span></div>
          <div>Period deposits: <span class="font-medium tabular-nums">${escapeHtml(formatMoney(periodDeposits))} (${validRows.length} entries)</span></div>
          <div>Current balance: <span class="font-semibold tabular-nums">${escapeHtml(formatMoney(totalBalance))}</span></div>
          ${showInterest ? `<div>Projected ${escapeHtml(interestLabel.toLowerCase())}: <span class="font-medium tabular-nums">${escapeHtml(formatMoney(totalProjectedInterest))}</span></div>` : ''}
        </div>
      `;

      sheet.append(head, metaGrid);

      if (rows.length === 0) {
        sheet.appendChild(renderEmptyState({ message: 'No ledger entries found for the selected scope and date range.' }));
      } else {
        const tableWrap = document.createElement('div');
        tableWrap.className = 'border border-border rounded-[var(--radius)] overflow-x-auto';
        tableWrap.innerHTML = `
          <table class="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>${escapeHtml(bookletLabel)}</th>
                <th>Agent</th>
                <th>Status</th>
                <th class="num">Amount</th>
                <th class="num">Balance</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map((r) => `
                <tr>
                  <td>${escapeHtml(formatDate(r.date))}</td>
                  <td class="tabular-nums">${escapeHtml(formatBookletId(r.bookletId))}</td>
                  <td>${escapeHtml(r.agentName || '—')}</td>
                  <td>${escapeHtml(r.status)}</td>
                  <td class="num ${r.status === 'reversed' ? 'line-through text-text-muted' : ''}">${escapeHtml(formatMoney(r.amount))}</td>
                  <td class="num font-medium">${escapeHtml(formatMoney(r.scopeRunningBalance))}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `;
        sheet.appendChild(tableWrap);
      }

      if (company.receiptFooter) {
        const foot = document.createElement('p');
        foot.className = 'text-[12px] text-text-muted pt-2 border-t border-border';
        foot.textContent = company.receiptFooter;
        sheet.appendChild(foot);
      }

      sheetHost.replaceChildren(sheet);
    }

    await renderSheet();
  } catch (err) {
    contentEl.replaceChildren(renderErrorState({
      title: 'Unable to load statement',
      message: err?.message || 'An unexpected error occurred.',
      onRetry: () => window.location.reload()
    }));
  }
}

export const initPage = initStatementPage;
if (!window.__MW_CUSTOMER_ROUTER__) initStatementPage();
