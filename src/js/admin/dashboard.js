import dayjs from 'dayjs';
import { initAdminShell } from './shell.js';
import {
  renderButton,
  renderChart,
  renderDateInput,
  renderEmptyState,
  renderErrorState,
  renderIcon,
  renderSelect,
  renderSkeleton,
  renderStatCard
} from '../components/index.js';
import { escapeHtml, formatBookletId, formatDate, formatMoney } from '../core/format.js';
import { can } from '../core/rbac.js';
import {
  agentsService,
  bookletsService,
  collectionsService,
  customersService,
  grantsService,
  reconciliationService,
  reportsService,
  settingsService,
  withdrawalsService
} from '../services/index.js';

const DEPOSIT_STATUS_LABELS = {
  matched: 'Settled',
  shortfall: 'Shortfall',
  excess: 'Surplus',
  pending: 'Pending'
};

/**
 * Reusable widget shell with consistent loading, empty, and error states.
 */
function createWidget({ title, subtitle = '', headerControl = null, skeletonVariant = 'lines', loader }) {
  const card = document.createElement('section');
  card.className = 'card space-y-4';

  const header = document.createElement('div');
  header.className = 'flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border';

  const titleWrap = document.createElement('div');
  const h2 = document.createElement('h2');
  h2.className = 'section-title';
  h2.textContent = title;
  titleWrap.appendChild(h2);

  if (subtitle) {
    const sub = document.createElement('p');
    sub.className = 'text-[12px] text-text-muted mt-0.5';
    sub.textContent = subtitle;
    titleWrap.appendChild(sub);
  }
  header.appendChild(titleWrap);

  if (headerControl instanceof Node) {
    header.appendChild(headerControl);
  }

  const body = document.createElement('div');
  card.append(header, body);

  const reload = async () => {
    body.replaceChildren(renderSkeleton({ variant: skeletonVariant, rows: 4 }));
    try {
      const result = await loader();
      if (!result) {
        body.replaceChildren(renderEmptyState({ message: 'No data available for this selection.' }));
      } else if (result instanceof Node) {
        body.replaceChildren(result);
      }
    } catch (err) {
      body.replaceChildren(renderErrorState({
        title: `Unable to load ${title.toLowerCase()}`,
        message: err?.message || 'An unexpected error occurred.',
        onRetry: reload
      }));
    }
  };

  reload();
  return { element: card, reload };
}

const AVATAR_TONES = [
  'mw-badge-success',
  'mw-badge-info',
  'mw-badge-warning',
  'mw-badge-neutral'
];

const PACKAGE_TONES = [
  { fill: 'is-success', dot: '#10B981' },
  { fill: 'is-info', dot: '#0EA5E9' },
  { fill: 'is-warning', dot: '#F59E0B' },
  { fill: 'is-violet', dot: '#8B5CF6' }
];

function getInitials(name = '') {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'AG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function renderStatusBadge(status, label) {
  const tone = status === 'matched'
    ? 'mw-badge-success'
    : status === 'shortfall'
      ? 'mw-badge-danger'
      : status === 'excess'
        ? 'mw-badge-info'
        : 'mw-badge-warning';

  const span = document.createElement('span');
  span.className = `mw-badge ${tone}`;
  span.innerHTML = `<span class="mw-badge-dot"></span>${escapeHtml(label)}`;
  return span;
}

function buildProgressCell(percent) {
  const clamped = Math.max(0, Math.min(100, percent));
  const toneClass = clamped >= 85 ? 'is-success' : clamped >= 50 ? 'is-warning' : 'is-danger';

  const wrap = document.createElement('div');
  wrap.className = 'min-w-[130px] space-y-1.5';

  const top = document.createElement('div');
  top.className = 'flex items-center justify-between gap-2 text-[12px]';
  top.innerHTML = `<span class="font-semibold text-text tabular-nums">${clamped}%</span>`;

  const track = document.createElement('div');
  track.className = 'mw-mini-bar';
  const fill = document.createElement('div');
  fill.className = `mw-mini-bar-fill ${toneClass}`;
  fill.style.width = `${clamped}%`;
  track.appendChild(fill);

  wrap.append(top, track);
  return wrap;
}

