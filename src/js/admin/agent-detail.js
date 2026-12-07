import dayjs from 'dayjs';
import { initAdminShell } from './shell.js';
import {
  confirmDialog,
  createDataTable,
  renderButton,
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

async function initAgentDetail() {
  const params = new URLSearchParams(window.location.search);
  const agentId = params.get('id');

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
      onRetry: () => { window.location.href = '/admin/agents/index.html'; }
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
    const titleEl = document.querySelector('h1.page-title');
    if (titleEl) titleEl.textContent = agent.name;

    const actionsRow = document.createElement('div');
    actionsRow.className = 'flex flex-wrap items-center gap-2';

    actionsRow.appendChild(renderButton({
      label: 'Edit',
      variant: 'primary',
      size: 'sm',
      attrs: { 'data-can': 'agents.edit' },
      onClick: () => openAgentFormModal({ agent, onSaved: renderView })
    }));

    actionsRow.appendChild(renderButton({
      label: 'Set target',
      variant: 'secondary',
      size: 'sm',
      attrs: { 'data-can': 'agents.edit' },
      onClick: () => openSetTargetModal({ agent, onSaved: renderView })
    }));

    actionsRow.appendChild(renderButton({
      label: 'Reset PIN',
      variant: 'secondary',
      size: 'sm',
      attrs: { 'data-can': 'agents.pin.reset' },
      onClick: async () => {
        const ok = await confirmDialog({
          title: 'Reset agent PIN',
          message: `Reset PIN for ${agent.name} to 1234?`,
          confirmLabel: 'Reset PIN'
        });
        if (!ok) return;
        await agentsService.resetPin(agent.id, '1234');
        toast('Agent PIN reset to 1234');
      }
    }));

    actionsRow.appendChild(renderButton({
      label: 'Bulk reassign customers',
      variant: 'secondary',
      size: 'sm',
      attrs: { 'data-can': 'customers.reassign' },
      onClick: () => openBulkReassignFromAgentModal({ agent, agents: allAgents, onSaved: renderView })
    }));

    actionsRow.appendChild(renderButton({
      label: agent.status === 'active' ? 'Deactivate' : 'Reactivate',
      variant: agent.status === 'active' ? 'danger' : 'secondary',
      size: 'sm',
      attrs: { 'data-can': 'agents.edit' },
      onClick: async () => {
        const nextStatus = agent.status === 'active' ? 'inactive' : 'active';
        const ok = await confirmDialog({
          title: nextStatus === 'inactive' ? 'Deactivate agent' : 'Reactivate agent',
          message: `${nextStatus === 'inactive' ? 'Deactivate' : 'Reactivate'} ${agent.name}?`,
          confirmLabel: nextStatus === 'inactive' ? 'Deactivate' : 'Reactivate',
          danger: nextStatus === 'inactive'
        });
        if (!ok) return;
        await agentsService.update(agent.id, { status: nextStatus });
        toast(nextStatus === 'inactive' ? 'Agent deactivated' : 'Agent reactivated');
        renderView();
      }
    }));

    shell.setPrimaryAction(actionsRow);

    const todayPct = agent.dailyTarget > 0 ? Math.round((agent.todayCollected / agent.dailyTarget) * 100) : 0;

    const tabs = renderTabs({
      can: (perm) => can(perm, shell.session),
      items: [
        {
          id: 'overview',
          label: 'Overview',
          content: () => {
            const wrap = document.createElement('div');
            wrap.className = 'space-y-4';

            const stats = document.createElement('div');
            stats.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4';
            stats.append(
              renderStatCard({
                label: `Today's ${collectionLabel.toLowerCase()}`,
                value: formatMoney(agent.todayCollected),
                subtext: `${todayPct}% of ${formatMoney(agent.dailyTarget)} target`,
                progress: todayPct
              }),
              renderStatCard({
                label: 'Month total',
                value: formatMoney(monthSummary.totalCollected),
                subtext: `${monthSummary.visits} visits across ${monthSummary.activeDays} days`
              }),
              renderStatCard({
                label: '7-day average',
                value: formatMoney(agent.sevenDayAvg),
                subtext: 'Average per working day'
              }),
              renderStatCard({
                label: `Unused ${bookletLabel.toLowerCase()} stock`,
                value: String(agent.bookletStock),
                subtext: `${agent.customerCount} assigned customers`
              })
            );

            const profileCard = document.createElement('section');
            profileCard.className = 'card space-y-3';
            profileCard.innerHTML = '<h2 class="section-title">Agent profile</h2>';
            profileCard.appendChild(renderKvList({
              items: [
                { label: 'Agent ID', value: agent.id },
                { label: 'Phone', value: formatPhone(agent.phone) },
                { label: 'Zone', value: agent.zone || '—' },
                { label: 'Region', value: agent.region || '—' },
                { label: 'Daily target', value: formatMoney(agent.dailyTarget), numeric: true },
                { label: 'Commission configuration', value: agent.commissionOverride ? `Override (${agent.commissionOverride.model})` : 'Global settings' },
                { label: 'Device policy', value: agent.devicePolicy || '—' },
                { label: 'Status', value: agent.status === 'active' ? 'Active' : 'Inactive' }
              ]
            }));

            wrap.append(stats, profileCard);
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
              { key: 'name', label: 'Customer', sortable: true },
              { key: 'phone', label: 'Phone', render: (v) => formatPhone(v) },
              { key: 'bookletCount', label: `${bookletLabel}s`, type: 'number', sortable: true },
              { key: 'totalBalance', label: 'Balance', type: 'money', sortable: true },
              { key: 'status', label: 'Status', render: (v) => (v === 'active' ? 'Active' : 'Inactive') }
            ],
            onRowClick: (row) => { window.location.href = `/admin/customers/detail.html?id=${encodeURIComponent(row.id)}`; },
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
            box.className = 'card space-y-4';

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
                    ${rows.map((r) => `
                      <tr>
                        <td>${escapeHtml(formatDate(r.date))}</td>
                        <td class="num">${r.visits}</td>
                        <td class="num font-medium">${escapeHtml(formatMoney(r.totalAmount))}</td>
                        <td class="num">${escapeHtml(formatMoney(r.dailyTarget))}</td>
                        <td class="tabular-nums">${r.progressPercent}%</td>
                      </tr>
                    `).join('')}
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
            box.className = 'card space-y-4';

            const header = document.createElement('div');
            header.className = 'flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border';
            header.innerHTML = '<div><h2 class="section-title">Commission calculation</h2><p class="text-[12px] text-text-muted">Calculated dynamically from Commission Settings and agent overrides</p></div>';

            const host = document.createElement('div');
            let period = 'month';

            const loadEarnings = async () => {
              const today = dayjs();
              let fromDate = '';
              const toDate = today.format('YYYY-MM-DD');
              if (period === 'month') fromDate = today.startOf('month').format('YYYY-MM-DD');
              else if (period === '30d') fromDate = today.subtract(29, 'day').format('YYYY-MM-DD');

              const res = await agentsService.getEarnings(agent.id, { fromDate, toDate });
              host.replaceChildren(renderKvList({
                items: [
                  { label: 'Rule source', value: res.isOverride ? 'Per-agent commission override' : 'Global commission setting' },
                  { label: 'Commission model', value: res.model },
                  { label: 'Formula', value: res.breakdown },
                  { label: 'Gross collections', value: formatMoney(res.grossCollections), numeric: true },
                  { label: 'Active working days', value: String(res.activeDays), numeric: true },
                  { label: 'Customers onboarded', value: String(res.newCustomersCount), numeric: true },
                  { label: 'Calculated commission', value: formatMoney(res.commissionAmount), numeric: true }
                ]
              }));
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

    shell.contentEl.replaceChildren(tabs);
    shell.refreshPermissions();
  }

  renderView();
}

export const initPage = initAgentDetail;
if (!window.__MW_ADMIN_ROUTER__) initAgentDetail();
