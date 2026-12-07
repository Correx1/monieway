import dayjs from 'dayjs';
import { buildCustomerSidebarModules, initCustomerShell } from './shell.js';
import {
  openDrawer,
  openModal,
  renderButton,
  renderCheckbox,
  renderDateInput,
  renderEmptyState,
  renderErrorState,
  renderFileInput,
  renderFormField,
  renderInput,
  renderIcon,
  renderKvList,
  renderMoneyInput,
  renderSelect,
  renderSkeleton,
  renderStatCard,
  renderStepper,
  renderTextarea
} from '../components/index.js';
import { t } from '../core/config.js';
import { escapeHtml, formatBookletId, formatDate, formatMoney, formatPhone, formatRelativeTime } from '../core/format.js';
import { can } from '../core/rbac.js';
import { toast } from '../core/ui.js';
import {
  agentsService,
  authService,
  bookletsService,
  customersService,
  grantsService,
  notificationsService,
  settingsService,
  withdrawalsService
} from '../services/index.js';

const STATUS_LABELS = {
  active: 'Active',
  matured: 'Matured',
  withdrawn: 'Withdrawn',
  closed: 'Closed',
  pending: 'Pending',
  approved: 'Approved',
  declined: 'Declined',
  paid: 'Paid',
  disbursed: 'Disbursed'
};

function computeMaturityProgress(booklet) {
  if (!booklet.startDate || !booklet.maturityDate) return 0;
  if (booklet.status === 'matured' || booklet.status === 'withdrawn') return 100;
  const start = dayjs(booklet.startDate).startOf('day');
  const mat = dayjs(booklet.maturityDate).startOf('day');
  const totalDays = Math.max(1, mat.diff(start, 'day'));
  const elapsed = Math.max(0, dayjs().startOf('day').diff(start, 'day'));
  return Math.min(100, Math.round((elapsed / totalDays) * 100));
}

async function openEntriesDrawer(booklet) {
  const bookletLabel = t('booklet') || 'Booklet';
  const body = document.createElement('div');
  body.replaceChildren(renderSkeleton({ variant: 'lines', rows: 5 }));

  openDrawer({
    title: `${bookletLabel} ${formatBookletId(booklet.id)}`,
    subtitle: `${booklet.packageName} · ${booklet.termMonths} months`,
    width: 'md',
    content: body
  });

  try {
    const ledger = await bookletsService.getLedger(booklet.id);
    const entries = ledger.entries || [];
    if (entries.length === 0) {
      body.replaceChildren(renderEmptyState({ message: `No ${t('collection', { lower: true, plural: true }) || 'collections'} recorded on this ${bookletLabel.toLowerCase()} yet.` }));
      return;
    }
    const list = document.createElement('div');
    list.className = 'divide-y divide-border border border-border rounded-[var(--radius)]';
    for (const e of entries.slice(0, 40)) {
      const row = document.createElement('div');
      row.className = 'px-3 py-2.5 flex items-center justify-between gap-2 text-[13px]';
      row.innerHTML = `
        <div>
          <div class="font-medium text-text">${escapeHtml(formatDate(e.date))}</div>
          <div class="text-[12px] text-text-muted">${escapeHtml(e.agentName || '')} · ${escapeHtml(e.status)}</div>
        </div>
        <div class="font-medium tabular-nums ${e.status === 'reversed' ? 'line-through text-text-muted' : 'text-text'}">${escapeHtml(formatMoney(e.amount))}</div>
      `;
      list.appendChild(row);
    }
    body.replaceChildren(list);
  } catch (err) {
    body.replaceChildren(renderErrorState({ message: err?.message || 'Unable to load entries.' }));
  }
}

