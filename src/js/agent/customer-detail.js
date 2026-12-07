import dayjs from 'dayjs';
import { initAgentShell, navigateAgent } from './shell.js';
import {
  renderButton,
  renderEmptyState,
  renderErrorState,
  renderKvList,
  renderSkeleton,
  renderStatCard
} from '../components/index.js';
import { t } from '../core/config.js';
import { escapeHtml, formatBookletId, formatDate, formatMoney, formatPhone } from '../core/format.js';
import { can } from '../core/rbac.js';
import { bookletsService, customersService } from '../services/index.js';

const BOOKLET_STATUS_LABELS = {
  active: 'Active',
  matured: 'Matured',
  withdrawn: 'Withdrawn',
  closed: 'Closed',
  unused: 'Unused'
};

const BOOKLET_STATUS_BADGES = {
  active: 'mw-badge-success',
  matured: 'mw-badge-info',
  withdrawn: 'mw-badge-neutral',
  closed: 'mw-badge-neutral',
  unused: 'mw-badge-warning'
};

function getInitials(name = '') {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CU';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function makeStatusBadge(label, toneClass = 'mw-badge-neutral') {
  const span = document.createElement('span');
  span.className = `mw-badge ${toneClass}`;
  const dot = document.createElement('span');
  dot.className = 'mw-badge-dot';
  span.append(dot, document.createTextNode(label));
  return span;
}

function computeMaturityProgress(booklet) {
  if (!booklet.startDate || !booklet.maturityDate) return 0;
  if (booklet.status === 'matured' || booklet.status === 'withdrawn') return 100;
  const start = dayjs(booklet.startDate).startOf('day');
  const mat = dayjs(booklet.maturityDate).startOf('day');
  const totalDays = Math.max(1, mat.diff(start, 'day'));
  const elapsed = Math.max(0, dayjs().startOf('day').diff(start, 'day'));
  return Math.min(100, Math.round((elapsed / totalDays) * 100));
}

function renderCustomerAvatar(cus) {
  if (cus.passportUrl || cus.avatarUrl) {
    const img = document.createElement('img');
    img.src = cus.passportUrl || cus.avatarUrl;
    img.alt = cus.name || 'Customer';
    img.className = 'w-12 h-12 rounded-full object-cover border border-border bg-surface-muted shrink-0';
    return img;
  }
  const circle = document.createElement('div');
  circle.className = 'w-12 h-12 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700 text-[15px] font-semibold flex items-center justify-center shrink-0 select-none';
  circle.textContent = getInitials(cus.name);
  circle.setAttribute('aria-hidden', 'true');
  return circle;
}

