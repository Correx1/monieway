import dayjs from 'dayjs';
import { initAdminShell } from './shell.js';
import {
  createDataTable,
  openDrawer,
  openModal,
  renderButton,
  renderDateInput,
  renderEmptyState,
  renderFormField,
  renderInput,
  renderKvList,
  renderMoneyInput,
  renderStatCard,
  renderTabs,
  renderTextarea
} from '../components/index.js';
import { escapeHtml, formatBookletId, formatDate, formatMoney, formatPhone } from '../core/format.js';
import { can } from '../core/rbac.js';
import { on } from '../core/store.js';
import { toast } from '../core/ui.js';
import { grantsService, settingsService } from '../services/index.js';

const APP_STATUS_LABELS = {
  pending: 'Pending',
  approved: 'Approved',
  declined: 'Declined',
  disbursed: 'Disbursed',
  not_applied: 'Not applied'
};

async function initGrantsPage() {
  const actionsWrap = document.createElement('div');
  actionsWrap.className = 'flex items-center gap-2';

  const editSettingsBtn = renderButton({
    label: 'Edit policy in Settings',
    variant: 'secondary',
    size: 'sm',
    attrs: { 'data-can': 'settings.grants.edit' },
    onClick: () => { window.location.href = '/admin/settings.html?group=grants'; }
  });

  const adjustPoolBtn = renderButton({
    label: 'Adjust pool',
    variant: 'primary',
    size: 'sm',
    attrs: { 'data-can': 'grants.decide' }
  });

  actionsWrap.append(editSettingsBtn, adjustPoolBtn);

  const shell = await initAdminShell({
    pageId: 'grants',
    title: 'Grants',
    subtitle: 'Profit-funded loyalty grants, eligibility and disbursement tracking',
    breadcrumb: [{ label: 'Admin', href: '/admin/dashboard.html' }, { label: 'Grants' }],
    permission: 'grants.view',
    primaryAction: actionsWrap
  });

  if (!shell) return;

  const labels = await settingsService.getGroup('labels');
  const grantLabel = labels.grant || 'Grant';
  const bookletLabel = labels.booklet || 'Booklet';
  const todayStr = dayjs().format('YYYY-MM-DD');

  const topHost = document.createElement('div');
  topHost.className = 'space-y-4';

  let reloadApplications = null;
  let reloadEligible = null;

  async function refreshTopSummary() {
    const [policy, pool] = await Promise.all([
      grantsService.getPolicy(),
      grantsService.getPoolSummary()
    ]);

    const policyCard = document.createElement('section');
    policyCard.className = 'card space-y-3';
    policyCard.innerHTML = `<div class="flex flex-wrap items-center justify-between gap-2"><h2 class="section-title">${escapeHtml(grantLabel)} policy summary</h2><span class="text-[12px] text-text-muted">${policy?.enabled ? 'Active in Settings' : 'Disabled in Settings'}</span></div>`;
    policyCard.appendChild(renderKvList({
      items: [
        { label: 'Funded by', value: `${policy?.profitSharePercent ?? 0}% of company profit` },
        { label: 'Review frequency', value: policy?.reviewFrequency || 'Not configured in Settings' },
        { label: 'Eligibility rule', value: policy?.minContinuousMonths != null ? `${policy.minContinuousMonths}+ months continuous saving` : 'Configured in Settings' },
        { label: 'Policy summary', value: policy?.policySummary || '—' }
      ]
    }));

    const poolGrid = document.createElement('div');
    poolGrid.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4';
    poolGrid.append(
      renderStatCard({
        label: `${grantLabel} pool (${pool.activeCycle?.cycleLabel || 'Current'})`,
        value: formatMoney(pool.poolAmount),
        subtext: 'Set aside for cycle'
      }),
      renderStatCard({
        label: 'Awarded',
        value: formatMoney(pool.awardedAmount),
        subtext: 'Approved + disbursed'
      }),
      renderStatCard({
        label: 'Disbursed',
        value: formatMoney(pool.disbursedAmount),
        subtext: 'Paid out to savers'
      }),
      renderStatCard({
        label: 'Remaining pool',
        value: formatMoney(pool.remainingPool),
        subtext: 'Available to award'
      })
    );

    topHost.replaceChildren(policyCard, poolGrid);
  }

  function refreshAll() {
    refreshTopSummary();
    reloadApplications?.();
    reloadEligible?.();
  }

  async function openAdjustPoolModal() {
    const pool = await grantsService.getPoolSummary();
    const labelInput = renderInput({ value: pool.activeCycle?.cycleLabel || '2026 Cycle 4' });
    const amountMoney = renderMoneyInput({ value: pool.poolAmount });
    const noteInput = renderTextarea({ rows: 2, placeholder: 'Optional note for cycle pool adjustment...' });
    const errEl = document.createElement('p');
    errEl.className = 'field-error hidden';

    const body = document.createElement('div');
    body.className = 'space-y-3';
    body.append(
      renderFormField({ label: 'Cycle label', control: labelInput }),
      renderFormField({ label: 'Set-aside pool amount', required: true, control: amountMoney.element }),
      renderFormField({ label: 'Adjustment note', control: noteInput }),
      errEl
    );

    const saveBtn = renderButton({
      label: 'Save pool',
      variant: 'primary',
      size: 'sm',
      onClick: async () => {
        errEl.classList.add('hidden');
        saveBtn.disabled = true;
        try {
          await grantsService.adjustPool({
            poolAmount: amountMoney.getValue(),
            cycleLabel: labelInput.value,
            note: noteInput.value
          });
          modal.close();
          toast(`${grantLabel} pool updated`);
          refreshAll();
        } catch (err) {
          errEl.textContent = err?.message || 'Unable to update pool.';
          errEl.classList.remove('hidden');
          saveBtn.disabled = false;
        }
      }
    });

    const modal = openModal({
      title: `Adjust ${grantLabel.toLowerCase()} pool`,
      size: 'sm',
      content: body,
      footer: [
        renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
        saveBtn
      ]
    });
  }

  adjustPoolBtn.addEventListener('click', openAdjustPoolModal);

  async function openApplicationDrawer(applicationId) {
    const detail = await grantsService.getApplicationById(applicationId);
    const body = document.createElement('div');
    body.className = 'space-y-5';

    const cusLink = document.createElement('a');
    cusLink.href = `/admin/customers/detail.html?id=${encodeURIComponent(detail.customerId)}`;
    cusLink.className = 'text-accent hover:underline font-medium';
    cusLink.textContent = detail.customer?.name || 'Customer profile';

    body.appendChild(renderKvList({
      items: [
        { label: 'Application ID', value: detail.id },
        { label: 'Status', value: APP_STATUS_LABELS[detail.status] || detail.status },
        { label: 'Customer', value: cusLink },
        { label: 'Phone', value: formatPhone(detail.customer?.phone) },
        { label: 'Agent', value: detail.agentName },
        { label: bookletLabel, value: formatBookletId(detail.bookletId) },
        { label: 'Requested amount', value: formatMoney(detail.requestedAmount), numeric: true },
        ...(detail.approvedAmount ? [{ label: 'Approved amount', value: formatMoney(detail.approvedAmount), numeric: true }] : []),
        { label: 'Stated purpose', value: detail.purpose || '—' },
        ...(detail.notes ? [{ label: 'Applicant notes', value: detail.notes }] : []),
        ...(detail.decisionNote ? [{ label: 'Decision note', value: detail.decisionNote }] : []),
        ...(detail.disbursementReference ? [{ label: 'Disbursement ref', value: detail.disbursementReference }] : []),
        ...(detail.disbursedAt ? [{ label: 'Disbursed on', value: formatDate(detail.disbursedAt) }] : [])
      ]
    }));

    const eligSec = document.createElement('div');
    eligSec.className = 'space-y-2 pt-3 border-t border-border';
    eligSec.innerHTML = '<div class="text-[13px] font-medium text-text">Eligibility snapshot</div>';
    eligSec.appendChild(renderKvList({
      items: [
        { label: 'Currently eligible', value: detail.eligibilitySnapshot.eligible ? 'Yes' : 'No' },
        { label: 'Continuous months', value: `${detail.eligibilitySnapshot.continuousMonths} months` },
        { label: 'Missed working days', value: String(detail.eligibilitySnapshot.missedDays), numeric: true },
        { label: 'Total savings balance', value: formatMoney(detail.eligibilitySnapshot.totalBalance), numeric: true }
      ]
    }));
    body.appendChild(eligSec);

    if (detail.status === 'pending' && can('grants.decide', shell.session)) {
      const decSec = document.createElement('div');
      decSec.className = 'space-y-3 pt-3 border-t border-border';
      decSec.innerHTML = '<div class="text-[13px] font-medium text-text">Founder decision</div>';

      const amtMoney = renderMoneyInput({ value: detail.requestedAmount });
      const noteInput = renderTextarea({ rows: 2, placeholder: 'Decision note (mandatory if declining)...' });
      const errEl = document.createElement('p');
      errEl.className = 'field-error hidden';

      const btnRow = document.createElement('div');
      btnRow.className = 'flex items-center gap-2';

      btnRow.append(
        renderButton({
          label: 'Approve',
          variant: 'primary',
          size: 'sm',
          onClick: async () => {
            errEl.classList.add('hidden');
            try {
              await grantsService.decideApplication(detail.id, {
                decision: 'approved',
                approvedAmount: amtMoney.getValue(),
                decisionNote: noteInput.value
              });
              drawer.close();
              toast(`${grantLabel} application approved`);
              refreshAll();
            } catch (err) {
              errEl.textContent = err?.message || 'Unable to approve application.';
              errEl.classList.remove('hidden');
            }
          }
        }),
        renderButton({
          label: 'Decline',
          variant: 'danger',
          size: 'sm',
          onClick: async () => {
            errEl.classList.add('hidden');
            try {
              await grantsService.decideApplication(detail.id, {
                decision: 'declined',
                decisionNote: noteInput.value
              });
              drawer.close();
              toast(`${grantLabel} application declined`);
              refreshAll();
            } catch (err) {
              errEl.textContent = err?.message || 'Unable to decline application.';
              errEl.classList.remove('hidden');
            }
          }
        })
      );

      decSec.append(
        renderFormField({ label: 'Approved amount', control: amtMoney.element }),
        renderFormField({ label: 'Decision note', control: noteInput }),
        errEl,
        btnRow
      );
      body.appendChild(decSec);
    }

    if (detail.status === 'approved' && can('grants.disburse', shell.session)) {
      const disbSec = document.createElement('div');
      disbSec.className = 'space-y-3 pt-3 border-t border-border';
      disbSec.innerHTML = '<div class="text-[13px] font-medium text-text">Disbursement record</div>';

      const dateInput = renderDateInput({ value: todayStr, max: todayStr });
      const refInput = renderInput({ placeholder: 'e.g. GRN-TRF-2026-014' });
      const errEl = document.createElement('p');
      errEl.className = 'field-error hidden';

      const disbBtn = renderButton({
        label: 'Mark disbursed',
        variant: 'primary',
        size: 'sm',
        onClick: async () => {
          errEl.classList.add('hidden');
          try {
            await grantsService.recordDisbursement(detail.id, {
              disbursementDate: dateInput.value || todayStr,
              reference: refInput.value
            });
            drawer.close();
            toast(`${grantLabel} marked as disbursed`);
            refreshAll();
          } catch (err) {
            errEl.textContent = err?.message || 'Unable to record disbursement.';
            errEl.classList.remove('hidden');
          }
        }
      });

      disbSec.append(
        renderFormField({ label: 'Disbursement date', control: dateInput }),
        renderFormField({ label: 'Payment reference', required: true, control: refInput }),
        errEl,
        disbBtn
      );
      body.appendChild(disbSec);
    }

    const drawer = openDrawer({
      title: `${grantLabel} application ${detail.id}`,
      subtitle: detail.customer?.name || 'Applicant',
      content: body,
      footer: renderButton({ label: 'Close', variant: 'secondary', size: 'sm', onClick: () => drawer.close() })
    });
  }

  function buildApplicationsTab() {
    const tableApi = createDataTable({
      pageSize: 15,
      searchPlaceholder: 'Search customer, purpose or application ID...',
      filters: [
        {
          key: 'status',
          label: 'Status',
          options: [
            { value: 'pending', label: 'Pending' },
            { value: 'approved', label: 'Approved' },
            { value: 'declined', label: 'Declined' },
            { value: 'disbursed', label: 'Disbursed' }
          ]
        }
      ],
      columns: [
        { key: 'createdAt', label: 'Applied', type: 'date', sortable: true },
        { key: 'customerName', label: 'Customer', sortable: true },
        { key: 'bookletId', label: bookletLabel, render: (v) => formatBookletId(v) },
        { key: 'continuousMonths', label: 'Streak', render: (v) => `${v} mo` },
        { key: 'requestedAmount', label: 'Requested', type: 'money', sortable: true },
        { key: 'approvedAmount', label: 'Approved', type: 'money', sortable: true },
        { key: 'purpose', label: 'Purpose' },
        { key: 'status', label: 'Status', sortable: true, render: (v) => APP_STATUS_LABELS[v] || v }
      ],
      can: (perm) => can(perm, shell.session),
      rowActions: [
        {
          label: 'Review application',
          permission: 'grants.view',
          onClick: (row) => openApplicationDrawer(row.id)
        }
      ],
      onRowClick: (row) => openApplicationDrawer(row.id),
      exportFilename: 'monieway-grant-applications.csv',
      emptyMessage: `No ${grantLabel.toLowerCase()} applications found.`,
      fetchData: (q) => grantsService.listApplications(q)
    });

    reloadApplications = () => tableApi.reload();
    return tableApi.element;
  }

  function buildEligibleTab() {
    const wrap = document.createElement('div');
    wrap.className = 'space-y-3';

    const searchInput = renderInput({ placeholder: 'Filter eligible customers by name, phone or agent...' });
    searchInput.classList.add('max-w-sm');
    const host = document.createElement('div');

    let cachedRows = [];

    const renderTable = () => {
      const q = searchInput.value.trim().toLowerCase();
      const rows = q
        ? cachedRows.filter((r) =>
            r.customerName.toLowerCase().includes(q) ||
            r.phone.toLowerCase().includes(q) ||
            r.agentName.toLowerCase().includes(q)
          )
        : cachedRows;

      if (rows.length === 0) {
        host.replaceChildren(renderEmptyState({ message: 'No eligible customers match your filter.' }));
        return;
      }

      const card = document.createElement('div');
      card.className = 'card p-0 overflow-x-auto';
      card.innerHTML = `
        <table class="table">
          <thead>
            <tr>
              <th>Customer</th>
              <th>Phone</th>
              <th>Agent</th>
              <th class="num">Months saved</th>
              <th class="num">Balance</th>
              <th class="num">Missed days</th>
              <th>${escapeHtml(bookletLabel)}s</th>
              <th>Application</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((r) => `
              <tr>
                <td><a href="/admin/customers/detail.html?id=${encodeURIComponent(r.customerId)}" class="font-medium text-accent hover:underline">${escapeHtml(r.customerName)}</a></td>
                <td>${escapeHtml(formatPhone(r.phone))}</td>
                <td>${escapeHtml(r.agentName)}</td>
                <td class="num">${r.continuousMonths}</td>
                <td class="num font-medium">${escapeHtml(formatMoney(r.totalBalance))}</td>
                <td class="num">${r.missedDays}</td>
                <td class="tabular-nums text-[12px]">${escapeHtml(r.qualifyingBookletIds.map(formatBookletId).join(', '))}</td>
                <td>${escapeHtml(APP_STATUS_LABELS[r.applicationStatus] || r.applicationStatus)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
      host.replaceChildren(card);
    };

    const loadEligible = async () => {
      cachedRows = await grantsService.listEligibleCustomers();
      renderTable();
    };

    searchInput.addEventListener('input', renderTable);
    reloadEligible = loadEligible;

    wrap.append(searchInput, host);
    loadEligible();
    return wrap;
  }

  await refreshTopSummary();

  const tabs = renderTabs({
    can: (perm) => can(perm, shell.session),
    items: [
      { id: 'applications', label: 'Applications', content: buildApplicationsTab },
      { id: 'eligible', label: 'Eligible customers', content: buildEligibleTab }
    ]
  });

  shell.contentEl.append(topHost, tabs);
  shell.refreshPermissions();

  on('grants:updated', refreshAll);
}

export const initPage = initGrantsPage;
if (!window.__MW_ADMIN_ROUTER__) initGrantsPage();
