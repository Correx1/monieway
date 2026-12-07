import { initAdminShell } from './shell.js';
import {
  renderButton,
  renderDateInput,
  renderEmptyState,
  renderErrorState,
  renderIcon,
  renderSelect,
  renderSkeleton,
  renderStatCard
} from '../components/index.js';
import { t } from '../core/config.js';
import { escapeHtml, formatDateTime, formatRelativeTime } from '../core/format.js';
import { on } from '../core/store.js';
import { toast } from '../core/ui.js';
import { notificationsService } from '../services/index.js';

const CATEGORY_LABELS = {
  shortfall: 'Shortfall',
  adjustment: 'Adjustment request',
  withdrawal: 'Withdrawal request',
  grant: 'Grant application',
  low_stock: 'Low booklet stock',
  matured: 'Matured booklets'
};

function getCategoryVisual(category = '') {
  const key = String(category || '').toLowerCase();
  if (key === 'shortfall' || key === 'error' || key === 'issue') {
    return { icon: 'x-circle', color: 'text-[#EF4444]', badge: 'mw-badge-danger' };
  }
  if (key === 'matured' || key === 'approved' || key === 'success') {
    return { icon: 'check-circle-2', color: 'text-[#22C55E]', badge: 'mw-badge-success' };
  }
  if (key === 'withdrawal' || key === 'adjustment' || key === 'low_stock' || key === 'warning') {
    return { icon: 'alert-triangle', color: 'text-[#F59E0B]', badge: 'mw-badge-warning' };
  }
  return { icon: 'info', color: 'text-[#3B82F6]', badge: 'mw-badge-info' };
}

function navigateToLink(link) {
  if (!link) return;
  if (
    typeof window.__MW_NAVIGATE__ === 'function' &&
    link.startsWith('/admin/') &&
    !link.startsWith('/admin/booklets/print.html')
  ) {
    window.__MW_NAVIGATE__(link);
  } else {
    window.location.href = link;
  }
}

