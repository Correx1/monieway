import dayjs from 'dayjs';
import { initAdminShell, navigateAdmin } from './shell.js';
import {
  confirmDialog,
  createDataTable,
  renderButton,
  renderDropdownMenu,
  renderEmptyState,
  renderErrorState,
  renderKvList,
  renderSelect,
  renderSkeleton,
  renderStatCard,
  renderTabs
} from '../components/index.js';
import { escapeHtml, formatDate, formatDateTime, formatMoney, formatPhone } from '../core/format.js';
import { can } from '../core/rbac.js';
import { toast } from '../core/ui.js';
import {
  agentsService,
  auditService,
  customersService,
  reconciliationService,
  settingsService
} from '../services/index.js';
import { openAgentFormModal, openBulkReassignFromAgentModal, openSetTargetModal } from './agent-modals.js';

function getInitials(name = '') {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function makeBadge(label, tone = 'mw-badge-neutral') {
  const span = document.createElement('span');
  span.className = `mw-badge ${tone}`;
  span.textContent = label;
  return span;
}

function formatOverrideSummary(override) {
  if (!override) return 'Global settings';
  if (override.model === 'percentage') return `Override (${override.ratePercent ?? 0}%)`;
  if (override.model === 'flat_per_day') return `Override (${formatMoney(override.flatPerDay ?? 0)} / day)`;
  if (override.model === 'flat_per_customer') return `Override (${formatMoney(override.flatPerNewCustomer ?? 0)} / saver)`;
  if (override.model === 'salary') return `Override (${formatMoney(override.salaryAmount ?? 0)} salary)`;
  return `Override (${override.model})`;
}

async function initAgentDetail() {
  const params = new URLSearchParams(window.location.search);
  const agentId = params.get('id');
  let activeTabId = 'overview';

  const shell = await initAdminShell({
    pageId: 'agents',
    title: 'Agent detail',
    breadcrumb: [
      { label: 'Admin', href: '/admin/dashboard.html' },
      { label: 'Agents', href: '/admin/agents/index.html' },
      { label: 'Detail' }
    ],
    permission: 'agents.view'
  });

  if (!shell) return;

  if (!agentId) {
    shell.contentEl.appendChild(renderErrorState({
      title: 'Missing agent ID',
      message: 'Select an agent from the Agents list to view performance and earnings.',
      retryLabel: 'Back to agents',
      onRetry: () => navigateAdmin('/admin/agents/index.html')
    }));
    return;
  }

  const labels = await settingsService.getGroup('labels');
  const bookletLabel = labels.booklet || 'Booklet';
  const collectionLabel = labels.collection || 'Collection';

  async function renderView() {
    shell.contentEl.replaceChildren(renderSkeleton({ variant: 'card' }));

    let agent;
    let monthSummary;
    let allAgentsRes;
    try {
      [agent, monthSummary, allAgentsRes] = await Promise.all([
        agentsService.getById(agentId),
        agentsService.getMonthSummary(agentId),
        agentsService.list({ pageSize: Infinity })
      ]);
    } catch (err) {
      shell.contentEl.replaceChildren(renderErrorState({
        title: 'Unable to load agent',
        message: err?.message || 'Agent record not found.',
        onRetry: renderView
      }));
      return;
    }

    const allAgents = allAgentsRes.items || [];
    const isActive = agent.status === 'active';
    const titleEl = document.querySelector('h1.page-title');
    if (titleEl) titleEl.textContent = agent.name;
    document.title = `MonieWay — ${agent.name}`;

    // 1. Clean Top Header Actions: Primary Edit modal + More ▾ dropdown
    const actionsRow = document.createElement('div');
    actionsRow.className = 'flex flex-wrap items-center gap-2';

    actionsRow.appendChild(renderButton({
      label: 'Edit agent',
      variant: 'primary',
      size: 'sm',
      icon: 'pencil',
      attrs: { 'data-can': 'agents.edit' },
      onClick: () => openAgentFormModal({ agent, onSaved: renderView })
    }));

    const moreItems = [
      {
        label: 'Set daily target',
        icon: 'sliders-horizontal',
        permission: 'agents.edit',
        onClick: () => openSetTargetModal({ agent, onSaved: renderView })
      },
      {
        label: 'Bulk reassign customers',
        icon: 'refresh-cw',
        permission: 'customers.reassign',
        onClick: () => openBulkReassignFromAgentModal({ agent, agents: allAgents, onSaved: renderView })
      },
      {
        label: 'Reset agent PIN',
        icon: 'lock',
        permission: 'agents.pin.reset',
        onClick: async () => {
          const ok = await confirmDialog({
            title: 'Reset agent PIN',
            message: `Reset mobile app PIN for ${agent.name} back to default (1234)?`,
            confirmLabel: 'Reset PIN'
          });
          if (!ok) return;
          await agentsService.resetPin(agent.id, '1234');
          toast.success('Agent PIN reset to 1234');
        }
      },
      {
        label: isActive ? 'Set inactive' : 'Set active',
        icon: isActive ? 'sliders-horizontal' : 'check-circle-2',
        permission: 'agents.edit',
        onClick: async () => {
          const nextStatus = isActive ? 'inactive' : 'active';
          const goingInactive = nextStatus === 'inactive';
          const ok = await confirmDialog({
            title: goingInactive ? 'Set agent status to Inactive?' : 'Set agent status to Active?',
            message: goingInactive
              ? `${agent.name}'s collections and customer assignments remain preserved. They will be paused from field app login until reactivated.`
              : `Restore active field status for ${agent.name}?`,
            confirmLabel: goingInactive ? 'Set inactive' : 'Set active',
            danger: false
          });
          if (!ok) return;
          await agentsService.update(agent.id, { status: nextStatus });
          toast.success(goingInactive ? 'Agent status set to Inactive' : 'Agent status set to Active');
          renderView();
        }
      }
    ];

    if (moreItems.some((item) => !item.permission || can(item.permission, shell.session))) {
      actionsRow.appendChild(renderDropdownMenu({
        triggerLabel: 'More',
        triggerIcon: 'chevron-down',
        triggerIconPosition: 'right',
        triggerVariant: 'secondary',
        triggerSize: 'sm',
        triggerAriaLabel: 'More agent actions',
        items: moreItems,
        can: (perm) => can(perm, shell.session)
      }));
    }

    shell.setPrimaryAction(actionsRow);

    // 2. Profile Hero Summary Card (pinned above tabs)
    const heroCard = document.createElement('section');
    heroCard.className = 'card p-5 flex flex-col md:flex-row md:items-center justify-between gap-4';

    const leftProfile = document.createElement('div');
    leftProfile.className = 'flex items-center gap-4 min-w-0';

    const avatar = document.createElement('div');
    avatar.className = 'w-14 h-14 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700 font-semibold text-[16px] flex items-center justify-center shrink-0 select-none';
    avatar.textContent = getInitials(agent.name);
    avatar.setAttribute('aria-hidden', 'true');

    const meta = document.createElement('div');
    meta.className = 'min-w-0 space-y-1';

    const nameRow = document.createElement('div');
    nameRow.className = 'flex items-center gap-2.5 flex-wrap';
    const nameTitle = document.createElement('div');
    nameTitle.className = 'text-[17px] font-semibold text-text truncate';
    nameTitle.textContent = agent.name;
    nameRow.append(
      nameTitle,
      makeBadge(isActive ? 'Active' : 'Inactive', isActive ? 'mw-badge-success' : 'mw-badge-warning')
    );

    const subLine1 = document.createElement('div');
    subLine1.className = 'text-[13px] text-text-muted truncate';
    subLine1.textContent = `${formatPhone(agent.phone)} · ${agent.zone || 'No zone assigned'}`;

    const subLine2 = document.createElement('div');
    subLine2.className = 'text-[12px] text-text-muted';
    subLine2.textContent = `ID: ${agent.id} · ${agent.region || 'Asaba, Delta State'}`;

    meta.append(nameRow, subLine1, subLine2);
    leftProfile.append(avatar, meta);

    const rightMetrics = document.createElement('div');
    rightMetrics.className = 'flex flex-wrap items-center gap-5 sm:gap-7 md:text-right border-t md:border-t-0 pt-3 md:pt-0 border-border shrink-0';
    rightMetrics.innerHTML = `
      <div>
        <div class="text-[11px] uppercase tracking-wider text-text-muted">Daily target</div>
        <div class="text-[16px] font-semibold tabular-nums text-text mt-0.5">${escapeHtml(formatMoney(agent.dailyTarget))}</div>
      </div>
      <div>
        <div class="text-[11px] uppercase tracking-wider text-text-muted">Portfolio</div>
        <div class="text-[16px] font-semibold tabular-nums text-text mt-0.5">${agent.customerCount} savers</div>
      </div>
      <div>
        <div class="text-[11px] uppercase tracking-wider text-text-muted">Commission</div>
        <div class="text-[13px] font-medium text-text mt-1">${escapeHtml(formatOverrideSummary(agent.commissionOverride))}</div>
      </div>
    `;

    heroCard.append(leftProfile, rightMetrics);

    const todayPct = agent.dailyTarget > 0 ? Math.min(100, Math.round((agent.todayCollected / agent.dailyTarget) * 100)) : 0;

    // 3. Tabs
    const tabs = renderTabs({
      activeId: activeTabId,
      can: (perm) => can(perm, shell.session),
      onChange: (id) => { activeTabId = id; },
      items: [
        {
          id: 'overview',
          label: 'Overview',
          content: () => {
            const wrap = document.createElement('div');
            wrap.className = 'space-y-5';

            const stats = document.createElement('div');
            stats.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4';
            stats.append(
              renderStatCard({
                label: `Today's ${collectionLabel.toLowerCase()}`,
                value: formatMoney(agent.todayCollected),
                subtext: `${todayPct}% of ${formatMoney(agent.dailyTarget)} target`,
                progress: todayPct,
                icon: 'wallet'
              }),
              renderStatCard({
                label: 'Month total',
                value: formatMoney(monthSummary.totalCollected),
                subtext: `${monthSummary.visits} visits across ${monthSummary.activeDays} days`,
                icon: 'bar-chart-2'
              }),
              renderStatCard({
                label: '7-day average',
                value: formatMoney(agent.sevenDayAvg),
                subtext: 'Average per working day',
                icon: 'calendar'
              }),
              renderStatCard({
                label: 'Assigned customers',
                value: String(agent.customerCount),
                subtext: `${agent.bookletStock} unused ${bookletLabel.toLowerCase()}s in stock`,
                icon: 'users'
              })
            );

            // Balanced 2-column profile breakdown grid
            const infoGrid = document.createElement('div');
            infoGrid.className = 'grid grid-cols-1 lg:grid-cols-2 gap-4';

            const identityCard = document.createElement('section');
            identityCard.className = 'card p-5 space-y-3';
            identityCard.innerHTML = '<h2 class="section-title pb-2 border-b border-border">Identity & territory</h2>';
            identityCard.appendChild(renderKvList({
              items: [
                { label: 'Agent ID', value: agent.id },
                { label: 'Phone number', value: formatPhone(agent.phone) },
                { label: 'Assigned zone', value: agent.zone || '—' },
                { label: 'Region', value: agent.region || '—' },
                { label: 'Account status', value: makeBadge(isActive ? 'Active' : 'Inactive', isActive ? 'mw-badge-success' : 'mw-badge-warning') }
              ]
            }));

            const opsCard = document.createElement('section');
            opsCard.className = 'card p-5 space-y-3';
            const opsHead = document.createElement('div');
            opsHead.className = 'flex items-center justify-between gap-2 pb-2 border-b border-border';
            opsHead.innerHTML = '<h2 class="section-title">Targets, commission & device</h2>';
            opsHead.appendChild(renderButton({
              label: 'Edit',
              variant: 'ghost',
              size: 'sm',
              icon: 'pencil',
              attrs: { 'data-can': 'agents.edit' },
              onClick: () => openAgentFormModal({ agent, onSaved: renderView })
            }));
            opsCard.appendChild(opsHead);
            opsCard.appendChild(renderKvList({
              items: [
                { label: 'Daily collection target', value: formatMoney(agent.dailyTarget), numeric: true },
                { label: 'Commission rule', value: formatOverrideSummary(agent.commissionOverride) },
                { label: 'Device policy', value: agent.devicePolicy || '—' },
                { label: `Unused ${bookletLabel.toLowerCase()} stock`, value: String(agent.bookletStock), numeric: true }
              ]
            }));

            infoGrid.append(identityCard, opsCard);
            wrap.append(stats, infoGrid);
            return wrap;
          }
        },
        {
          id: 'customers',
          label: `Customers (${agent.customerCount})`,
          content: () => createDataTable({
            pageSize: 10,
            searchPlaceholder: 'Search assigned customers...',
            columns: [
              {
                key: 'name',
                label: 'Customer',
                sortable: true,
                render: (v) => {
                  const s = document.createElement('span');
                  s.className = 'font-medium text-text';
                  s.textContent = v || '—';
                  return s;
                }
              },
              { key: 'phone', label: 'Phone', render: (v) => formatPhone(v) },
              { key: 'bookletCount', label: `${bookletLabel}s`, type: 'number', sortable: true },
              { key: 'totalBalance', label: 'Balance', type: 'money', sortable: true },
              { key: 'status', label: 'Status', render: (v) => (v === 'active' ? 'Active' : 'Inactive') }
            ],
            onRowClick: (row) => navigateAdmin(`/admin/customers/detail.html?id=${encodeURIComponent(row.id)}`),
            exportFilename: `agent-${agent.id}-customers.csv`,
            emptyMessage: 'No customers assigned to this agent.',
            fetchData: (q) => customersService.list({
              ...q,
              filters: { ...(q.filters || {}), agentId: agent.id }
            })
          }).element
        },
        {
          id: 'collections',
          label: `${collectionLabel}s (by day)`,
          content: () => {
            const box = document.createElement('div');
            box.className = 'card p-5 space-y-4';

            const header = document.createElement('div');
            header.className = 'flex items-center justify-between gap-2 pb-3 border-b border-border';
            header.innerHTML = `<h2 class="section-title">Daily ${collectionLabel.toLowerCase()} totals</h2>`;

            const tableHost = document.createElement('div');
            let daysWindow = '30';

            const loadDaily = async () => {
              const toDate = dayjs().format('YYYY-MM-DD');
              const fromDate = dayjs().subtract(Number(daysWindow) - 1, 'day').format('YYYY-MM-DD');
              const rows = await agentsService.getDailyCollections(agent.id, { fromDate, toDate });

              if (rows.length === 0) {
                tableHost.replaceChildren(renderEmptyState({ message: 'No collections recorded in this range.' }));
                return;
              }

              const wrap = document.createElement('div');
              wrap.className = 'border border-border rounded-[var(--radius)] overflow-x-auto max-h-[420px] overflow-y-auto';
              wrap.innerHTML = `
                <table class="table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th class="num">Visits</th>
                      <th class="num">Collected</th>
                      <th class="num">Target</th>
                      <th>Progress</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${rows.map((r) => {
                      const pct = Math.min(100, Math.max(0, Number(r.progressPercent || 0)));
                      return `
                        <tr>
                          <td class="whitespace-nowrap tabular-nums">${escapeHtml(formatDate(r.date))}</td>
                          <td class="num tabular-nums">${r.visits}</td>
                          <td class="num font-semibold tabular-nums">${escapeHtml(formatMoney(r.totalAmount))}</td>
                          <td class="num tabular-nums">${escapeHtml(formatMoney(r.dailyTarget))}</td>
                          <td>
                            <div class="flex items-center gap-2 min-w-[120px]">
                              <div class="progress-track flex-1"><div class="progress-fill" style="width:${pct}%"></div></div>
                              <span class="text-[12px] tabular-nums text-text-muted w-9 text-right">${r.progressPercent}%</span>
                            </div>
                          </td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              `;
              tableHost.replaceChildren(wrap);
            };

            const rangeSel = renderSelect({
              value: daysWindow,
              options: [
                { value: '14', label: 'Last 14 days' },
                { value: '30', label: 'Last 30 days' },
                { value: '60', label: 'Last 60 days' },
                { value: '90', label: 'Last 90 days' }
              ],
              onChange: (val) => {
                daysWindow = val;
                loadDaily();
              }
            });
            rangeSel.classList.add('w-auto');
            header.appendChild(rangeSel);

            box.append(header, tableHost);
            loadDaily();
            return box;
          }
        },
        {
          id: 'deposits',
          label: 'Deposits & variances',
          content: () => createDataTable({
            pageSize: 12,
            searchable: false,
            filters: [
              {
                key: 'status',
                label: 'Status',
                options: [
                  { value: 'matched', label: 'Matched' },
                  { value: 'shortfall', label: 'Shortfall' },
                  { value: 'excess', label: 'Excess' },
                  { value: 'pending', label: 'Pending' }
                ]
              }
            ],
            columns: [
              { key: 'date', label: 'Date', type: 'date', sortable: true },
              { key: 'expectedTotal', label: 'Expected', type: 'money', sortable: true },
              { key: 'depositedAmount', label: 'Deposited', type: 'money', sortable: true },
              { key: 'variance', label: 'Variance', type: 'money', sortable: true },
              { key: 'status', label: 'Status', sortable: true },
              { key: 'resolutionNote', label: 'Note' }
            ],
            exportFilename: `agent-${agent.id}-reconciliations.csv`,
            emptyMessage: 'No deposit reconciliations recorded yet.',
            fetchData: (q) => reconciliationService.listReconciliations({
              ...q,
              filters: { ...(q.filters || {}), agentId: agent.id }
            })
          }).element
        },
        {
          id: 'earnings',
          label: 'Earnings',
          content: () => {
            const box = document.createElement('div');
            box.className = 'card p-5 space-y-4';

            const header = document.createElement('div');
            header.className = 'flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border';
            header.innerHTML = '<div><h2 class="section-title">Commission calculation</h2><p class="text-[12px] text-text-muted">Calculated dynamically from Commission Settings and agent overrides</p></div>';

            const host = document.createElement('div');
            host.className = 'space-y-4';
            let period = 'month';

            const loadEarnings = async () => {
              const today = dayjs();
              let fromDate = '';
              const toDate = today.format('YYYY-MM-DD');
              if (period === 'month') fromDate = today.startOf('month').format('YYYY-MM-DD');
              else if (period === '30d') fromDate = today.subtract(29, 'day').format('YYYY-MM-DD');

              const res = await agentsService.getEarnings(agent.id, { fromDate, toDate });

              const strip = document.createElement('div');
              strip.className = 'grid grid-cols-1 sm:grid-cols-3 gap-3';
              strip.innerHTML = `
                <div class="p-3.5 rounded-[var(--radius)] border border-border bg-surface-muted/40">
                  <div class="text-[11.5px] text-text-muted">Calculated commission</div>
                  <div class="text-[17px] font-semibold tabular-nums text-text mt-0.5">${escapeHtml(formatMoney(res.commissionAmount))}</div>
                </div>
                <div class="p-3.5 rounded-[var(--radius)] border border-border bg-surface-muted/40">
                  <div class="text-[11.5px] text-text-muted">Gross collections</div>
                  <div class="text-[17px] font-semibold tabular-nums text-text mt-0.5">${escapeHtml(formatMoney(res.grossCollections))}</div>
                </div>
                <div class="p-3.5 rounded-[var(--radius)] border border-border bg-surface-muted/40">
                  <div class="text-[11.5px] text-text-muted">Active days / onboarded</div>
                  <div class="text-[17px] font-semibold tabular-nums text-text mt-0.5">${res.activeDays} days · ${res.newCustomersCount} savers</div>
                </div>
              `;

              const kv = renderKvList({
                items: [
                  { label: 'Rule source', value: res.isOverride ? 'Per-agent commission override' : 'Global commission setting' },
                  { label: 'Commission model', value: res.model },
                  { label: 'Formula', value: res.breakdown }
                ]
              });

              host.replaceChildren(strip, kv);
            };

            const periodSelect = renderSelect({
              value: period,
              options: [
                { value: 'month', label: 'Current month' },
                { value: '30d', label: 'Last 30 days' },
                { value: 'all', label: 'All seeded history' }
              ],
              onChange: (val) => {
                period = val;
                loadEarnings();
              }
            });
            periodSelect.classList.add('w-auto');
            header.appendChild(periodSelect);

            box.append(header, host);
            loadEarnings();
            return box;
          }
        },
        {
          id: 'activity',
          label: 'Activity',
          content: () => createDataTable({
            pageSize: 10,
            searchable: false,
            exportable: false,
            columns: [
              { key: 'timestamp', label: 'When', render: (v) => formatDateTime(v), sortable: true },
              { key: 'actorName', label: 'Actor' },
              { key: 'action', label: 'Action' },
              { key: 'entity', label: 'Entity' },
              { key: 'entityId', label: 'Record ID' }
            ],
            emptyMessage: 'No audit activity recorded for this agent yet.',
            fetchData: (q) => auditService.listByAgent(agent.id, q)
          }).element
        }
      ]
    });

    shell.contentEl.replaceChildren(heroCard, tabs);
    shell.refreshPermissions();
  }

  renderView();
}

export const initPage = initAgentDetail;
if (!window.__MW_ADMIN_ROUTER__) initAgentDetail();