async function initAgentCustomerDetail() {
  const shell = await initAgentShell({
    pageId: 'customers',
    title: 'Customer details',
    breadcrumb: [
      { label: 'Agent', href: '/agent/index.html' },
      { label: 'My Customers', href: '/agent/customers.html' },
      { label: 'Customer details' }
    ],
    permission: 'customers.view'
  });
  if (!shell) return;

  const { contentEl, session } = shell;
  const params = new URLSearchParams(window.location.search);
  const customerId = params.get('id');

  if (!customerId) {
    contentEl.replaceChildren(renderEmptyState({
      title: 'Customer not specified',
      message: 'Choose a customer from your customer list.',
      actionLabel: 'Back to customers',
      onAction: () => { navigateAgent('/agent/customers.html'); }
    }));
    return;
  }

  contentEl.replaceChildren(renderSkeleton({ variant: 'card', rows: 4 }));

  try {
    const cus = await customersService.getById(customerId);
    const enrichedBooklets = await Promise.all(
      (cus.booklets || []).map((b) => bookletsService.getById(b.id))
    );
    const activeBooklets = enrichedBooklets.filter((b) => b.status === 'active' || b.status === 'matured');
    const totalBalance = enrichedBooklets.reduce((s, b) => s + Number(b.balance || 0), 0);
    const totalDailyPlan = activeBooklets.reduce((s, b) => s + Number(b.dailyAmount || 0), 0);
    const bookletLabel = t('booklet') || 'Booklet';
    const savingsLabel = t('savings', { lower: true }) || 'savings';

    // Top back action bar
    const topBar = document.createElement('div');
    topBar.className = 'flex items-center justify-between gap-3';
    topBar.appendChild(renderButton({
      label: 'Back to customers',
      variant: 'secondary',
      size: 'sm',
      icon: 'chevron-left',
      onClick: () => { navigateAgent('/agent/customers.html'); }
    }));

    // 4-Column KPI Stat Strip
    const kpiGrid = document.createElement('div');
    kpiGrid.className = 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4';
    kpiGrid.append(
      renderStatCard({
        label: `Total ${savingsLabel}`,
        value: formatMoney(totalBalance),
        subtext: `Across ${enrichedBooklets.length} ${bookletLabel.toLowerCase()}${enrichedBooklets.length === 1 ? '' : 's'}`,
        icon: 'wallet'
      }),
      renderStatCard({
        label: `Active ${bookletLabel.toLowerCase()}s`,
        value: activeBooklets.length,
        subtext: `${enrichedBooklets.length} total assigned`,
        icon: 'book-open'
      }),
      renderStatCard({
        label: 'Daily plan',
        value: totalDailyPlan > 0 ? formatMoney(totalDailyPlan) : 'Flexible',
        subtext: 'Expected daily collection',
        icon: 'calendar'
      }),
      renderStatCard({
        label: 'Account status',
        value: cus.status === 'active' ? 'Active' : 'Inactive',
        subtext: formatPhone(cus.phone),
        icon: 'check-circle-2'
      })
    );

    // 2-Column Balanced Workspace
    const layout = document.createElement('div');
    layout.className = 'grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-6 items-start';

    // Left Column: Customer Profile Card
    const profileCard = document.createElement('section');
    profileCard.className = 'card p-5 space-y-4';

    const profileHead = document.createElement('div');
    profileHead.className = 'flex items-start justify-between gap-3 pb-3 border-b border-border';

    const profileIdentity = document.createElement('div');
    profileIdentity.className = 'flex items-center gap-3 min-w-0';
    profileIdentity.appendChild(renderCustomerAvatar(cus));

    const nameCol = document.createElement('div');
    nameCol.className = 'min-w-0';
    nameCol.innerHTML = `
      <h2 class="text-[16px] font-semibold text-text truncate">${escapeHtml(cus.name)}</h2>
      <div class="text-[13px] text-text-muted tabular-nums">${escapeHtml(formatPhone(cus.phone))}</div>
    `;
    profileIdentity.appendChild(nameCol);

    profileHead.append(
      profileIdentity,
      makeStatusBadge(
        cus.status === 'active' ? 'Active' : 'Inactive',
        cus.status === 'active' ? 'mw-badge-success' : 'mw-badge-danger'
      )
    );

    profileCard.append(
      profileHead,
      renderKvList({
        items: [
          { label: 'Phone', value: formatPhone(cus.phone) },
          { label: 'Address', value: cus.address || '—' },
          {
            label: 'Next of kin',
            value: cus.nextOfKin?.name
              ? `${cus.nextOfKin.name}${cus.nextOfKin.relationship ? ` (${cus.nextOfKin.relationship})` : ''}`
              : '—'
          },
          { label: 'Status', value: cus.status === 'active' ? 'Active' : 'Inactive' }
        ]
      })
    );

    // Right Column: Booklets 2-col grid
    const bookletsSection = document.createElement('div');
    bookletsSection.className = 'space-y-3';

    const secHeader = document.createElement('div');
    secHeader.className = 'flex items-center justify-between gap-2';
    secHeader.innerHTML = `<h2 class="section-title">${escapeHtml(bookletLabel)}s (${enrichedBooklets.length})</h2>`;
    bookletsSection.appendChild(secHeader);

    if (enrichedBooklets.length === 0) {
      bookletsSection.appendChild(renderEmptyState({
        message: `No ${bookletLabel.toLowerCase()}s assigned to this customer yet.`
      }));
    } else {
      const bookletsGrid = document.createElement('div');
      bookletsGrid.className = 'grid grid-cols-1 md:grid-cols-2 gap-4';

      for (const b of enrichedBooklets) {
        const progress = computeMaturityProgress(b);
        const card = document.createElement('section');
        card.className = 'card p-5 flex flex-col justify-between gap-4';

        const top = document.createElement('div');
        top.className = 'space-y-3';

        const cardHead = document.createElement('div');
        cardHead.className = 'flex items-start justify-between gap-2';
        cardHead.innerHTML = `
          <div class="min-w-0">
            <div class="text-[15px] font-semibold text-text tabular-nums">${escapeHtml(formatBookletId(b.id))}</div>
            <div class="text-[12px] text-text-muted">${escapeHtml(b.packageName)} · ${b.termMonths} months</div>
          </div>
        `;
        cardHead.appendChild(makeStatusBadge(
          BOOKLET_STATUS_LABELS[b.status] || b.status,
          BOOKLET_STATUS_BADGES[b.status] || 'mw-badge-neutral'
        ));

        const metrics = document.createElement('div');
        metrics.className = 'grid grid-cols-2 gap-2.5';
        metrics.innerHTML = `
          <div class="p-2.5 rounded-lg border border-border bg-surface-muted/40">
            <div class="text-[11px] text-text-muted">Balance</div>
            <div class="text-[16px] font-semibold text-text tabular-nums">${escapeHtml(formatMoney(b.balance))}</div>
          </div>
          <div class="p-2.5 rounded-lg border border-border bg-surface-muted/40">
            <div class="text-[11px] text-text-muted">Daily due</div>
            <div class="text-[16px] font-semibold text-text tabular-nums">${b.dailyAmount ? escapeHtml(formatMoney(b.dailyAmount)) : 'Flexible'}</div>
          </div>
        `;

        const progressWrap = document.createElement('div');
        progressWrap.className = 'space-y-1.5';
        progressWrap.innerHTML = `
          <div class="progress-track"><div class="progress-fill" style="width:${progress}%"></div></div>
          <div class="flex justify-between text-[12px] text-text-muted tabular-nums">
            <span>${progress}% elapsed</span>
            <span>Maturity: ${escapeHtml(formatDate(b.maturityDate))}</span>
          </div>
        `;

        top.append(cardHead, metrics, progressWrap);

        const footer = document.createElement('div');
        footer.className = 'pt-3 border-t border-border flex items-center justify-between gap-2';
        footer.innerHTML = `<span class="text-[12px] text-text-muted tabular-nums">Started ${escapeHtml(formatDate(b.startDate))}</span>`;

        if (can('collections.create', session) && (b.status === 'active' || b.status === 'matured')) {
          footer.appendChild(renderButton({
            label: 'Collect now',
            variant: 'primary',
            size: 'sm',
            icon: 'wallet',
            onClick: () => { navigateAgent(`/agent/collect.html?bookletId=${encodeURIComponent(b.id)}`); }
          }));
        }

        card.append(top, footer);
        bookletsGrid.appendChild(card);
      }

      bookletsSection.appendChild(bookletsGrid);
    }

    layout.append(profileCard, bookletsSection);
    contentEl.replaceChildren(topBar, kpiGrid, layout);
  } catch (err) {
    contentEl.replaceChildren(renderErrorState({
      title: 'Unable to load customer',
      message: err?.message || 'Customer record not found.',
      onRetry: () => window.location.reload()
    }));
  }
}

export const initPage = initAgentCustomerDetail;
if (!window.__MW_AGENT_ROUTER__) initAgentCustomerDetail();