async function initNotificationsPage() {
  const markAllBtn = renderButton({
    label: 'Mark all read',
    variant: 'secondary',
    size: 'sm',
    icon: 'check',
    onClick: async () => {
      try {
        await notificationsService.markAllRead();
        toast.success('All notifications marked as read');
        loadFeed();
      } catch (err) {
        toast.error(err?.message || 'Unable to update notifications.');
      }
    }
  });

  const shell = await initAdminShell({
    pageId: 'notifications',
    title: 'Notifications',
    subtitle: 'Operational alerts across reconciliation, collections, withdrawals, grants and booklets',
    breadcrumb: [{ label: 'Admin', href: '/admin/dashboard.html' }, { label: 'Notifications' }],
    permission: 'notifications.view',
    primaryAction: markAllBtn
  });

  if (!shell) return;

  const grantLabel = t('grant') || 'Grant';
  const bookletLabel = t('booklet') || 'Booklet';

  const summaryHost = document.createElement('div');
  const filterHost = document.createElement('div');
  const feedHost = document.createElement('div');
  shell.contentEl.append(summaryHost, filterHost, feedHost);

  const state = {
    read: '',
    category: '',
    search: '',
    fromDate: '',
    toDate: ''
  };

  async function loadSummary() {
    try {
      const s = await notificationsService.getOperationalSummary();
      const items = [
        { label: 'Shortfalls', value: String(s.shortfalls), subtext: 'Review reconciliation', icon: 'alert-triangle', href: '/admin/reconciliation.html' },
        { label: 'Adjustment requests', value: String(s.pendingAdjustments), subtext: 'Pending approval', icon: 'sliders-horizontal', href: '/admin/collections.html?tab=adjustments' },
        { label: 'Pending withdrawals', value: String(s.pendingWithdrawals), subtext: 'Awaiting decision', icon: 'wallet', href: '/admin/withdrawals.html' },
        { label: `${grantLabel} applications`, value: String(s.pendingGrants), subtext: 'Pending review', icon: 'award', href: '/admin/grants.html' },
        { label: `Low ${bookletLabel.toLowerCase()} stock`, value: String(s.lowStockAgents), subtext: 'Agents <= 10 unused', icon: 'book-open', href: '/admin/booklets/batches.html' },
        { label: `Matured ${bookletLabel.toLowerCase()}s`, value: String(s.maturedBooklets), subtext: 'Ready for payout', icon: 'calendar', href: '/admin/booklets/index.html?status=matured' }
      ];

      const grid = document.createElement('div');
      grid.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4';
      for (const item of items) {
        const a = document.createElement('a');
        a.href = item.href;
        a.className = 'block group h-full';
        const card = renderStatCard({
          label: item.label,
          value: item.value,
          subtext: item.subtext,
          icon: item.icon
        });
        card.className = 'card h-full flex flex-col justify-between gap-2 transition-colors group-hover:border-border-strong';
        a.appendChild(card);
        grid.appendChild(a);
      }
      summaryHost.replaceChildren(grid);
    } catch {
      summaryHost.innerHTML = '';
    }
  }

  function renderFilterBar() {
    const bar = document.createElement('div');
    bar.className = 'flex flex-wrap items-center justify-between gap-3';

    // Segmented status tabs (All | Unread | Read)
    const segGroup = document.createElement('div');
    segGroup.className = 'bg-surface-muted p-1 rounded-lg border border-border inline-flex items-center gap-1';
    segGroup.setAttribute('role', 'tablist');
    segGroup.setAttribute('aria-label', 'Filter by read status');

    const statusOptions = [
      { value: '', label: 'All' },
      { value: 'unread', label: 'Unread' },
      { value: 'read', label: 'Read' }
    ];

    const segButtons = [];
    const syncSegmentStyles = () => {
      for (const btn of segButtons) {
        const active = btn.dataset.value === state.read;
        btn.setAttribute('aria-selected', String(active));
        btn.className = [
          'px-3 h-7 rounded-md text-[13px] transition-colors cursor-pointer',
          active
            ? 'bg-surface text-text font-medium border border-border'
            : 'text-text-muted hover:text-text border border-transparent'
        ].join(' ');
      }
    };

    for (const opt of statusOptions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'tab';
      btn.dataset.value = opt.value;
      btn.textContent = opt.label;
      btn.addEventListener('click', () => {
        if (state.read === opt.value) return;
        state.read = opt.value;
        syncSegmentStyles();
        loadFeed();
      });
      segButtons.push(btn);
      segGroup.appendChild(btn);
    }
    syncSegmentStyles();

    // Search + Category + Date filters
    const rightControls = document.createElement('div');
    rightControls.className = 'flex flex-wrap items-center gap-2 flex-1 justify-end';

    let timer = null;
    const searchWrap = document.createElement('div');
    searchWrap.className = 'relative flex-1 min-w-[180px] sm:max-w-[220px]';
    const searchIcon = renderIcon('search', {
      size: 15,
      className: 'text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none'
    });
    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.value = state.search;
    searchInput.className = 'input pl-8';
    searchInput.placeholder = 'Search alerts...';
    searchInput.setAttribute('aria-label', 'Search alerts');
    searchInput.addEventListener('input', () => {
      state.search = searchInput.value;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => loadFeed(), 200);
    });
    searchWrap.append(searchIcon, searchInput);

    const catSelect = renderSelect({
      value: state.category,
      placeholder: 'All categories',
      options: Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ value, label })),
      onChange: (val) => {
        state.category = val;
        loadFeed();
      }
    });
    catSelect.classList.add('w-auto', 'min-w-[155px]');
    catSelect.setAttribute('aria-label', 'Filter by category');

    const dateWrap = document.createElement('div');
    dateWrap.className = 'flex items-center gap-1.5';

    const fromInput = renderDateInput({
      value: state.fromDate,
      onChange: (val) => {
        state.fromDate = val;
        syncClearBtn();
        loadFeed();
      }
    });
    fromInput.classList.add('w-[136px]');
    fromInput.setAttribute('aria-label', 'From date');
    fromInput.title = 'From date';

    const sep = document.createElement('span');
    sep.className = 'text-[12px] text-text-muted';
    sep.textContent = 'to';

    const toInput = renderDateInput({
      value: state.toDate,
      onChange: (val) => {
        state.toDate = val;
        syncClearBtn();
        loadFeed();
      }
    });
    toInput.classList.add('w-[136px]');
    toInput.setAttribute('aria-label', 'To date');
    toInput.title = 'To date';

    const clearDatesBtn = renderButton({
      label: 'Clear',
      variant: 'ghost',
      size: 'sm',
      icon: 'x',
      onClick: () => {
        state.fromDate = '';
        state.toDate = '';
        fromInput.value = '';
        toInput.value = '';
        syncClearBtn();
        loadFeed();
      }
    });

    const syncClearBtn = () => {
      if (state.fromDate || state.toDate) {
        clearDatesBtn.classList.remove('hidden');
      } else {
        clearDatesBtn.classList.add('hidden');
      }
    };
    syncClearBtn();

    dateWrap.append(fromInput, sep, toInput, clearDatesBtn);
    rightControls.append(searchWrap, catSelect, dateWrap);
    bar.append(segGroup, rightControls);
    filterHost.replaceChildren(bar);
  }

  async function loadFeed() {
    feedHost.replaceChildren(renderSkeleton({ variant: 'lines', rows: 5 }));
    try {
      const res = await notificationsService.list({
        search: state.search,
        filters: {
          kind: 'notification',
          ...(state.category ? { category: state.category } : {}),
          ...(state.read ? { read: state.read } : {}),
          ...(state.fromDate ? { fromDate: state.fromDate } : {}),
          ...(state.toDate ? { toDate: state.toDate } : {})
        },
        pageSize: 50
      });
      const items = res.items || [];

      if (items.length === 0) {
        feedHost.replaceChildren(renderEmptyState({
          title: 'No notifications',
          message: 'No alerts match the selected filters.'
        }));
        return;
      }

      const listCard = document.createElement('div');
      listCard.className = 'border border-border rounded-xl bg-surface divide-y divide-border overflow-hidden';

      for (const n of items) {
        const visual = getCategoryVisual(n.category);

        const row = document.createElement('div');
        row.className = `px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
          n.link ? 'cursor-pointer' : ''
        } ${
          n.read ? 'bg-surface hover:bg-surface-muted/50' : 'bg-surface-muted/45 hover:bg-surface-muted/70'
        }`.trim();

        if (n.link) {
          row.setAttribute('role', 'link');
          row.setAttribute('tabindex', '0');
          const openRow = async () => {
            if (!n.read) {
              await notificationsService.markRead(n.id);
            }
            navigateToLink(n.link);
          };
          row.addEventListener('click', openRow);
          row.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openRow();
            }
          });
        }

        const leftWrap = document.createElement('div');
        leftWrap.className = 'flex items-start gap-3.5 min-w-0 flex-1';

        const iconWrap = document.createElement('span');
        iconWrap.className = 'mt-0.5 shrink-0';
        iconWrap.appendChild(renderIcon(visual.icon, { size: 18, className: visual.color }));

        const info = document.createElement('div');
        info.className = 'space-y-1 min-w-0 flex-1';
        const catText = CATEGORY_LABELS[n.category] || n.category || 'Alert';
        info.innerHTML = `
          <div class="flex flex-wrap items-center gap-2 text-[12px]">
            <span class="mw-badge ${visual.badge}">${escapeHtml(catText)}</span>
            <span class="text-text-muted" title="${escapeHtml(formatDateTime(n.createdAt))}">${escapeHtml(formatRelativeTime(n.createdAt))}</span>
          </div>
          <div class="text-[14px] ${n.read ? 'font-medium' : 'font-semibold'} text-text">${escapeHtml(n.title)}</div>
          <p class="text-[13px] text-text-muted leading-relaxed">${escapeHtml(n.message)}</p>
        `;

        leftWrap.append(iconWrap, info);

        const actions = document.createElement('div');
        actions.className = 'flex items-center gap-2 shrink-0 sm:pl-4';
        actions.addEventListener('click', (e) => e.stopPropagation());
        actions.addEventListener('keydown', (e) => e.stopPropagation());

        actions.appendChild(renderButton({
          label: n.read ? 'Mark unread' : 'Mark read',
          icon: n.read ? 'bell' : 'check',
          variant: 'ghost',
          size: 'sm',
          onClick: async (e) => {
            e.stopPropagation();
            if (n.read) {
              await notificationsService.markUnread(n.id);
              toast.info('Marked as unread');
            } else {
              await notificationsService.markRead(n.id);
              toast.success('Marked as read');
            }
            loadFeed();
          }
        }));

        row.append(leftWrap, actions);
        listCard.appendChild(row);
      }

      feedHost.replaceChildren(listCard);
    } catch (err) {
      feedHost.replaceChildren(renderErrorState({
        title: 'Unable to load notifications',
        message: err?.message || 'An unexpected error occurred.',
        onRetry: loadFeed
      }));
    }
  }

  on('notifications:updated', () => {
    loadSummary();
  });

  renderFilterBar();
  await Promise.all([loadSummary(), loadFeed()]);
}

export const initPage = initNotificationsPage;
if (!window.__MW_ADMIN_ROUTER__) initNotificationsPage();