function buildShareCell(amount, total, toneClass = 'is-success') {
  const pct = total > 0 ? Math.round((Number(amount || 0) / total) * 100) : 0;
  const wrap = document.createElement('div');
  wrap.className = 'flex items-center gap-2.5 min-w-[110px]';

  const track = document.createElement('div');
  track.className = 'mw-mini-bar flex-1';
  const fill = document.createElement('div');
  fill.className = `mw-mini-bar-fill ${toneClass}`;
  fill.style.width = `${Number(amount || 0) > 0 ? Math.max(4, pct) : 0}%`;
  track.appendChild(fill);

  const label = document.createElement('span');
  label.className = 'text-[11px] font-medium text-text-muted tabular-nums w-8 text-right shrink-0';
  label.textContent = `${pct}%`;

  wrap.append(track, label);
  return wrap;
}

async function initDashboard() {
  const todayStr = dayjs().format('YYYY-MM-DD');

  const quickAction = renderButton({
    label: 'New customer',
    variant: 'primary',
    size: 'sm',
    attrs: { 'data-can': 'customers.create' },
    onClick: () => { window.location.href = '/admin/customers/new.html'; }
  });

  const shell = await initAdminShell({
    pageId: 'dashboard',
    title: 'Dashboard',
    subtitle: 'Daily operations and portfolio overview',
    breadcrumb: [{ label: 'Admin' }, { label: 'Dashboard' }],
    permission: 'dashboard.view',
    primaryAction: quickAction
  });

  if (!shell) return;

  const labels = await settingsService.getGroup('labels');
  const collectionLabel = labels.collection || 'Collection';
  const savingsLabel = labels.savings || 'Savings';
  const interestLabel = labels.interest || 'Interest';
  const grantLabel = labels.grant || 'Grant';
  const bookletLabel = labels.booklet || 'Booklet';
  const agentLabel = labels.agent || 'Agent';

  let selectedDate = todayStr;
  let trendDays = 30;

  // Registry of dashboard widgets, each declaring its own RBAC permission
  const widgetRegistry = [
    {
      id: 'today-glance',
      permission: 'dashboard.view',
      mount() {
        const dateCtrl = renderDateInput({
          value: selectedDate,
          max: todayStr,
          onChange: (val) => {
            if (!val) return;
            selectedDate = val;
            glanceWidget.reload();
            agentPerfWidget?.reload();
            reconWidget?.reload();
          }
        });
        dateCtrl.classList.add('w-auto');

        const glanceWidget = createWidget({
          title: 'Today at a glance',
          subtitle: `${collectionLabel}s against daily ${agentLabel.toLowerCase()} targets`,
          headerControl: dateCtrl,
          skeletonVariant: 'card',
          loader: async () => {
            const [agentsRes, daySummary, board] = await Promise.all([
              agentsService.list({ pageSize: Infinity }),
              reportsService.dailyCollectionSummary({ fromDate: selectedDate, toDate: selectedDate }),
              reconciliationService.getDailyBoard(selectedDate)
            ]);

            const agents = (agentsRes.items || []).filter((a) => a.status === 'active');
            const totalTarget = agents.reduce((s, a) => s + Number(a.dailyTarget || 0), 0);
            const dayRow = (daySummary.rows || [])[0] || { totalAmount: 0, count: 0 };
            const activeCollecting = board.filter((r) => r.expectedTotal > 0).length;
            const progressPct = totalTarget > 0 ? Math.min(100, Math.round((dayRow.totalAmount / totalTarget) * 100)) : 0;

            const grid = document.createElement('div');
            grid.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4';

            grid.appendChild(renderStatCard({
              label: `Total collected (${formatDate(selectedDate, 'DD MMM')})`,
              value: formatMoney(dayRow.totalAmount),
              subtext: `Target: ${formatMoney(totalTarget)}`,
              progress: progressPct,
              icon: 'wallet',
              tone: 'success'
            }));
            grid.appendChild(renderStatCard({
              label: 'Customer visits',
              value: String(dayRow.count),
              subtext: dayRow.count === 0 ? 'No posted visits for this date' : `${collectionLabel} entries posted`,
              icon: 'users',
              tone: 'info'
            }));
            grid.appendChild(renderStatCard({
              label: `Active ${agentLabel.toLowerCase()}s`,
              value: `${activeCollecting} / ${agents.length}`,
              subtext: 'Submitted collections for date',
              icon: 'user',
              tone: 'violet'
            }));
            grid.appendChild(renderStatCard({
              label: 'Target attainment',
              value: `${progressPct}%`,
              subtext: dayRow.totalAmount >= totalTarget ? 'Combined daily target met' : `${formatMoney(Math.max(0, totalTarget - dayRow.totalAmount))} remaining`,
              icon: 'award',
              tone: progressPct >= 85 ? 'success' : 'warning'
            }));
            return grid;
          }
        });
        return glanceWidget;
      }
    },
    {
      id: 'agent-performance',
      permission: 'agents.view',
      mount() {
        return createWidget({
          title: `${agentLabel} performance`,
          subtitle: 'Collected amount, target progress, visits and deposit status',
          skeletonVariant: 'table',
          loader: async () => {
            const [agentsRes, board, perfRes] = await Promise.all([
              agentsService.list({ pageSize: Infinity }),
              reconciliationService.getDailyBoard(selectedDate),
              reportsService.agentPerformance({ fromDate: selectedDate, toDate: selectedDate })
            ]);
            const agents = agentsRes.items || [];
            if (agents.length === 0) return null;

            const perfMap = new Map((perfRes.rows || []).map((p) => [p.agentId, p]));
            const boardMap = new Map(board.map((r) => [r.agentId, r]));

            const wrap = document.createElement('div');
            wrap.className = 'border border-border rounded-xl overflow-x-auto';

            const table = document.createElement('table');
            table.className = 'table-dashboard';
            table.innerHTML = `
              <thead>
                <tr>
                  <th>${escapeHtml(agentLabel)}</th>
                  <th>Zone</th>
                  <th class="num">Collected</th>
                  <th>Target progress</th>
                  <th class="num">Visits</th>
                  <th>Deposit status</th>
                </tr>
              </thead>
              <tbody></tbody>
            `;
            const tbody = table.querySelector('tbody');

            agents.forEach((agent, idx) => {
              const perf = perfMap.get(agent.id) || { totalCollected: 0, visits: 0 };
              const rec = boardMap.get(agent.id);
              const target = Number(agent.dailyTarget || 0);
              const pct = target > 0 ? Math.min(100, Math.round((perf.totalCollected / target) * 100)) : 0;
              const statusKey = rec?.status || 'pending';
              const statusText = DEPOSIT_STATUS_LABELS[statusKey] || 'Pending';
              const targetMet = target > 0 && perf.totalCollected >= target;
              const avatarTone = AVATAR_TONES[idx % AVATAR_TONES.length];

              const tr = document.createElement('tr');
              tr.className = 'cursor-pointer';
              tr.addEventListener('click', () => {
                const detailUrl = `/admin/agents/detail.html?id=${encodeURIComponent(agent.id)}`;
                if (typeof window.__MW_NAVIGATE__ === 'function') {
                  window.__MW_NAVIGATE__(detailUrl);
                } else {
                  window.location.href = detailUrl;
                }
              });

              tr.innerHTML = `
                <td>
                  <div class="flex items-center gap-2.5 min-w-[160px]">
                    <span class="w-8 h-8 rounded-full border text-[11px] font-semibold inline-flex items-center justify-center shrink-0 ${avatarTone}">${escapeHtml(getInitials(agent.name))}</span>
                    <div class="min-w-0">
                      <div class="font-medium text-text truncate">${escapeHtml(agent.name)}</div>
                      <div class="text-[11px] text-text-muted tabular-nums">Target: ${escapeHtml(formatMoney(target))}</div>
                    </div>
                  </div>
                </td>
                <td><span class="mw-badge mw-badge-neutral">${escapeHtml(agent.zone || '—')}</span></td>
                <td class="num font-semibold">
                  ${targetMet ? '<span class="inline-block w-1.5 h-1.5 rounded-full bg-[#10B981] mr-1.5 align-middle"></span>' : ''}${escapeHtml(formatMoney(perf.totalCollected))}
                </td>
                <td></td>
                <td class="num"><span class="mw-badge mw-badge-neutral tabular-nums">${escapeHtml(String(perf.visits))}</span></td>
                <td></td>
              `;
              tr.children[3].appendChild(buildProgressCell(pct));
              tr.children[5].appendChild(renderStatusBadge(statusKey, statusText));
              tbody.appendChild(tr);
            });

            wrap.appendChild(table);
            return wrap;
          }
        });
      }
    },
    {
      id: 'collections-trend',
      permission: 'collections.view',
      mount() {
        const rangeSelect = renderSelect({
          value: String(trendDays),
          options: [
            { value: '14', label: 'Last 14 days' },
            { value: '30', label: 'Last 30 days' },
            { value: '60', label: 'Last 60 days' },
            { value: '90', label: 'Last 90 days' }
          ],
          onChange: (val) => {
            trendDays = Number(val || 30);
            trendWidget.reload();
          }
        });
        rangeSelect.classList.add('w-auto');

        const trendWidget = createWidget({
          title: `${collectionLabel}s trend`,
          subtitle: 'Daily gross collections across all agents',
          headerControl: rangeSelect,
          loader: async () => {
            const fromDate = dayjs(todayStr).subtract(trendDays - 1, 'day').format('YYYY-MM-DD');
            const summaryRes = await reportsService.dailyCollectionSummary({ fromDate, toDate: todayStr });
            const summary = summaryRes.rows || [];
            if (summary.length === 0) return null;

            const chartObj = renderChart({
              type: 'line',
              height: 240,
              data: {
                labels: summary.map((row) => formatDate(row.date, 'DD MMM')),
                datasets: [
                  {
                    label: `${collectionLabel}s (NGN)`,
                    data: summary.map((row) => row.totalAmount)
                  }
                ]
              }
            });
            return chartObj.element;
          }
        });
        return trendWidget;
      }
    },
    {
      id: 'reconciliation-status',
      permission: 'reconciliation.view',
      mount() {
        return createWidget({
          title: 'Reconciliation status',
          subtitle: 'Daily deposit matching and shortfalls requiring attention',
          loader: async () => {
            const [board, recHistory] = await Promise.all([
              reconciliationService.getDailyBoard(selectedDate),
              reconciliationService.listReconciliations({ filters: { status: 'shortfall' }, pageSize: 5 })
            ]);

            const matched = board.filter((r) => r.status === 'matched').length;
            const shortfall = board.filter((r) => r.status === 'shortfall').length;
            const pending = board.filter((r) => r.status === 'pending').length;

            const container = document.createElement('div');
            container.className = 'space-y-4';

            const stats = document.createElement('div');
            stats.className = 'grid grid-cols-3 gap-3';
            stats.innerHTML = `
              <div class="mw-recon-tile is-success border rounded-lg p-3">
                <div class="text-[12px] font-medium text-text-muted">Settled</div>
                <div class="mw-recon-value text-[20px] font-semibold tabular-nums mt-0.5">${matched}</div>
              </div>
              <div class="mw-recon-tile is-danger border rounded-lg p-3">
                <div class="text-[12px] font-medium text-text-muted">Shortfall</div>
                <div class="mw-recon-value text-[20px] font-semibold tabular-nums mt-0.5">${shortfall}</div>
              </div>
              <div class="mw-recon-tile is-warning border rounded-lg p-3">
                <div class="text-[12px] font-medium text-text-muted">Pending</div>
                <div class="mw-recon-value text-[20px] font-semibold tabular-nums mt-0.5">${pending}</div>
              </div>
            `;
            container.appendChild(stats);

            const shortfalls = recHistory.items || [];
            const listWrap = document.createElement('div');
            listWrap.className = 'space-y-2';

            const heading = document.createElement('div');
            heading.className = 'text-[13px] font-medium text-text';
            heading.textContent = 'Shortfalls needing attention';
            listWrap.appendChild(heading);

            if (shortfalls.length === 0) {
              listWrap.appendChild(renderEmptyState({ message: 'No unresolved shortfalls recorded.' }));
            } else {
              const ul = document.createElement('div');
              ul.className = 'divide-y divide-border border border-border rounded-xl overflow-hidden';
              for (const s of shortfalls) {
                const row = document.createElement('div');
                row.className = 'px-3.5 py-2.5 flex items-center justify-between gap-3 text-[13px] hover:bg-surface-muted transition-colors';
                row.innerHTML = `
                  <div class="min-w-0">
                    <div class="font-medium text-text truncate">${escapeHtml(s.agentName)}</div>
                    <div class="text-[12px] text-text-muted">${escapeHtml(formatDate(s.date))} · ${escapeHtml(s.resolutionNote || 'Variance recorded')}</div>
                  </div>
                  <span class="mw-badge mw-badge-danger tabular-nums shrink-0">${escapeHtml(formatMoney(s.variance))}</span>
                `;
                ul.appendChild(row);
              }
              listWrap.appendChild(ul);
            }

            const linkRow = document.createElement('div');
            linkRow.innerHTML = '<a href="/admin/reconciliation.html" class="text-[13px] text-accent hover:underline">Open reconciliation board</a>';
            listWrap.appendChild(linkRow);

            container.appendChild(listWrap);
            return container;
          }
        });
      }
    },
    {
      id: 'pending-actions',
      permission: 'dashboard.view',
      mount() {
        return createWidget({
          title: 'Pending actions',
          subtitle: 'Items awaiting review or approval',
          loader: async () => {
            const rows = [];

            if (can('withdrawals.view', shell.session)) {
              const w = await withdrawalsService.list({ filters: { status: 'pending' }, pageSize: 1 });
              rows.push({
                label: 'Withdrawals awaiting approval',
                count: w.total,
                href: '/admin/withdrawals.html'
              });
            }

            if (can('collections.view', shell.session)) {
              const adj = await collectionsService.listAdjustments({ filters: { status: 'pending' }, pageSize: 1 });
              rows.push({
                label: `${collectionLabel} adjustment requests`,
                count: adj.total,
                href: '/admin/collections.html?tab=adjustments'
              });
            }

            if (can('grants.view', shell.session)) {
              const g = await grantsService.listApplications({ filters: { status: 'pending' }, pageSize: 1 });
              rows.push({
                label: `${grantLabel} applications`,
                count: g.total,
                href: '/admin/grants.html'
              });
            }

            if (rows.length === 0) return null;

            const list = document.createElement('div');
            list.className = 'divide-y divide-border border border-border rounded-xl overflow-hidden';
            for (const item of rows) {
              const a = document.createElement('a');
              a.href = item.href;
              a.className = 'px-3.5 py-3 flex items-center justify-between gap-3 hover:bg-surface-muted transition-colors text-[13px]';

              const labelEl = document.createElement('span');
              labelEl.className = 'font-medium text-text';
              labelEl.textContent = item.label;

              const rightWrap = document.createElement('span');
              rightWrap.className = 'flex items-center gap-2 shrink-0';

              const badge = document.createElement('span');
              badge.className = `mw-badge ${item.count > 0 ? 'mw-badge-warning' : 'mw-badge-neutral'} tabular-nums`;
              badge.textContent = `${item.count} pending`;

              rightWrap.append(badge, renderIcon('chevron-right', { size: 14, className: 'text-text-muted' }));
              a.append(labelEl, rightWrap);
              list.appendChild(a);
            }
            return list;
          }
        });
      }
    },
    {
      id: 'savings-portfolio',
      permission: 'dashboard.portfolio.view',
      mount() {
        return createWidget({
          title: `${savingsLabel} portfolio`,
          subtitle: `Balances by package and term, plus ${bookletLabel.toLowerCase()}s maturing in 30 days`,
          loader: async () => {
            const portfolio = await reportsService.savingsPortfolio();
            const container = document.createElement('div');
            container.className = 'space-y-4';

            const topStats = document.createElement('div');
            topStats.className = 'grid grid-cols-1 sm:grid-cols-3 gap-3';
            topStats.appendChild(renderStatCard({
              label: `Total ${savingsLabel.toLowerCase()} held`,
              value: formatMoney(portfolio.totalPrincipal),
              subtext: `Across ${portfolio.activeBooklets} active/matured ${bookletLabel.toLowerCase()}s`,
              icon: 'wallet',
              tone: 'success'
            }));
            topStats.appendChild(renderStatCard({
              label: 'Maturing in 30 days',
              value: String(portfolio.upcomingMaturities.count),
              subtext: `${formatMoney(portfolio.upcomingMaturities.totalPrincipal)} principal`,
              icon: 'calendar',
              tone: 'warning'
            }));
            topStats.appendChild(renderStatCard({
              label: 'Active packages',
              value: String(portfolio.byPackage.filter((p) => p.count > 0).length),
              subtext: 'Configured in Settings',
              icon: 'layout-grid',
              tone: 'info'
            }));
            container.appendChild(topStats);

            const tablesGrid = document.createElement('div');
            tablesGrid.className = 'grid grid-cols-1 lg:grid-cols-2 gap-4';

            const pkgTotalBalance = portfolio.byPackage.reduce((s, p) => s + Number(p.totalBalance || 0), 0);
            const pkgTotalCount = portfolio.byPackage.reduce((s, p) => s + Number(p.count || 0), 0);

            const pkgTableWrap = document.createElement('div');
            pkgTableWrap.className = 'border border-border rounded-xl overflow-x-auto';
            const pkgTable = document.createElement('table');
            pkgTable.className = 'table-dashboard';
            pkgTable.innerHTML = `
              <thead>
                <tr>
                  <th>Package</th>
                  <th class="num">${escapeHtml(bookletLabel)}s</th>
                  <th>Share</th>
                  <th class="num">Balance</th>
                </tr>
              </thead>
              <tbody></tbody>
              <tfoot>
                <tr>
                  <td>Total</td>
                  <td class="num">${pkgTotalCount}</td>
                  <td></td>
                  <td class="num">${escapeHtml(formatMoney(pkgTotalBalance))}</td>
                </tr>
              </tfoot>
            `;
            const pkgTbody = pkgTable.querySelector('tbody');
            portfolio.byPackage.forEach((p, idx) => {
              const tone = PACKAGE_TONES[idx % PACKAGE_TONES.length];
              const tr = document.createElement('tr');
              tr.innerHTML = `
                <td>
                  <div class="flex items-center gap-2">
                    <span class="w-2 h-2 rounded-full shrink-0" style="background-color:${tone.dot}"></span>
                    <span class="font-medium text-text">${escapeHtml(p.packageName)}</span>
                  </div>
                </td>
                <td class="num"><span class="mw-badge mw-badge-neutral tabular-nums">${p.count}</span></td>
                <td></td>
                <td class="num font-semibold">${escapeHtml(formatMoney(p.totalBalance))}</td>
              `;
              tr.children[2].appendChild(buildShareCell(p.totalBalance, pkgTotalBalance, tone.fill));
              pkgTbody.appendChild(tr);
            });
            pkgTableWrap.appendChild(pkgTable);

            const termTotalBalance = portfolio.byTerm.reduce((s, t) => s + Number(t.totalBalance || 0), 0);
            const termTotalCount = portfolio.byTerm.reduce((s, t) => s + Number(t.count || 0), 0);

            const termTableWrap = document.createElement('div');
            termTableWrap.className = 'border border-border rounded-xl overflow-x-auto';
            const termTable = document.createElement('table');
            termTable.className = 'table-dashboard';
            termTable.innerHTML = `
              <thead>
                <tr>
                  <th>Term</th>
                  <th class="num">${escapeHtml(bookletLabel)}s</th>
                  <th>Share</th>
                  <th class="num">Balance</th>
                </tr>
              </thead>
              <tbody></tbody>
              <tfoot>
                <tr>
                  <td>Total</td>
                  <td class="num">${termTotalCount}</td>
                  <td></td>
                  <td class="num">${escapeHtml(formatMoney(termTotalBalance))}</td>
                </tr>
              </tfoot>
            `;
            const termTbody = termTable.querySelector('tbody');
            for (const t of portfolio.byTerm) {
              const tr = document.createElement('tr');
              tr.innerHTML = `
                <td><span class="mw-badge mw-badge-info">${escapeHtml(t.label)}</span></td>
                <td class="num"><span class="mw-badge mw-badge-neutral tabular-nums">${t.count}</span></td>
                <td></td>
                <td class="num font-semibold">${escapeHtml(formatMoney(t.totalBalance))}</td>
              `;
              tr.children[2].appendChild(buildShareCell(t.totalBalance, termTotalBalance, 'is-info'));
              termTbody.appendChild(tr);
            }
            termTableWrap.appendChild(termTable);

            tablesGrid.append(pkgTableWrap, termTableWrap);
            container.appendChild(tablesGrid);

            const upcoming = portfolio.upcomingMaturities.items.slice(0, 5);
            if (upcoming.length > 0) {
              const upWrap = document.createElement('div');
              upWrap.className = 'space-y-2';
              upWrap.innerHTML = '<div class="text-[13px] font-medium text-text">Next maturing booklets (30 days)</div>';
              const upTable = document.createElement('div');
              upTable.className = 'border border-border rounded-xl overflow-x-auto';
              upTable.innerHTML = `
                <table class="table-dashboard">
                  <thead>
                    <tr>
                      <th>${escapeHtml(bookletLabel)} ID</th>
                      <th>Maturity date</th>
                      <th>Timeline</th>
                      <th class="num">Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${upcoming.map((b) => {
                      const daysLeft = dayjs(b.maturityDate).startOf('day').diff(dayjs().startOf('day'), 'day');
                      const dueBadgeClass = daysLeft <= 7 ? 'mw-badge-warning' : 'mw-badge-info';
                      const dueLabel = daysLeft <= 0 ? 'Due today' : daysLeft === 1 ? 'In 1 day' : `In ${daysLeft} days`;
                      return `
                        <tr>
                          <td>
                            <a href="/admin/booklets/detail.html?id=${encodeURIComponent(b.id)}" class="font-medium text-accent hover:underline tabular-nums">
                              ${escapeHtml(formatBookletId(b.id))}
                            </a>
                          </td>
                          <td>${escapeHtml(formatDate(b.maturityDate))}</td>
                          <td><span class="mw-badge ${dueBadgeClass} tabular-nums"><span class="mw-badge-dot"></span>${escapeHtml(dueLabel)}</span></td>
                          <td class="num font-semibold">${escapeHtml(formatMoney(b.balance))}</td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              `;
              upWrap.appendChild(upTable);
              container.appendChild(upWrap);
            }

            return container;
          }
        });
      }
    },
    {
      id: 'company-overview',
      permission: 'dashboard.company.view',
      mount() {
        return createWidget({
          title: 'Company overview',
          subtitle: `Customers, active ${bookletLabel.toLowerCase()}s, ${interestLabel.toLowerCase()} liability and ${grantLabel.toLowerCase()} pool`,
          skeletonVariant: 'card',
          loader: async () => {
            const [cusRes, allBookletsRes, unusedRes, liability, pool] = await Promise.all([
              customersService.list({ filters: { status: 'active' }, pageSize: 1 }),
              bookletsService.list({ filters: { status: 'active' }, pageSize: 1 }),
              bookletsService.list({ filters: { status: 'unused' }, pageSize: 1 }),
              reportsService.interestLiabilityEstimate(),
              grantsService.getPoolSummary()
            ]);

            const grid = document.createElement('div');
            grid.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4';

            grid.appendChild(renderStatCard({
              label: 'Active customers',
              value: String(cusRes.total),
              subtext: 'Onboarded accounts',
              icon: 'users',
              tone: 'info'
            }));
            grid.appendChild(renderStatCard({
              label: `Active ${bookletLabel.toLowerCase()}s`,
              value: String(allBookletsRes.total),
              subtext: `${unusedRes.total} unused in stock`,
              icon: 'book-open',
              tone: 'success'
            }));
            grid.appendChild(renderStatCard({
              label: `${interestLabel} liability estimate`,
              value: formatMoney(liability.estimatedLiability),
              subtext: 'Projected at maturity',
              icon: 'bar-chart-2',
              tone: 'warning'
            }));
            grid.appendChild(renderStatCard({
              label: `${grantLabel} pool set aside`,
              value: formatMoney(pool.poolAmount),
              subtext: `${formatMoney(pool.remainingPool)} remaining`,
              icon: 'award',
              tone: 'violet'
            }));
            return grid;
          }
        });
      }
    }
  ];

  // Mount permitted widgets in deterministic dashboard order
  let agentPerfWidget = null;
  let reconWidget = null;

  const permittedIds = new Set(
    widgetRegistry.filter((w) => can(w.permission, shell.session)).map((w) => w.id)
  );

  const mountedById = new Map();
  for (const def of widgetRegistry) {
    if (!permittedIds.has(def.id)) continue;
    const w = def.mount();
    mountedById.set(def.id, w);
    if (def.id === 'agent-performance') agentPerfWidget = w;
    if (def.id === 'reconciliation-status') reconWidget = w;
  }

  if (mountedById.has('today-glance')) shell.contentEl.appendChild(mountedById.get('today-glance').element);
  if (mountedById.has('company-overview')) shell.contentEl.appendChild(mountedById.get('company-overview').element);

  if (mountedById.has('collections-trend') || mountedById.has('pending-actions')) {
    const row = document.createElement('div');
    row.className = 'grid grid-cols-1 lg:grid-cols-3 gap-4 items-start';
    if (mountedById.has('collections-trend')) {
      const trendEl = mountedById.get('collections-trend').element;
      trendEl.classList.add('lg:col-span-2');
      row.appendChild(trendEl);
    }
    if (mountedById.has('pending-actions')) {
      row.appendChild(mountedById.get('pending-actions').element);
    }
    shell.contentEl.appendChild(row);
  }

  if (mountedById.has('agent-performance') || mountedById.has('reconciliation-status')) {
    const row = document.createElement('div');
    row.className = 'grid grid-cols-1 lg:grid-cols-3 gap-4 items-start';
    if (mountedById.has('agent-performance')) {
      const perfEl = mountedById.get('agent-performance').element;
      perfEl.classList.add('lg:col-span-2');
      row.appendChild(perfEl);
    }
    if (mountedById.has('reconciliation-status')) {
      row.appendChild(mountedById.get('reconciliation-status').element);
    }
    shell.contentEl.appendChild(row);
  }

  if (mountedById.has('savings-portfolio')) {
    shell.contentEl.appendChild(mountedById.get('savings-portfolio').element);
  }

  shell.refreshPermissions();
}

export const initPage = initDashboard;
if (!window.__MW_ADMIN_ROUTER__) initDashboard();
