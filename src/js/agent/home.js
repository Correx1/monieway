import dayjs from 'dayjs';
import { initAgentShell, navigateAgent } from './shell.js';
import { getPendingSyncCount, isOfflineMode, syncAgentQueue } from './offline.js';
import { renderButton, renderErrorState, renderSkeleton, renderStatCard } from '../components/index.js';
import { t } from '../core/config.js';
import { escapeHtml, formatDate, formatMoney } from '../core/format.js';
import { can } from '../core/rbac.js';
import { on } from '../core/store.js';
import { toast } from '../core/ui.js';
import { agentsService } from '../services/index.js';

const DEPOSIT_STATUS_LABELS = {
  matched: 'Matched',
  shortfall: 'Shortfall',
  excess: 'Excess',
  pending: 'Pending deposit'
};

async function initAgentHome() {
  const shell = await initAgentShell({
    pageId: 'home',
    title: 'Dashboard',
    subtitle: 'Daily collection progress, target attainment and field shortcuts',
    permission: 'agent_app.access'
  });
  if (!shell) return;

  const { session, contentEl } = shell;
  const today = dayjs().startOf('day');
  const todayStr = today.format('YYYY-MM-DD');
  const monthStart = today.startOf('month').format('YYYY-MM-DD');

  const syncCardHost = document.createElement('div');
  const dashboardHost = document.createElement('div');
  dashboardHost.className = 'space-y-6';
  contentEl.append(syncCardHost, dashboardHost);

  async function renderSyncCard() {
    const offline = isOfflineMode();
    const pendingCount = await getPendingSyncCount(session.userId);
    if (!offline && pendingCount === 0) {
      syncCardHost.innerHTML = '';
      return;
    }

    const card = document.createElement('section');
    card.className = `card p-4 space-y-3 ${offline ? 'border-danger' : ''}`;
    card.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <span class="text-[14px] font-semibold text-text">${offline ? 'Offline mode enabled' : 'Queued collections ready'}</span>
        <span class="text-[13px] font-medium tabular-nums text-text">${pendingCount} pending</span>
      </div>
      <p class="text-[13px] text-text-muted">${
        offline
          ? 'New collections are queued locally until you switch back online.'
          : 'Switch completed. Tap below to sync pending collections to the ledger.'
      }</p>
    `;

    if (pendingCount > 0) {
      const btn = renderButton({
        label: `Sync ${pendingCount} pending ${pendingCount === 1 ? 'entry' : 'entries'}`,
        variant: 'primary',
        icon: 'refresh-cw',
        className: 'w-full min-h-[44px]',
        disabled: offline,
        onClick: async () => {
          btn.disabled = true;
          try {
            const res = await syncAgentQueue(session.userId);
            toast.success(`Synced ${res.syncedCount} ${res.syncedCount === 1 ? 'entry' : 'entries'}`);
            await Promise.all([renderSyncCard(), loadHomeData()]);
          } catch (err) {
            toast.error(err?.message || 'Unable to sync queue.');
            btn.disabled = false;
          }
        }
      });
      card.appendChild(btn);
    }

    syncCardHost.replaceChildren(card);
  }

  async function loadHomeData() {
    dashboardHost.replaceChildren(renderSkeleton({ variant: 'card', rows: 4 }));
    try {
      const showEarnings = can('agent_app.earnings.view', session);
      const [agent, perf, pendingCount, earnings] = await Promise.all([
        agentsService.getById(session.userId),
        agentsService.getPerformance(session.userId, todayStr),
        getPendingSyncCount(session.userId),
        showEarnings
          ? agentsService.getEarnings(session.userId, { fromDate: monthStart, toDate: todayStr })
          : Promise.resolve(null)
      ]);

      const collected = Number(perf.totalCollected || 0);
      const target = Number(perf.dailyTarget || agent.dailyTarget || 0);
      const pct = target > 0 ? Math.round((collected / target) * 100) : 0;
      const clampedPct = Math.max(0, Math.min(100, pct));

      dashboardHost.innerHTML = '';

      // 1. 4-Column KPI Stat Strip matching Admin Dashboard
      const kpiGrid = document.createElement('div');
      kpiGrid.className = 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4';
      kpiGrid.append(
        renderStatCard({
          label: 'Collected today',
          value: formatMoney(collected),
          subtext: `${pct}% of ${formatMoney(target)} target`,
          progress: clampedPct,
          icon: 'wallet'
        }),
        renderStatCard({
          label: 'Customer visits',
          value: perf.visits || 0,
          subtext: `Recorded on ${formatDate(todayStr, 'DD MMM YYYY')}`,
          icon: 'users'
        }),
        renderStatCard({
          label: 'Deposit status',
          value: DEPOSIT_STATUS_LABELS[agent.todayDepositStatus || 'pending'] || 'Pending',
          subtext: 'Daily bank reconciliation',
          icon: 'check-circle-2'
        }),
        showEarnings && earnings
          ? renderStatCard({
              label: 'Estimated earnings',
              value: formatMoney(earnings.commissionAmount),
              subtext: `This month · ${earnings.model.replace(/_/g, ' ')}`,
              icon: 'award'
            })
          : renderStatCard({
              label: 'Pending sync',
              value: pendingCount,
              subtext: pendingCount > 0 ? 'Waiting in offline queue' : 'All entries synced',
              icon: 'refresh-cw'
            })
      );
      dashboardHost.appendChild(kpiGrid);

      // 2. Two-column responsive dashboard workspace
      const mainGrid = document.createElement('div');
      mainGrid.className = 'grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-6 items-start';

      const leftCol = document.createElement('div');
      leftCol.className = 'space-y-6';

      // Progress & Greeting Card
      const progressCard = document.createElement('section');
      progressCard.className = 'card p-5 space-y-4';
      progressCard.innerHTML = `
        <div class="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-border">
          <div>
            <div class="text-[12px] text-text-muted">${escapeHtml(formatDate(todayStr, 'dddd, DD MMM YYYY'))} · ${escapeHtml(agent.zone || 'Field zone')}</div>
            <h2 class="section-title mt-0.5">Hello, ${escapeHtml(agent.name)}</h2>
          </div>
          <span class="mw-badge ${collected >= target ? 'mw-badge-success' : 'mw-badge-info'}">
            ${collected >= target ? 'Target met' : `${pct}% complete`}
          </span>
        </div>
        <div class="flex items-baseline justify-between gap-2">
          <div>
            <div class="text-[12px] text-text-muted">Collected today</div>
            <div class="text-[24px] font-semibold text-text tabular-nums">${escapeHtml(formatMoney(collected))}</div>
          </div>
          <div class="text-right">
            <div class="text-[12px] text-text-muted">Daily target</div>
            <div class="text-[14px] font-medium text-text tabular-nums">${escapeHtml(formatMoney(target))}</div>
          </div>
        </div>
        <div class="space-y-1.5">
          <div class="progress-track"><div class="progress-fill" style="width:${clampedPct}%"></div></div>
          <div class="flex justify-between text-[12px] text-text-muted tabular-nums">
            <span>${pct}% of daily target</span>
            <span>${collected >= target ? 'Target achieved' : `${formatMoney(target - collected)} remaining`}</span>
          </div>
        </div>
        <div class="grid grid-cols-3 gap-3 pt-3 border-t border-border text-center">
          <div class="p-2.5 border border-border rounded-[var(--radius)]">
            <div class="text-[11px] text-text-muted">Visits</div>
            <div class="text-[16px] font-semibold text-text tabular-nums">${perf.visits || 0}</div>
          </div>
          <div class="p-2.5 border border-border rounded-[var(--radius)]">
            <div class="text-[11px] text-text-muted">Deposit today</div>
            <div class="text-[13px] font-medium text-text mt-0.5">${escapeHtml(DEPOSIT_STATUS_LABELS[agent.todayDepositStatus || 'pending'] || 'Pending')}</div>
          </div>
          <div class="p-2.5 border border-border rounded-[var(--radius)]">
            <div class="text-[11px] text-text-muted">Pending sync</div>
            <div class="text-[16px] font-semibold text-text tabular-nums">${pendingCount}</div>
          </div>
        </div>
      `;
      leftCol.appendChild(progressCard);

      // Earnings card (permission-gated by agent_app.earnings.view)
      if (showEarnings && earnings) {
        const earnCard = document.createElement('section');
        earnCard.className = 'card p-5 space-y-3';
        earnCard.innerHTML = `
          <div class="flex items-baseline justify-between gap-2">
            <div class="section-title">Monthly commission summary</div>
            <span class="text-[12px] text-text-muted capitalize">${escapeHtml(earnings.model.replace(/_/g, ' '))}</span>
          </div>
          <div class="flex flex-wrap items-baseline justify-between gap-3">
            <div class="text-[22px] font-semibold text-text tabular-nums">${escapeHtml(formatMoney(earnings.commissionAmount))}</div>
            <a href="/agent/profile.html" class="text-[13px] font-medium text-accent hover:underline">View profile &amp; statement</a>
          </div>
          <div class="text-[12px] text-text-muted">${escapeHtml(earnings.breakdown || '')} · Gross ${escapeHtml(formatMoney(earnings.grossCollections))}</div>
        `;
        leftCol.appendChild(earnCard);
      }

      // Right Column: Quick actions
      const rightCol = document.createElement('div');
      rightCol.className = 'space-y-6';

      const actionsCard = document.createElement('section');
      actionsCard.className = 'card p-5 space-y-3';
      actionsCard.innerHTML = `<div class="section-title">Quick actions</div>`;

      const actionsGrid = document.createElement('div');
      actionsGrid.className = 'grid grid-cols-1 gap-2.5';

      if (can('collections.create', session)) {
        actionsGrid.appendChild(renderButton({
          label: `Scan QR ${t('booklet', { lower: true }) || 'booklet'}`,
          variant: 'primary',
          icon: 'qr-code',
          className: 'w-full min-h-[44px] text-[14px]',
          onClick: () => { navigateAgent('/agent/scan.html'); }
        }));
      }

      const row2 = document.createElement('div');
      row2.className = 'grid grid-cols-1 sm:grid-cols-2 gap-2.5';
      if (can('agent_app.onboard', session)) {
        row2.appendChild(renderButton({
          label: 'New customer',
          variant: 'secondary',
          icon: 'plus',
          className: 'w-full min-h-[42px]',
          onClick: () => { navigateAgent('/agent/onboard.html'); }
        }));
      }
      if (can('customers.view', session)) {
        row2.appendChild(renderButton({
          label: 'My customers',
          variant: 'secondary',
          icon: 'users',
          className: 'w-full min-h-[42px]',
          onClick: () => { navigateAgent('/agent/customers.html'); }
        }));
      }
      if (can('collections.view', session)) {
        row2.appendChild(renderButton({
          label: "Today's summary",
          variant: 'secondary',
          icon: 'calendar',
          className: 'w-full min-h-[42px]',
          onClick: () => { navigateAgent('/agent/today.html'); }
        }));
      }
      row2.appendChild(renderButton({
        label: 'Profile & earnings',
        variant: 'secondary',
        icon: 'user',
        className: 'w-full min-h-[42px]',
        onClick: () => { navigateAgent('/agent/profile.html'); }
      }));

      if (row2.children.length > 0) actionsGrid.appendChild(row2);
      actionsCard.appendChild(actionsGrid);
      rightCol.appendChild(actionsCard);

      mainGrid.append(leftCol, rightCol);
      dashboardHost.appendChild(mainGrid);
    } catch (err) {
      dashboardHost.replaceChildren(renderErrorState({
        title: 'Unable to load agent dashboard',
        message: err?.message || 'An unexpected error occurred.',
        onRetry: loadHomeData
      }));
    }
  }

  on('agent:offline_changed', renderSyncCard);
  on('agent:queue_synced', () => { renderSyncCard(); loadHomeData(); });
  on('collections:synced', () => { renderSyncCard(); loadHomeData(); });

  await Promise.all([renderSyncCard(), loadHomeData()]);
}

export const initPage = initAgentHome;
if (!window.__MW_AGENT_ROUTER__) initAgentHome();
