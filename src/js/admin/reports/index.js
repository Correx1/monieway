import dayjs from 'dayjs';
import { initAdminShell } from '../shell.js';
import {
  renderButton,
  renderChart,
  renderDateInput,
  renderEmptyState,
  renderErrorState,
  renderFormField,
  renderSelect,
  renderSkeleton,
  renderStatCard
} from '../../components/index.js';
import { escapeHtml } from '../../core/format.js';
import { can } from '../../core/rbac.js';
import { toast } from '../../core/ui.js';
import { agentsService, settingsService } from '../../services/index.js';

import { dailyCollectionsReport } from './daily-collections.js';
import { agentPerformanceReport } from './agent-performance.js';
import { packageTermReport } from './package-term.js';
import { depositsVariancesReport } from './deposits-variances.js';
import { savingsPortfolioReport } from './savings-portfolio.js';
import { upcomingMaturitiesReport } from './upcoming-maturities.js';
import { interestLiabilityReport } from './interest-liability.js';
import { withdrawalsReport } from './withdrawals.js';
import { commissionStatementReport } from './commission-statement.js';
import { grantPoolReport } from './grant-pool.js';
import { customerGrowthReport } from './customer-growth.js';

const REPORT_MODULES = [
  dailyCollectionsReport,
  agentPerformanceReport,
  packageTermReport,
  depositsVariancesReport,
  savingsPortfolioReport,
  upcomingMaturitiesReport,
  interestLiabilityReport,
  withdrawalsReport,
  commissionStatementReport,
  grantPoolReport,
  customerGrowthReport
];