async function initCustomerPortal() {
  const initialParams = new URLSearchParams(window.location.search);
  let activeTabId = initialParams.get('tab') || 'overview';

  let selectSection = () => {};

  const shell = await initCustomerShell({
    pageId: activeTabId,
    title: 'Dashboard',
    subtitle: 'Track your savings booklets, maturity progress, withdrawals and grants',
    permission: 'customer_portal.access',
    onSelectSection: (id) => selectSection(id)
  });
  if (!shell) return;

  const { contentEl, session } = shell;
  const savingsLabel = t('savings') || 'Savings';
  const bookletLabel = t('booklet') || 'Booklet';
  const interestLabel = t('interest') || 'Interest';
  const grantLabel = t('grant') || 'Grant';

  contentEl.replaceChildren(renderSkeleton({ variant: 'card', rows: 5 }));

  let state = {
    summary: null,
    settings: null,
    booklets: [],
    assignedAgent: null,
    grantApps: [],
    notifications: []
  };

  async function loadPortalData() {
    const [summary, settings, appsRes, notifRes] = await Promise.all([
      customersService.getSummary(session.userId),
      settingsService.getAll(),
      grantsService.listApplications({ filters: { customerId: session.userId }, pageSize: 50 }),
      notificationsService.list({ pageSize: 20 })
    ]);

    const enrichedBooklets = await Promise.all(
      (summary.booklets || []).map(async (b) => {
        const detail = await bookletsService.getById(b.id);
        const maturityInterestPreview = (detail.status === 'active' || detail.status === 'matured')
          ? await bookletsService.getInterestPreview(b.id, detail.maturityDate || new Date())
          : null;
        return {
          ...detail,
          maturityInterestPreview
        };
      })
    );

    const assignedAgent = summary.customer?.agentId
      ? await agentsService.getById(summary.customer.agentId).catch(() => null)
      : null;

    state = {
      summary,
      settings,
      booklets: enrichedBooklets,
      assignedAgent,
      grantApps: appsRes.items || [],
      notifications: notifRes.items || []
    };
  }

  function renderBookletCard(b, showInterest) {
    const progress = computeMaturityProgress(b);
    const interest = b.maturityInterestPreview || b.interestPreview || { ratePercent: 0, interestEarned: 0 };

    const card = document.createElement('section');
    card.className = 'card p-4 space-y-3';
    card.innerHTML = `
      <div class="flex items-start justify-between gap-2">
        <div>
          <div class="text-[14px] font-semibold text-text">${escapeHtml(b.packageName)} · ${b.termMonths} months</div>
          <div class="text-[12px] text-text-muted tabular-nums">${escapeHtml(formatBookletId(b.id))} · ${escapeHtml(STATUS_LABELS[b.status] || b.status)}</div>
        </div>
        <div class="text-right">
          <div class="text-[11px] text-text-muted">Balance</div>
          <div class="text-[17px] font-semibold text-text tabular-nums">${escapeHtml(formatMoney(b.balance))}</div>
        </div>
      </div>
      <div class="space-y-1">
        <div class="progress-track"><div class="progress-fill" style="width:${progress}%"></div></div>
        <div class="flex justify-between text-[12px] text-text-muted tabular-nums">
          <span>${progress}% to maturity</span>
          <span>Maturity: ${escapeHtml(formatDate(b.maturityDate))}</span>
        </div>
      </div>
      ${showInterest ? `
        <div class="pt-2 border-t border-border flex items-center justify-between text-[13px]">
          <span class="text-text-muted">Estimated ${escapeHtml(interestLabel.toLowerCase())} at maturity (${interest.ratePercent}%)</span>
          <span class="font-medium text-text tabular-nums">${escapeHtml(formatMoney(interest.interestEarned))}</span>
        </div>
      ` : ''}
    `;

    const actions = document.createElement('div');
    actions.className = 'flex flex-wrap items-center gap-2';

    const detailLink = document.createElement('a');
    detailLink.href = `/customer/booklet.html?id=${encodeURIComponent(b.id)}`;
    detailLink.className = 'btn btn-primary btn-sm min-h-[40px]';
    detailLink.textContent = 'Calendar & early rules';

    const entriesBtn = renderButton({
      label: `Quick ${t('collection', { lower: true, plural: true }) || 'entries'}`,
      variant: 'secondary',
      size: 'sm',
      className: 'min-h-[40px]',
      onClick: () => openEntriesDrawer(b)
    });

    const stmtLink = document.createElement('a');
    stmtLink.href = `/customer/statement.html?bookletId=${encodeURIComponent(b.id)}`;
    stmtLink.className = 'btn btn-ghost btn-sm min-h-[40px]';
    stmtLink.textContent = 'Statement';

    actions.append(detailLink, entriesBtn, stmtLink);
    card.appendChild(actions);

    return card;
  }

  function buildOverviewTab(showInterest) {
    const wrap = document.createElement('div');
    wrap.className = 'space-y-6';

    const cus = state.summary.customer;
    const agt = state.assignedAgent;
    const activeBooklets = state.booklets.filter((b) => b.status === 'active' || b.status === 'matured');
    const totalProjectedInterest = activeBooklets.reduce(
      (s, b) => s + Number(b.maturityInterestPreview?.interestEarned || 0),
      0
    );

    // 4-Column KPI Stat Strip matching Admin & Agent Dashboards
    const kpiGrid = document.createElement('div');
    kpiGrid.className = 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4';
    kpiGrid.append(
      renderStatCard({
        label: `Total ${savingsLabel.toLowerCase()}`,
        value: formatMoney(state.summary.totalBalance),
        subtext: `Across ${state.booklets.length} ${bookletLabel.toLowerCase()}${state.booklets.length === 1 ? '' : 's'}`,
        icon: 'wallet'
      }),
      renderStatCard({
        label: `Active ${bookletLabel.toLowerCase()}s`,
        value: activeBooklets.length,
        subtext: `${activeBooklets.filter((b) => b.status === 'matured').length} ready / matured`,
        icon: 'book-open'
      }),
      showInterest
        ? renderStatCard({
            label: `Projected ${interestLabel.toLowerCase()}`,
            value: formatMoney(totalProjectedInterest),
            subtext: 'Estimated at maturity',
            icon: 'bar-chart-2'
          })
        : renderStatCard({
            label: 'Account status',
            value: cus.status === 'active' ? 'Active' : 'Inactive',
            subtext: 'Verified customer account',
            icon: 'check-circle-2'
          }),
      renderStatCard({
        label: `Assigned ${t('agent', { lower: true }) || 'agent'}`,
        value: agt?.name || 'Unassigned',
        subtext: agt?.zone || 'Contact office for support',
        icon: 'user'
      })
    );
    wrap.appendChild(kpiGrid);

    // Quick Action / Greeting Strip
    const hero = document.createElement('section');
    hero.className = 'card p-4 flex flex-wrap items-center justify-between gap-3';
    hero.innerHTML = `
      <div>
        <div class="text-[12px] text-text-muted">Welcome back, ${escapeHtml(cus.name)}</div>
        <div class="text-[14px] font-semibold text-text mt-0.5">Your ${escapeHtml(savingsLabel.toLowerCase())} overview &amp; ${escapeHtml(bookletLabel.toLowerCase())} progress</div>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <a href="/customer/statement.html" class="btn btn-secondary btn-sm">Account statement &amp; export</a>
      </div>
    `;
    wrap.appendChild(hero);

    // Dynamic Booklet cards (0 -> empty state; 1..4 -> 2-col responsive grid; >4 -> grouped collapsible sections)
    if (state.booklets.length === 0) {
      wrap.appendChild(renderEmptyState({
        title: `No ${bookletLabel.toLowerCase()}s yet`,
        message: `Speak with your ${t('agent', { lower: true }) || 'agent'} to open your first ${savingsLabel.toLowerCase()} ${bookletLabel.toLowerCase()}.`
      }));
    } else if (state.booklets.length <= 4) {
      const grid = document.createElement('div');
      grid.className = 'grid grid-cols-1 lg:grid-cols-2 gap-4';
      for (const b of state.booklets) {
        grid.appendChild(renderBookletCard(b, showInterest));
      }
      wrap.appendChild(grid);
    } else {
      const grouped = new Map();
      for (const b of state.booklets) {
        const key = b.status || 'active';
        if (!grouped.has(key)) grouped.set(key, []);
        grouped.get(key).push(b);
      }
      for (const [statusKey, items] of grouped.entries()) {
        const subtotal = items.reduce((s, b) => s + Number(b.balance || 0), 0);
        const det = document.createElement('details');
        det.open = statusKey === 'active' || statusKey === 'matured';
        det.className = 'space-y-2';
        const sum = document.createElement('summary');
        sum.className = 'card p-3 cursor-pointer flex items-center justify-between text-[13px] font-semibold text-text';
        sum.innerHTML = `<span>${escapeHtml(STATUS_LABELS[statusKey] || statusKey)} ${escapeHtml(bookletLabel)}s (${items.length})</span><span class="tabular-nums">${escapeHtml(formatMoney(subtotal))}</span>`;
        const inner = document.createElement('div');
        inner.className = 'grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1';
        for (const b of items) {
          inner.appendChild(renderBookletCard(b, showInterest));
        }
        det.append(sum, inner);
        wrap.appendChild(det);
      }
    }

    // Interest Breakdown Section (permission-gated)
    if (showInterest && activeBooklets.length > 0) {
      const brCard = document.createElement('section');
      brCard.className = 'card p-4 space-y-3';
      brCard.innerHTML = `<div class="text-[14px] font-semibold text-text">${escapeHtml(interestLabel)} breakdown</div>`;

      const tableWrap = document.createElement('div');
      tableWrap.className = 'border border-border rounded-[var(--radius)] overflow-x-auto';
      tableWrap.innerHTML = `
        <table class="table">
          <thead>
            <tr>
              <th>${escapeHtml(bookletLabel)}</th>
              <th>Package</th>
              <th class="num">Rate</th>
              <th class="num">Principal</th>
              <th class="num">${escapeHtml(interestLabel)}</th>
            </tr>
          </thead>
          <tbody>
            ${activeBooklets.map((b) => {
              const mp = b.maturityInterestPreview || b.interestPreview || { ratePercent: 0, interestEarned: 0 };
              return `
              <tr>
                <td class="font-medium tabular-nums"><a href="/customer/booklet.html?id=${encodeURIComponent(b.id)}" class="text-accent hover:underline">${escapeHtml(formatBookletId(b.id))}</a></td>
                <td>${escapeHtml(b.packageName)} (${b.termMonths}m)</td>
                <td class="num">${mp.ratePercent ?? 0}%</td>
                <td class="num">${escapeHtml(formatMoney(b.balance))}</td>
                <td class="num">${escapeHtml(formatMoney(mp.interestEarned || 0))}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      `;
      brCard.appendChild(tableWrap);

      const contDef = state.settings.continuityRules?.customerPortalDefinition;
      if (contDef) {
        const defBox = document.createElement('p');
        defBox.className = 'text-[12px] text-text-muted pt-1';
        defBox.textContent = contDef;
        brCard.appendChild(defBox);
      }
      wrap.appendChild(brCard);
    }

    return wrap;
  }

  function buildWithdrawalsTab() {
    const wrap = document.createElement('div');
    wrap.className = 'space-y-4';

    const withdrawable = state.booklets.filter((b) => (b.status === 'active' || b.status === 'matured') && Number(b.balance || 0) > 0);

    const headCard = document.createElement('section');
    headCard.className = 'card p-4 flex flex-wrap items-center justify-between gap-3';
    headCard.innerHTML = `
      <div>
        <div class="text-[14px] font-semibold text-text">Withdrawals</div>
        <div class="text-[12px] text-text-muted">Request payout from any active or matured ${escapeHtml(bookletLabel.toLowerCase())}.</div>
      </div>
    `;
    if (withdrawable.length > 0) {
      headCard.appendChild(renderButton({
        label: 'Request withdrawal',
        variant: 'primary',
        size: 'sm',
        className: 'min-h-[44px]',
        onClick: () => openWithdrawalRequestModal()
      }));
    }
    wrap.appendChild(headCard);

    function openWithdrawalRequestModal() {
      let selectedId = withdrawable[0].id;
      const bklSel = renderSelect({
        value: selectedId,
        options: withdrawable.map((b) => ({
          value: b.id,
          label: `${formatBookletId(b.id)} · ${b.packageName} (${formatMoney(b.balance)})`
        })),
        onChange: (v) => { selectedId = v; loadPreview(); }
      });
      const previewHost = document.createElement('div');
      previewHost.className = 'border border-border rounded-[var(--radius)] p-3 bg-surface-muted';
      const noteIn = renderTextarea({ rows: 2, placeholder: 'Optional note or bank account preference' });
      const errEl = document.createElement('p');
      errEl.className = 'field-error hidden';

      async function loadPreview() {
        previewHost.replaceChildren(renderSkeleton({ variant: 'lines', rows: 3 }));
        try {
          const p = await withdrawalsService.preview(selectedId);
          const rows = [
            { label: 'Request type', value: p.isMatured ? 'Matured withdrawal' : 'Early withdrawal' },
            { label: 'Principal balance', value: formatMoney(p.principal) },
            { label: `${interestLabel} earned`, value: formatMoney(p.interestEarned) }
          ];
          if (p.interestForfeited > 0) {
            rows.push({ label: `${interestLabel} forfeited (early)`, value: formatMoney(p.interestForfeited) });
          }
          if (p.fee > 0) {
            rows.push({ label: 'Withdrawal fee', value: formatMoney(p.fee) });
          }
          rows.push({ label: 'Estimated payable', value: formatMoney(p.payable) });
          previewHost.replaceChildren(renderKvList({ items: rows }));
        } catch (err) {
          previewHost.textContent = err?.message || 'Unable to preview withdrawal.';
        }
      }
      loadPreview();

      const form = document.createElement('form');
      form.className = 'space-y-3';
      form.append(
        renderFormField({ label: `Select ${bookletLabel.toLowerCase()}`, control: bklSel }),
        previewHost,
        renderFormField({ label: 'Note', control: noteIn }),
        errEl
      );

      const modal = openModal({
        title: 'Request withdrawal',
        size: 'sm',
        content: form,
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
                  bookletId: selectedId,
                  origin: 'customer',
                  note: noteIn.value.trim()
                });
                modal.close();
                toast.success('Withdrawal request submitted for approval');
                await loadPortalData();
                renderPortal();
              } catch (err) {
                errEl.textContent = err?.message || 'Unable to submit request.';
                errEl.classList.remove('hidden');
              }
            }
          })
        ]
      });
    }

    const reqs = state.summary.withdrawals || [];
    if (reqs.length === 0) {
      wrap.appendChild(renderEmptyState({ message: 'No withdrawal requests submitted yet.' }));
    } else {
      const listCard = document.createElement('section');
      listCard.className = 'card p-0 divide-y divide-border overflow-hidden';
      for (const w of reqs) {
        const row = document.createElement('div');
        row.className = 'p-3.5 flex items-center justify-between gap-3';
        row.innerHTML = `
          <div>
            <div class="text-[14px] font-medium text-text tabular-nums">${escapeHtml(formatBookletId(w.bookletId))} · ${escapeHtml(w.type === 'matured' ? 'Matured' : 'Early')}</div>
            <div class="text-[12px] text-text-muted">${escapeHtml(formatDate(w.createdAt))} · ${escapeHtml(STATUS_LABELS[w.status] || w.status)}</div>
          </div>
          <div class="text-right tabular-nums">
            <div class="text-[14px] font-semibold text-text">${escapeHtml(formatMoney(w.payable))}</div>
          </div>
        `;
        listCard.appendChild(row);
      }
      wrap.appendChild(listCard);
    }

    return wrap;
  }

  function buildGrantsTab() {
    const wrap = document.createElement('div');
    wrap.className = 'space-y-6';

    const cus = state.summary.customer;
    const policy = state.settings.grantPolicy || {};
    const elig = state.summary.grantEligibility || { eligible: false, continuousMonths: 0, reasons: [] };
    const contDef = state.settings.continuityRules?.customerPortalDefinition;

    const minReq = Number(policy.minContinuousMonths || 6);
    const savedMonths = Number(elig.continuousMonths || 0);
    const streakPct = Math.min(100, Math.round((savedMonths / Math.max(1, minReq)) * 100));
    const pendingApps = state.grantApps.filter((a) => a.status === 'pending').length;
    const totalAwarded = state.grantApps
      .filter((a) => a.status === 'approved' || a.status === 'disbursed')
      .reduce((s, a) => s + Number(a.approvedAmount || a.requestedAmount || 0), 0);

    // 1. 4-Card KPI Strip
    const kpiGrid = document.createElement('div');
    kpiGrid.className = 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4';
    kpiGrid.append(
      renderStatCard({
        label: 'Eligibility',
        value: elig.eligible ? 'Eligible' : 'In progress',
        subtext: `${savedMonths} / ${minReq} months saved`,
        progress: streakPct,
        icon: 'award'
      }),
      renderStatCard({
        label: 'Continuity rule',
        value: policy.requireContinuity !== false ? 'Continuous' : 'Active tenure',
        subtext: 'Saving streak requirement',
        icon: 'check-circle-2'
      }),
      renderStatCard({
        label: 'Applications',
        value: state.grantApps.length,
        subtext: `${pendingApps} pending review`,
        icon: 'file-text'
      }),
      renderStatCard({
        label: 'Total awarded',
        value: formatMoney(totalAwarded),
        subtext: 'Approved & disbursed',
        icon: 'wallet'
      })
    );
    wrap.appendChild(kpiGrid);

    // 2. Two-column workspace (left: guided application / progress; right: policy & history)
    const layout = document.createElement('div');
    layout.className = 'grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-6 items-start';

    const leftCol = document.createElement('div');
    leftCol.className = 'space-y-5';

    const rightCol = document.createElement('div');
    rightCol.className = 'space-y-5';

    const GRANT_CATEGORY_OPTIONS = [
      { value: 'Business expansion', label: 'Business expansion' },
      { value: 'Inventory / restocking', label: 'Inventory / restocking' },
      { value: 'Equipment / tools', label: 'Equipment / tools' },
      { value: 'Education / training', label: 'Education / training' },
      { value: 'Personal / household support', label: 'Personal / household support' },
      { value: 'Other', label: 'Other' }
    ];

    const PAYOUT_OPTIONS = [
      { value: 'bank_transfer', label: 'Bank transfer' },
      { value: 'cash_pickup', label: 'Cash pickup at branch' }
    ];

    const grantStatusBadge = (status) => {
      const span = document.createElement('span');
      const tone = status === 'approved' || status === 'disbursed'
        ? 'mw-badge-success'
        : status === 'declined'
          ? 'mw-badge-danger'
          : 'mw-badge-warning';
      span.className = `mw-badge ${tone}`;
      span.innerHTML = `<span class="mw-badge-dot"></span>${escapeHtml(STATUS_LABELS[status] || status)}`;
      return span;
    };

    const fields = Array.isArray(policy.applicationFields) && policy.applicationFields.length > 0
      ? policy.applicationFields
      : [
          { key: 'purpose', label: 'Purpose of grant', type: 'textarea', required: true },
          { key: 'requestedAmount', label: 'Requested amount (NGN)', type: 'money', required: true },
          { key: 'notes', label: 'Additional details', type: 'textarea', required: false }
        ];

    const grantDraft = {
      step: 0,
      category: 'Business expansion',
      payoutMethod: 'bank_transfer',
      fields: {},
      docFileName: '',
      docDataUrl: '',
      declared: false
    };

    function renderGrantWorkspaceCard() {
      const appCard = document.createElement('section');
      appCard.className = 'card p-5 space-y-5';

      if (!elig.eligible) {
        appCard.innerHTML = `
          <div class="flex items-start justify-between gap-2 pb-3 border-b border-border">
            <div>
              <h2 class="section-title">Apply for ${escapeHtml(grantLabel)}</h2>
              <p class="text-[12px] text-text-muted mt-0.5">Complete your continuous saving milestone to unlock applications</p>
            </div>
            <span class="mw-badge mw-badge-warning"><span class="mw-badge-dot"></span>In progress</span>
          </div>
          <div class="space-y-2">
            <div class="flex justify-between text-[13px] font-medium text-text tabular-nums">
              <span>Current streak: ${savedMonths} month${savedMonths === 1 ? '' : 's'}</span>
              <span>Target: ${minReq} months</span>
            </div>
            <div class="progress-track"><div class="progress-fill" style="width:${streakPct}%"></div></div>
            <p class="text-[12px] text-text-muted">${escapeHtml((elig.reasons || [])[0] || `Save continuously for ${Math.max(0, minReq - savedMonths)} more month(s) to become eligible.`)}</p>
          </div>
        `;
        const footer = document.createElement('div');
        footer.className = 'pt-3 border-t border-border flex justify-end';
        footer.appendChild(renderButton({
          label: `View my ${bookletLabel.toLowerCase()}s`,
          variant: 'secondary',
          size: 'sm',
          icon: 'book-open',
          onClick: () => selectSection('overview')
        }));
        appCard.appendChild(footer);
        leftCol.replaceChildren(appCard);
        return;
      }

      const head = document.createElement('div');
      head.className = 'flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-border';
      head.innerHTML = `
        <div>
          <h2 class="section-title">${escapeHtml(grantLabel)} application</h2>
          <p class="text-[12px] text-text-muted mt-0.5">Complete the steps below — your continuous saving history is verified automatically</p>
        </div>
        <span class="mw-badge mw-badge-success"><span class="mw-badge-dot"></span>Eligible</span>
      `;

      const stepperHost = document.createElement('div');
      stepperHost.appendChild(renderStepper({
        currentIndex: grantDraft.step,
        steps: [
          { label: 'Application details' },
          { label: 'Review & submit' }
        ],
        onStepClick: (idx) => {
          if (idx < grantDraft.step) {
            grantDraft.step = idx;
            renderGrantWorkspaceCard();
          }
        }
      }));

      appCard.append(head, stepperHost);

      if (grantDraft.step === 0) {
        const form = document.createElement('form');
        form.className = 'space-y-4';

        const metaGrid = document.createElement('div');
        metaGrid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-4';

        const catSel = renderSelect({
          value: grantDraft.category,
          options: GRANT_CATEGORY_OPTIONS,
          onChange: (val) => { grantDraft.category = val; }
        });
        const paySel = renderSelect({
          value: grantDraft.payoutMethod,
          options: PAYOUT_OPTIONS,
          onChange: (val) => { grantDraft.payoutMethod = val; }
        });
        metaGrid.append(
          renderFormField({ label: 'Use of funds category', required: true, control: catSel }),
          renderFormField({ label: 'Preferred payout method', required: true, control: paySel })
        );
        form.appendChild(metaGrid);

        const dynGrid = document.createElement('div');
        dynGrid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-4';
        const controllers = {};

        for (const f of fields) {
          const savedVal = grantDraft.fields[f.key];
          if (f.type === 'textarea') {
            const ctrl = renderTextarea({ rows: 3, value: savedVal || '' });
            controllers[f.key] = { def: f, get: () => ctrl.value.trim() };
            const fieldWrap = renderFormField({ label: f.label, required: Boolean(f.required), control: ctrl });
            fieldWrap.classList.add('sm:col-span-2');
            dynGrid.appendChild(fieldWrap);
          } else if (f.type === 'money') {
            const m = renderMoneyInput({ value: savedVal ?? '' });
            controllers[f.key] = { def: f, get: () => m.getValue() };
            dynGrid.appendChild(renderFormField({ label: f.label, required: Boolean(f.required), control: m.element }));
          } else if (f.type === 'number') {
            const ctrl = renderInput({ type: 'number', value: savedVal ?? '' });
            controllers[f.key] = { def: f, get: () => (ctrl.value === '' ? null : Number(ctrl.value)) };
            dynGrid.appendChild(renderFormField({ label: f.label, required: Boolean(f.required), control: ctrl }));
          } else {
            const ctrl = renderInput({ type: 'text', value: savedVal || '' });
            controllers[f.key] = { def: f, get: () => ctrl.value.trim() };
            dynGrid.appendChild(renderFormField({ label: f.label, required: Boolean(f.required), control: ctrl }));
          }
        }
        form.appendChild(dynGrid);

        const docCtrl = renderFileInput({
          accept: 'image/*,.pdf',
          label: 'Upload supporting quote or invoice (optional)',
          helper: 'PNG, JPG or PDF · Max 500 KB',
          previewUrl: grantDraft.docDataUrl,
          onChange: (file, dataUrl) => {
            if (file && file.size > 500 * 1024) {
              toast.error('Attachment must be 500 KB or smaller.');
              return;
            }
            grantDraft.docFileName = file?.name || '';
            grantDraft.docDataUrl = dataUrl || '';
          }
        });
        form.appendChild(renderFormField({ label: 'Supporting document', control: docCtrl }));

        const declBox = renderCheckbox({
          label: 'I confirm that the details provided are accurate and understand applications are reviewed against available grant pool funds.',
          checked: grantDraft.declared,
          onChange: (checked) => { grantDraft.declared = checked; }
        });
        form.appendChild(declBox);

        const errEl = document.createElement('p');
        errEl.className = 'field-error hidden';
        form.appendChild(errEl);

        const footer = document.createElement('div');
        footer.className = 'pt-4 border-t border-border flex justify-end';
        footer.appendChild(renderButton({
          label: 'Continue to review',
          variant: 'primary',
          size: 'sm',
          icon: 'arrow-right',
          type: 'submit'
        }));
        form.appendChild(footer);

        form.addEventListener('submit', (e) => {
          e.preventDefault();
          errEl.classList.add('hidden');
          const collected = {};
          for (const [k, entry] of Object.entries(controllers)) {
            const v = entry.get();
            if (entry.def.required && (v === '' || v === null || v === undefined || v === 0)) {
              errEl.textContent = `${entry.def.label} is required.`;
              errEl.classList.remove('hidden');
              return;
            }
            collected[k] = v;
          }
          if (!grantDraft.declared) {
            errEl.textContent = 'Please confirm the declaration before continuing.';
            errEl.classList.remove('hidden');
            return;
          }
          grantDraft.fields = collected;
          grantDraft.step = 1;
          renderGrantWorkspaceCard();
        });

        appCard.appendChild(form);
      } else {
        const payLabel = PAYOUT_OPTIONS.find((p) => p.value === grantDraft.payoutMethod)?.label || grantDraft.payoutMethod;
        const summaryItems = [
          { label: 'Applicant', value: `${cus.name} (${formatPhone(cus.phone)})` },
          { label: 'Verified streak', value: `${savedMonths} continuous months` },
          { label: 'Category', value: grantDraft.category },
          { label: 'Payout preference', value: payLabel }
        ];
        for (const f of fields) {
          const val = grantDraft.fields[f.key];
          if (val !== undefined && val !== null && val !== '') {
            summaryItems.push({
              label: f.label,
              value: f.type === 'money' ? formatMoney(val) : String(val)
            });
          }
        }
        if (grantDraft.docFileName) {
          summaryItems.push({ label: 'Attachment', value: grantDraft.docFileName });
        }

        const reviewCard = document.createElement('div');
        reviewCard.className = 'border border-border rounded-xl p-4 bg-surface-muted/40';
        reviewCard.appendChild(renderKvList({ items: summaryItems }));

        const errEl = document.createElement('p');
        errEl.className = 'field-error hidden';

        const footer = document.createElement('div');
        footer.className = 'pt-4 border-t border-border flex items-center justify-between gap-2';

        const backBtn = renderButton({
          label: 'Back to edit',
          variant: 'secondary',
          size: 'sm',
          icon: 'chevron-left',
          onClick: () => {
            grantDraft.step = 0;
            renderGrantWorkspaceCard();
          }
        });

        const submitBtn = renderButton({
          label: 'Submit application',
          variant: 'primary',
          size: 'sm',
          icon: 'check',
          onClick: async () => {
            errEl.classList.add('hidden');
            submitBtn.disabled = true;
            try {
              const values = grantDraft.fields;
              const metaParts = [`Category: ${grantDraft.category}`, `Payout: ${payLabel}`];
              if (grantDraft.docFileName) metaParts.push(`Attachment: ${grantDraft.docFileName}`);
              const userNotes = String(values.notes || '').trim();
              const combinedNotes = [metaParts.join(' · '), userNotes].filter(Boolean).join('\n');

              await grantsService.apply({
                customerId: session.userId,
                requestedAmount: Number(values.requestedAmount || 0),
                purpose: String(values.purpose || Object.values(values).find((x) => typeof x === 'string') || 'Grant application'),
                notes: combinedNotes
              });
              toast.success(`${grantLabel} application submitted for review`);
              await loadPortalData();
              renderPortal();
            } catch (err) {
              errEl.textContent = err?.message || 'Unable to submit application.';
              errEl.classList.remove('hidden');
              submitBtn.disabled = false;
            }
          }
        });

        footer.append(backBtn, submitBtn);
        appCard.append(reviewCard, errEl, footer);
      }

      leftCol.replaceChildren(appCard);
    }

    renderGrantWorkspaceCard();

    // Right Column Card 1: Policy & Guidelines
    const polCard = document.createElement('section');
    polCard.className = 'card p-5 space-y-3';
    polCard.innerHTML = `
      <div class="flex items-start justify-between gap-2 pb-2 border-b border-border">
        <div class="section-title">${escapeHtml(grantLabel)} policy</div>
        <span class="mw-badge mw-badge-info">Profit-funded</span>
      </div>
      <p class="text-[13px] text-text-muted">${escapeHtml(policy.policySummary || 'Eligible continuous savers may apply for a profit-funded grant.')}</p>
      ${policy.reviewProcessText ? `<p class="text-[12.5px] text-text-muted">${escapeHtml(policy.reviewProcessText)}</p>` : ''}
      ${contDef ? `<p class="text-[12px] text-text-muted border-t border-border pt-2.5">${escapeHtml(contDef)}</p>` : ''}
      <div class="p-3 border border-border rounded-[var(--radius)] bg-surface-muted text-[12.5px] text-text">
        ${escapeHtml((elig.reasons || [])[0] || `Streak verified: ${savedMonths} months`)}
      </div>
    `;
    rightCol.appendChild(polCard);

    // Right Column Card 2: Application History + Detail Drawer
    const histCard = document.createElement('section');
    histCard.className = 'card p-5 space-y-3';
    const histHead = document.createElement('div');
    histHead.className = 'flex items-center justify-between gap-2 pb-2 border-b border-border';
    histHead.innerHTML = `<div class="section-title">My applications</div><span class="mw-badge mw-badge-neutral">${state.grantApps.length}</span>`;
    histCard.appendChild(histHead);

    if (state.grantApps.length === 0) {
      histCard.appendChild(renderEmptyState({
        message: `No ${grantLabel.toLowerCase()} applications submitted yet.`
      }));
    } else {
      const list = document.createElement('div');
      list.className = 'divide-y divide-border border border-border rounded-[var(--radius)] overflow-hidden';

      for (const app of state.grantApps) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'w-full p-3.5 text-left hover:bg-surface-muted/60 transition-colors cursor-pointer space-y-1.5';

        const top = document.createElement('div');
        top.className = 'flex items-start justify-between gap-2';
        const titleEl = document.createElement('span');
        titleEl.className = 'text-[13.5px] font-medium text-text line-clamp-1';
        titleEl.textContent = app.purpose || `${grantLabel} application`;
        const amtEl = document.createElement('span');
        amtEl.className = 'text-[13.5px] font-semibold tabular-nums text-text shrink-0';
        amtEl.textContent = formatMoney(app.approvedAmount || app.requestedAmount);
        top.append(titleEl, amtEl);

        const bottom = document.createElement('div');
        bottom.className = 'flex items-center justify-between gap-2';
        const dateEl = document.createElement('span');
        dateEl.className = 'text-[12px] text-text-muted';
        dateEl.textContent = formatDate(app.createdAt);
        bottom.append(grantStatusBadge(app.status || 'pending'), dateEl);

        btn.append(top, bottom);
        btn.addEventListener('click', () => {
          const detailBody = document.createElement('div');
          detailBody.className = 'space-y-4';
          const items = [
            { label: 'Application ID', value: app.id },
            { label: 'Status', value: STATUS_LABELS[app.status] || app.status },
            { label: 'Purpose', value: app.purpose || '—' },
            { label: 'Requested amount', value: formatMoney(app.requestedAmount) },
            { label: 'Submitted on', value: formatDate(app.createdAt) }
          ];
          if (app.approvedAmount) items.push({ label: 'Approved amount', value: formatMoney(app.approvedAmount) });
          if (app.notes) items.push({ label: 'Notes', value: app.notes });
          if (app.decisionNote) items.push({ label: 'Decision note', value: app.decisionNote });

          const kvCard = document.createElement('div');
          kvCard.className = 'border border-border rounded-xl bg-surface px-4 py-1';
          kvCard.appendChild(renderKvList({ items }));
          detailBody.appendChild(kvCard);

          openDrawer({
            title: `${grantLabel} application`,
            subtitle: `${STATUS_LABELS[app.status] || app.status} · ${formatDate(app.createdAt)}`,
            width: 'md',
            content: detailBody
          });
        });

        list.appendChild(btn);
      }

      histCard.appendChild(list);
    }

    rightCol.appendChild(histCard);
    layout.append(leftCol, rightCol);
    wrap.appendChild(layout);

    return wrap;
  }

  function buildAlertsTab() {
    const wrap = document.createElement('div');
    wrap.className = 'space-y-5';

    const CATEGORY_META = {
      shortfall: { label: 'Shortfall alert', icon: 'x-circle', color: 'text-[#EF4444]', tint: 'bg-[#EF4444]/10 border-[#EF4444]/20', targetSection: 'overview' },
      withdrawal: { label: 'Withdrawal', icon: 'wallet', color: 'text-[#F59E0B]', tint: 'bg-[#F59E0B]/10 border-[#F59E0B]/20', targetSection: 'withdrawals' },
      adjustment: { label: 'Adjustment', icon: 'sliders-horizontal', color: 'text-[#F59E0B]', tint: 'bg-[#F59E0B]/10 border-[#F59E0B]/20', targetSection: 'overview' },
      grant: { label: grantLabel, icon: 'award', color: 'text-[#3B82F6]', tint: 'bg-[#3B82F6]/10 border-[#3B82F6]/20', targetSection: 'grants' },
      low_stock: { label: 'Inventory', icon: 'book-open', color: 'text-[#F59E0B]', tint: 'bg-[#F59E0B]/10 border-[#F59E0B]/20', targetSection: 'overview' },
      matured: { label: `Matured ${bookletLabel.toLowerCase()}`, icon: 'check-circle-2', color: 'text-[#22C55E]', tint: 'bg-[#22C55E]/10 border-[#22C55E]/20', targetSection: 'overview' },
      general: { label: 'Update', icon: 'info', color: 'text-[#3B82F6]', tint: 'bg-[#3B82F6]/10 border-[#3B82F6]/20', targetSection: 'overview' }
    };

    const getVisual = (category = '') => CATEGORY_META[String(category || '').toLowerCase()] || CATEGORY_META.general;

    const filterState = {
      read: '',
      category: '',
      search: '',
      fromDate: '',
      toDate: ''
    };

    const summaryHost = document.createElement('div');
    const filterCard = document.createElement('section');
    filterCard.className = 'card p-4';
    const feedHost = document.createElement('div');

    wrap.append(summaryHost, filterCard, feedHost);

    function renderSummaryStrip() {
      const total = state.notifications.length;
      const unreadCount = state.notifications.filter((n) => !n.read).length;
      const milestoneCount = state.notifications.filter((n) => ['matured', 'withdrawal', 'grant'].includes(n.category)).length;

      const grid = document.createElement('div');
      grid.className = 'grid grid-cols-1 sm:grid-cols-3 gap-4';
      grid.append(
        renderStatCard({
          label: 'Total notifications',
          value: total,
          subtext: 'Activity & account alerts',
          icon: 'bell'
        }),
        renderStatCard({
          label: 'Unread',
          value: unreadCount,
          subtext: unreadCount > 0 ? 'Requires your attention' : 'All caught up',
          icon: 'info'
        }),
        renderStatCard({
          label: `${savingsLabel} & requests`,
          value: milestoneCount,
          subtext: 'Maturity, withdrawals & grants',
          icon: 'award'
        })
      );
      summaryHost.replaceChildren(grid);
    }

    // Filter Toolbar
    const barRow = document.createElement('div');
    barRow.className = 'flex flex-wrap items-center justify-between gap-3';

    const segGroup = document.createElement('div');
    segGroup.className = 'bg-surface-muted p-1 rounded-lg border border-border inline-flex items-center gap-1';
    segGroup.setAttribute('role', 'tablist');
    segGroup.setAttribute('aria-label', 'Filter by read status');

    const segButtons = [];
    const syncSegmentStyles = () => {
      for (const btn of segButtons) {
        const active = btn.dataset.value === filterState.read;
        btn.setAttribute('aria-selected', String(active));
        btn.className = [
          'px-3 h-7 rounded-md text-[13px] transition-colors cursor-pointer',
          active
            ? 'bg-surface text-text font-medium border border-border'
            : 'text-text-muted hover:text-text border border-transparent'
        ].join(' ');
      }
    };

    for (const opt of [
      { value: '', label: 'All' },
      { value: 'unread', label: 'Unread' },
      { value: 'read', label: 'Read' }
    ]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'tab';
      btn.dataset.value = opt.value;
      btn.textContent = opt.label;
      btn.addEventListener('click', () => {
        if (filterState.read === opt.value) return;
        filterState.read = opt.value;
        syncSegmentStyles();
        renderFeed();
      });
      segButtons.push(btn);
      segGroup.appendChild(btn);
    }
    syncSegmentStyles();

    const controls = document.createElement('div');
    controls.className = 'flex flex-wrap items-center gap-2 flex-1 justify-end';

    let searchTimer = null;
    const searchWrap = document.createElement('div');
    searchWrap.className = 'relative flex-1 min-w-[170px] sm:max-w-[220px]';
    const searchIcon = renderIcon('search', {
      size: 15,
      className: 'text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none'
    });
    const searchIn = document.createElement('input');
    searchIn.type = 'search';
    searchIn.className = 'input pl-8';
    searchIn.placeholder = 'Search notifications...';
    searchIn.setAttribute('aria-label', 'Search notifications');
    searchIn.addEventListener('input', () => {
      filterState.search = searchIn.value;
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        syncClearBtn();
        renderFeed();
      }, 150);
    });
    searchWrap.append(searchIcon, searchIn);

    const presentCategories = Array.from(new Set(state.notifications.map((n) => n.category).filter(Boolean)));
    const catSelect = renderSelect({
      value: filterState.category,
      placeholder: 'All categories',
      options: presentCategories.map((c) => ({ value: c, label: getVisual(c).label })),
      onChange: (val) => {
        filterState.category = val;
        syncClearBtn();
        renderFeed();
      }
    });
    catSelect.classList.add('w-auto', 'min-w-[150px]');

    const dateWrap = document.createElement('div');
    dateWrap.className = 'flex items-center gap-1.5';

    const fromInput = renderDateInput({
      value: filterState.fromDate,
      onChange: (val) => {
        filterState.fromDate = val;
        syncClearBtn();
        renderFeed();
      }
    });
    fromInput.classList.add('w-[132px]');
    fromInput.setAttribute('aria-label', 'From date');

    const sep = document.createElement('span');
    sep.className = 'text-[12px] text-text-muted';
    sep.textContent = 'to';

    const toInput = renderDateInput({
      value: filterState.toDate,
      onChange: (val) => {
        filterState.toDate = val;
        syncClearBtn();
        renderFeed();
      }
    });
    toInput.classList.add('w-[132px]');
    toInput.setAttribute('aria-label', 'To date');

    const clearBtn = renderButton({
      label: 'Clear',
      variant: 'ghost',
      size: 'sm',
      icon: 'x',
      onClick: () => {
        filterState.search = '';
        filterState.category = '';
        filterState.fromDate = '';
        filterState.toDate = '';
        searchIn.value = '';
        catSelect.value = '';
        fromInput.value = '';
        toInput.value = '';
        syncClearBtn();
        renderFeed();
      }
    });

    const syncClearBtn = () => {
      const hasAny = Boolean(filterState.search || filterState.category || filterState.fromDate || filterState.toDate);
      clearBtn.classList.toggle('hidden', !hasAny);
    };
    syncClearBtn();

    const markAllBtn = renderButton({
      label: 'Mark all read',
      variant: 'secondary',
      size: 'sm',
      icon: 'check',
      onClick: async () => {
        try {
          await notificationsService.markAllRead();
          for (const item of state.notifications) item.read = true;
          toast.success('All notifications marked as read');
          renderSummaryStrip();
          renderFeed();
        } catch (err) {
          toast.error(err?.message || 'Unable to update notifications.');
        }
      }
    });

    dateWrap.append(fromInput, sep, toInput, clearBtn);
    controls.append(searchWrap, catSelect, dateWrap, markAllBtn);
    barRow.append(segGroup, controls);
    filterCard.appendChild(barRow);

    function renderFeed() {
      const q = filterState.search.trim().toLowerCase();
      const filtered = state.notifications.filter((n) => {
        if (filterState.read === 'unread' && n.read) return false;
        if (filterState.read === 'read' && !n.read) return false;
        if (filterState.category && n.category !== filterState.category) return false;
        if (q && !`${n.title || ''} ${n.message || ''}`.toLowerCase().includes(q)) return false;
        if (filterState.fromDate || filterState.toDate) {
          const d = String(n.createdAt || '').slice(0, 10);
          if (filterState.fromDate && d < filterState.fromDate) return false;
          if (filterState.toDate && d > filterState.toDate) return false;
        }
        return true;
      });

      if (filtered.length === 0) {
        feedHost.replaceChildren(renderEmptyState({
          title: 'No matching notifications',
          message: state.notifications.length === 0
            ? 'No notifications at this time.'
            : 'Adjust your search or filters to view other notifications.'
        }));
        return;
      }

      const card = document.createElement('section');
      card.className = 'card p-0 divide-y divide-border overflow-hidden';

      for (const n of filtered) {
        const vis = getVisual(n.category);
        const row = document.createElement('div');
        row.className = `px-4 py-3.5 flex items-start justify-between gap-3 cursor-pointer hover:bg-surface-muted/50 transition-colors ${
          n.read ? 'opacity-80' : ''
        }`;

        const left = document.createElement('div');
        left.className = 'flex items-start gap-3 min-w-0 flex-1';

        const iconBox = document.createElement('div');
        iconBox.className = `w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${vis.tint}`;
        iconBox.appendChild(renderIcon(vis.icon, { size: 16, className: vis.color }));

        const body = document.createElement('div');
        body.className = 'min-w-0 flex-1 space-y-1';

        const topMeta = document.createElement('div');
        topMeta.className = 'flex items-center gap-2 flex-wrap';
        topMeta.innerHTML = `
          ${!n.read ? '<span class="w-2 h-2 rounded-full bg-accent shrink-0" aria-hidden="true"></span>' : ''}
          <span class="text-[13.5px] ${n.read ? 'font-medium text-text' : 'font-semibold text-text'}">${escapeHtml(n.title)}</span>
          <span class="text-[11.5px] font-medium text-text-muted">${escapeHtml(vis.label)}</span>
        `;

        const msg = document.createElement('p');
        msg.className = 'text-[12.5px] text-text-muted leading-relaxed';
        msg.textContent = n.message || '';

        const time = document.createElement('div');
        time.className = 'text-[11px] text-text-muted';
        time.textContent = formatRelativeTime(n.createdAt);

        body.append(topMeta, msg, time);
        left.append(iconBox, body);

        const rightActions = document.createElement('div');
        rightActions.className = 'shrink-0 pt-0.5';
        rightActions.addEventListener('click', (e) => e.stopPropagation());
        rightActions.appendChild(renderButton({
          label: n.read ? 'Mark unread' : 'Mark read',
          variant: 'ghost',
          size: 'sm',
          onClick: async () => {
            try {
              if (n.read) {
                await notificationsService.markUnread(n.id);
                n.read = false;
                toast.info('Marked as unread');
              } else {
                await notificationsService.markRead(n.id);
                n.read = true;
                toast.success('Marked as read');
              }
              renderSummaryStrip();
              renderFeed();
            } catch (err) {
              toast.error(err?.message || 'Unable to update notification.');
            }
          }
        }));

        row.append(left, rightActions);
        row.addEventListener('click', async () => {
          if (!n.read) {
            try {
              await notificationsService.markRead(n.id);
              n.read = true;
            } catch {
              // Proceed navigating
            }
          }
          selectSection(vis.targetSection);
        });

        card.appendChild(row);
      }

      feedHost.replaceChildren(card);
    }

    renderSummaryStrip();
    renderFeed();
    return wrap;
  }

  function buildProfileTab() {
    const wrap = document.createElement('div');
    wrap.className = 'grid grid-cols-1 lg:grid-cols-2 gap-4 items-start';
    const cus = state.summary.customer;
    const agt = state.assignedAgent;
    const maskedBvn = cus.bvnNin ? `•••••••${String(cus.bvnNin).slice(-4)}` : '—';

    const detailsCard = document.createElement('section');
    detailsCard.className = 'card p-4 space-y-3';
    detailsCard.innerHTML = `
      <div class="flex items-baseline justify-between gap-2">
        <div class="text-[14px] font-semibold text-text">Personal details</div>
        <span class="text-[11px] text-text-muted">Protected fields (contact your ${escapeHtml(t('agent', { lower: true }) || 'agent')} to update)</span>
      </div>
    `;
    detailsCard.appendChild(renderKvList({
      items: [
        { label: 'Full name', value: cus.name },
        { label: 'Phone number', value: formatPhone(cus.phone) },
        { label: 'Address', value: cus.address || '—' },
        { label: 'ID document', value: cus.idType ? `${cus.idType}${cus.idNumber ? ` (${cus.idNumber})` : ''}` : '—' },
        { label: 'BVN / NIN', value: maskedBvn },
        { label: 'Account status', value: cus.status === 'active' ? 'Active' : 'Inactive' }
      ]
    }));

    const kinCard = document.createElement('section');
    kinCard.className = 'card p-4 space-y-3';
    kinCard.innerHTML = '<div class="text-[14px] font-semibold text-text">Next of kin</div>';
    kinCard.appendChild(renderKvList({
      items: [
        { label: 'Name', value: cus.nextOfKin?.name || '—' },
        { label: 'Phone', value: cus.nextOfKin?.phone ? formatPhone(cus.nextOfKin.phone) : '—' },
        { label: 'Relationship', value: cus.nextOfKin?.relationship || '—' }
      ]
    }));

    const agentCard = document.createElement('section');
    agentCard.className = 'card p-4 space-y-3';
    agentCard.innerHTML = `<div class="text-[14px] font-semibold text-text">Assigned ${escapeHtml(t('agent', { lower: true }) || 'agent')} contact</div>`;
    if (agt) {
      const phoneLink = document.createElement('a');
      phoneLink.href = `tel:${agt.phone}`;
      phoneLink.className = 'text-accent hover:underline';
      phoneLink.textContent = formatPhone(agt.phone);
      agentCard.appendChild(renderKvList({
        items: [
          { label: 'Name', value: agt.name },
          { label: 'Collection zone', value: agt.zone || '—' },
          { label: 'Phone', value: phoneLink }
        ]
      }));
    } else {
      agentCard.innerHTML += '<p class="text-[13px] text-text-muted">No agent currently assigned.</p>';
    }

    const pinCard = document.createElement('section');
    pinCard.className = 'card p-4 space-y-3';
    pinCard.innerHTML = '<div class="text-[14px] font-semibold text-text">Security &amp; PIN</div>';
    const curPinIn = renderInput({ type: 'password', placeholder: 'Current PIN', attrs: { inputmode: 'numeric', maxlength: '6' } });
    const nextPinIn = renderInput({ type: 'password', placeholder: 'New 4-6 digit PIN', attrs: { inputmode: 'numeric', maxlength: '6' } });
    const errEl = document.createElement('p');
    errEl.className = 'field-error hidden';
    const savePinBtn = renderButton({ label: 'Update PIN', variant: 'primary', size: 'sm', type: 'submit' });
    const pinForm = document.createElement('form');
    pinForm.className = 'space-y-3';
    pinForm.append(
      renderFormField({ label: 'Current PIN', required: true, control: curPinIn }),
      renderFormField({ label: 'New PIN', required: true, control: nextPinIn }),
      errEl,
      savePinBtn
    );
    pinForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      errEl.classList.add('hidden');
      savePinBtn.disabled = true;
      try {
        await authService.changePin({
          entityType: 'customer',
          id: session.userId,
          currentPin: curPinIn.value,
          newPin: nextPinIn.value
        });
        curPinIn.value = '';
        nextPinIn.value = '';
        toast.success('Portal PIN updated');
      } catch (err) {
        errEl.textContent = err?.message || 'Unable to change PIN.';
        errEl.classList.remove('hidden');
      } finally {
        savePinBtn.disabled = false;
      }
    });
    pinCard.appendChild(pinForm);

    wrap.append(detailsCard, kinCard, agentCard, pinCard);
    return wrap;
  }

  function getSectionMeta(showInterest) {
    const showWithdrawals = can('customer_portal.withdrawal.request', session)
      && state.settings.withdrawalRules?.enabledForCustomerPortal !== false;
    const showGrants = can('customer_portal.grant.apply', session)
      && state.settings.grantPolicy?.enabled !== false;

    const sections = [
      {
        id: 'overview',
        title: 'Dashboard',
        subtitle: `Track your ${savingsLabel.toLowerCase()} ${bookletLabel.toLowerCase()}s, maturity progress and projected ${interestLabel.toLowerCase()}`,
        render: () => buildOverviewTab(showInterest)
      }
    ];
    if (showWithdrawals) {
      sections.push({
        id: 'withdrawals',
        title: 'Withdrawals',
        subtitle: `Request payouts and review withdrawal status across your ${bookletLabel.toLowerCase()}s`,
        render: buildWithdrawalsTab
      });
    }
    if (showGrants) {
      sections.push({
        id: 'grants',
        title: `${grantLabel}s`,
        subtitle: `Check eligibility and apply for MonieWay ${grantLabel.toLowerCase()}s`,
        render: buildGrantsTab
      });
    }
    sections.push(
      {
        id: 'alerts',
        title: 'Notifications',
        subtitle: 'Updates on collections, maturity milestones and requests',
        render: buildAlertsTab
      },
      {
        id: 'profile',
        title: 'My Profile',
        subtitle: 'Personal details, next of kin, assigned agent and portal PIN',
        render: buildProfileTab
      }
    );

    return { sections, showWithdrawals, showGrants };
  }

  selectSection = (sectionId, { syncUrl = true } = {}) => {
    if (!state.summary) return;
    const showInterest = can('customer_portal.interest.view', session);
    const { sections } = getSectionMeta(showInterest);
    const found = sections.find((s) => s.id === sectionId) || sections[0];
    activeTabId = found.id;

    if (syncUrl && typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', activeTabId);
      window.history.replaceState({}, '', url);
    }

    shell.setActiveNav(activeTabId);
    shell.setHeader({
      title: found.title,
      subtitle: found.subtitle,
      breadcrumb: [{ label: 'Customer', href: '/customer/index.html' }, { label: found.title }]
    });
    contentEl.replaceChildren(found.render());
  };

  function renderPortal() {
    const showInterest = can('customer_portal.interest.view', session);
    const { sections, showWithdrawals, showGrants } = getSectionMeta(showInterest);
    shell.sidebar.setModules(buildCustomerSidebarModules(session, { showWithdrawals, showGrants }));
    if (!sections.some((tb) => tb.id === activeTabId)) activeTabId = 'overview';
    selectSection(activeTabId, { syncUrl: false });
  }

  try {
    await loadPortalData();
    renderPortal();
  } catch (err) {
    contentEl.replaceChildren(renderErrorState({
      title: 'Unable to load customer portal',
      message: err?.message || 'An unexpected error occurred.',
      onRetry: async () => {
        await loadPortalData();
        renderPortal();
      }
    }));
  }
}

export const initPage = initCustomerPortal;
if (!window.__MW_CUSTOMER_ROUTER__) initCustomerPortal();