function escapeCsvCell(value) {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function resolveTotalCell(col, totals) {
  if (!col.totalKey) return '';
  if (typeof col.totalKey === 'function') return String(col.totalKey(totals) ?? '');
  const raw = totals?.[col.totalKey];
  if (raw === undefined || raw === null) return '';
  return col.totalFormat ? col.totalFormat(raw, totals) : String(raw);
}

function downloadCsv(report, rows, totals) {
  const headers = report.columns.map((c) => c.label);
  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const row of rows) {
    const vals = report.columns.map((col) => {
      const raw = row[col.key];
      if (col.format) return escapeCsvCell(col.format(raw, row));
      return escapeCsvCell(raw ?? '');
    });
    lines.push(vals.join(','));
  }

  const hasAnyTotal = report.columns.some((c) => Boolean(c.totalKey));
  if (hasAnyTotal && rows.length > 0) {
    const totalLine = report.columns.map((col, idx) => {
      if (idx === 0 && !col.totalKey) return escapeCsvCell('TOTAL');
      return escapeCsvCell(resolveTotalCell(col, totals));
    });
    lines.push(totalLine.join(','));
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `monieway-${report.id}-${dayjs().format('YYYY-MM-DD')}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  toast.success('Report exported as CSV');
}

async function initReportsPage() {
  const actionsWrap = document.createElement('div');
  actionsWrap.className = 'flex items-center gap-2 no-print';

  let currentData = { report: null, rows: [], totals: {} };

  const exportBtn = renderButton({
    label: 'Export CSV',
    variant: 'secondary',
    size: 'sm',
    icon: 'download',
    attrs: { 'data-can': 'reports.export' },
    onClick: () => {
      if (!currentData.report || !currentData.rows.length) {
        toast.error('Nothing to export for the current selection.');
        return;
      }
      downloadCsv(currentData.report, currentData.rows, currentData.totals);
    }
  });

  const printBtn = renderButton({
    label: 'Print report',
    variant: 'secondary',
    size: 'sm',
    icon: 'printer',
    attrs: { 'data-can': 'reports.export' },
    onClick: () => window.print()
  });

  actionsWrap.append(exportBtn, printBtn);

  const shell = await initAdminShell({
    pageId: 'reports',
    title: 'Reports',
    subtitle: 'Operational and financial statements',
    breadcrumb: [{ label: 'Admin', href: '/admin/dashboard.html' }, { label: 'Reports' }],
    permission: 'reports.view',
    primaryAction: actionsWrap
  });

  if (!shell) return;

  const visibleReports = REPORT_MODULES.filter((r) => can(r.permission, shell.session));
  if (visibleReports.length === 0) {
    shell.contentEl.replaceChildren(renderEmptyState({
      title: 'No report permissions assigned',
      message: 'Your current role does not have access to any individual report statements.'
    }));
    return;
  }

  const [agentsRes, packagesList] = await Promise.all([
    agentsService.list({ pageSize: Infinity }),
    settingsService.getGroup('packages').catch(() => [])
  ]);
  const agents = agentsRes.items || [];
  const packages = Array.isArray(packagesList) ? packagesList : [];

  const params = new URLSearchParams(window.location.search);
  const initialReportId = params.get('report');
  let activeReport = visibleReports.find((r) => r.id === initialReportId) || visibleReports[0];

  const todayStr = dayjs().format('YYYY-MM-DD');
  const getDefaultFilters = (report) => {
    const customRange = typeof report.defaultRange === 'function'
      ? report.defaultRange()
      : { fromDate: dayjs().subtract(29, 'day').format('YYYY-MM-DD'), toDate: todayStr };
    return {
      fromDate: customRange.fromDate || '',
      toDate: customRange.toDate || '',
      agentId: '',
      packageId: ''
    };
  };

  let filterState = getDefaultFilters(activeReport);

  // Two-column layout: left report list on desktop + mobile selector, right workspace
  const layout = document.createElement('div');
  layout.className = 'grid grid-cols-1 lg:grid-cols-[256px_1fr] gap-6 items-start';

  const navCol = document.createElement('aside');
  navCol.className = 'no-print lg:sticky lg:top-[96px]';

  const workspace = document.createElement('div');
  workspace.className = 'space-y-4 min-w-0';

  layout.append(navCol, workspace);
  shell.contentEl.appendChild(layout);

  // Build left nav + mobile select
  function renderReportNav() {
    navCol.innerHTML = '';

    // Mobile dropdown
    const mobileWrap = document.createElement('div');
    mobileWrap.className = 'lg:hidden';
    const mobileSelect = renderSelect({
      value: activeReport.id,
      options: visibleReports.map((r) => ({ value: r.id, label: r.label })),
      onChange: (val) => selectReport(val)
    });
    mobileWrap.appendChild(mobileSelect);
    navCol.appendChild(mobileWrap);

    // Desktop stacked card nav
    const card = document.createElement('div');
    card.className = 'hidden lg:block card p-2 space-y-1 lg:max-h-[calc(100vh-116px)] lg:overflow-y-auto';
    const heading = document.createElement('div');
    heading.className = 'px-3 py-1.5 text-[11px] font-medium uppercase tracking-wide text-text-muted';
    heading.textContent = 'Statements';
    card.appendChild(heading);

    for (const r of visibleReports) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isSelected = r.id === activeReport.id;
      btn.className = [
        'w-full text-left px-3 py-2 rounded-lg text-[13px] transition-colors cursor-pointer',
        isSelected
          ? 'bg-surface-muted text-accent font-medium'
          : 'text-text hover:bg-surface-muted'
      ].join(' ');
      btn.textContent = r.label;
      btn.addEventListener('click', () => selectReport(r.id));
      card.appendChild(btn);
    }

    navCol.appendChild(card);
  }

  function selectReport(reportId) {
    const found = visibleReports.find((r) => r.id === reportId);
    if (!found || found.id === activeReport.id) return;
    activeReport = found;
    filterState = getDefaultFilters(activeReport);
    const url = new URL(window.location.href);
    url.searchParams.set('report', activeReport.id);
    window.history.replaceState({}, '', url);
    renderReportNav();
    renderWorkspace();
  }

  function renderWorkspace() {
    workspace.innerHTML = '';

    // Header block (visible in print too)
    const headerCard = document.createElement('div');
    headerCard.className = 'card space-y-1';
    headerCard.innerHTML = `
      <div class="flex flex-wrap items-baseline justify-between gap-2">
        <h2 class="section-title">${escapeHtml(activeReport.label)}</h2>
        <span class="text-[12px] text-text-muted tabular-nums">Generated ${escapeHtml(dayjs().format('DD MMM YYYY, HH:mm'))}</span>
      </div>
      <p class="text-[13px] text-text-muted">${escapeHtml(activeReport.description || '')}</p>
    `;
    workspace.appendChild(headerCard);

    // Consistent top filter bar
    const fCfg = activeReport.filters || {};
    if (fCfg.dateRange || fCfg.agent || fCfg.package) {
      const filterBar = document.createElement('div');
      filterBar.className = 'card p-4 no-print flex flex-wrap items-end gap-3';

      if (fCfg.dateRange) {
        const fromInput = renderDateInput({
          value: filterState.fromDate,
          onChange: (val) => {
            filterState.fromDate = val;
          }
        });
        const fromWrap = renderFormField({ label: 'From date', control: fromInput });
        fromWrap.classList.add('w-full', 'sm:w-40');

        const toInput = renderDateInput({
          value: filterState.toDate,
          onChange: (val) => {
            filterState.toDate = val;
          }
        });
        const toWrap = renderFormField({ label: 'To date', control: toInput });
        toWrap.classList.add('w-full', 'sm:w-40');

        filterBar.append(fromWrap, toWrap);
      }

      if (fCfg.agent) {
        const agSelect = renderSelect({
          value: filterState.agentId,
          placeholder: 'All agents',
          options: agents.map((a) => ({ value: a.id, label: a.name })),
          onChange: (val) => {
            filterState.agentId = val;
          }
        });
        const agWrap = renderFormField({ label: 'Agent', control: agSelect });
        agWrap.classList.add('w-full', 'sm:w-48');
        filterBar.appendChild(agWrap);
      }

      if (fCfg.package) {
        const pkgSelect = renderSelect({
          value: filterState.packageId,
          placeholder: 'All packages',
          options: packages.map((p) => ({ value: p.id, label: p.name })),
          onChange: (val) => {
            filterState.packageId = val;
          }
        });
        const pkgWrap = renderFormField({ label: 'Package', control: pkgSelect });
        pkgWrap.classList.add('w-full', 'sm:w-48');
        filterBar.appendChild(pkgWrap);
      }

      const btnGroup = document.createElement('div');
      btnGroup.className = 'flex items-center gap-2 sm:ml-auto';
      btnGroup.appendChild(renderButton({
        label: 'Apply filters',
        variant: 'primary',
        size: 'sm',
        onClick: () => loadReportBody()
      }));
      btnGroup.appendChild(renderButton({
        label: 'Reset',
        variant: 'ghost',
        size: 'sm',
        onClick: () => {
          filterState = getDefaultFilters(activeReport);
          renderWorkspace();
        }
      }));
      filterBar.appendChild(btnGroup);
      workspace.appendChild(filterBar);
    }

    const bodySlot = document.createElement('div');
    bodySlot.className = 'space-y-4';
    workspace.appendChild(bodySlot);

    async function loadReportBody() {
      bodySlot.replaceChildren(renderSkeleton({ variant: 'table', rows: 6 }));
      try {
        const res = await activeReport.fetch({ ...filterState });
        const rows = res?.rows || [];
        const totals = res?.totals || {};
        currentData = { report: activeReport, rows, totals };

        bodySlot.innerHTML = '';

        // 1. Summary figures
        if (typeof activeReport.buildSummary === 'function') {
          const cards = activeReport.buildSummary(totals, rows) || [];
          if (cards.length > 0) {
            const grid = document.createElement('div');
            grid.className = 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3';
            for (const c of cards) {
              grid.appendChild(renderStatCard(c));
            }
            bodySlot.appendChild(grid);
          }
        }

        // 2. Optional Chart (only where it clarifies; accent + grays only)
        if (typeof activeReport.buildChart === 'function' && rows.length > 0) {
          const chartSpec = activeReport.buildChart(rows, totals);
          if (chartSpec) {
            const chartCard = document.createElement('div');
            chartCard.className = 'card';
            const chartObj = renderChart(chartSpec);
            chartCard.appendChild(chartObj.element);
            bodySlot.appendChild(chartCard);
          }
        }

        // 3. Report table
        if (rows.length === 0) {
          bodySlot.appendChild(renderEmptyState({
            title: 'No matching records',
            message: 'Try adjusting the date range or filters to view data.'
          }));
          return;
        }

        const tableCard = document.createElement('div');
        tableCard.className = 'card p-0 overflow-hidden';

        const scrollWrap = document.createElement('div');
        scrollWrap.className = 'overflow-x-auto max-h-[540px]';

        const table = document.createElement('table');
        table.className = 'table';

        const thead = document.createElement('thead');
        const headTr = document.createElement('tr');
        for (const col of activeReport.columns) {
          const th = document.createElement('th');
          if (col.align === 'right') th.className = 'num';
          th.textContent = col.label;
          headTr.appendChild(th);
        }
        thead.appendChild(headTr);

        const tbody = document.createElement('tbody');
        for (const row of rows) {
          const tr = document.createElement('tr');
          for (const col of activeReport.columns) {
            const td = document.createElement('td');
            if (col.align === 'right') td.className = 'num';
            const raw = row[col.key];
            if (typeof col.render === 'function') {
              const out = col.render(raw, row);
              if (out instanceof Node) td.appendChild(out);
              else td.textContent = String(out ?? '—');
            } else if (typeof col.format === 'function') {
              td.textContent = String(col.format(raw, row) ?? '—');
            } else {
              td.textContent = raw === null || raw === undefined || raw === '' ? '—' : String(raw);
            }
            tr.appendChild(td);
          }
          tbody.appendChild(tr);
        }

        table.append(thead, tbody);

        const hasTotals = activeReport.columns.some((c) => Boolean(c.totalKey));
        if (hasTotals) {
          const tfoot = document.createElement('tfoot');
          const footTr = document.createElement('tr');
          footTr.className = 'bg-surface-muted font-medium border-t border-border-strong';
          activeReport.columns.forEach((col, idx) => {
            const td = document.createElement('td');
            if (col.align === 'right') td.className = 'num';
            if (idx === 0 && !col.totalKey) {
              td.textContent = 'Total';
            } else {
              td.textContent = resolveTotalCell(col, totals);
            }
            footTr.appendChild(td);
          });
          tfoot.appendChild(footTr);
          table.appendChild(tfoot);
        }

        scrollWrap.appendChild(table);
        tableCard.appendChild(scrollWrap);
        bodySlot.appendChild(tableCard);
      } catch (err) {
        bodySlot.replaceChildren(renderErrorState({
          title: 'Failed to generate report',
          message: err?.message || 'Unable to load report data.',
          onRetry: loadReportBody
        }));
      }
    }

    loadReportBody();
  }

  renderReportNav();
  renderWorkspace();
}

export const initPage = initReportsPage;
if (!window.__MW_ADMIN_ROUTER__) initReportsPage();
