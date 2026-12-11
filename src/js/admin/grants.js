import dayjs from 'dayjs';
import { initAdminShell, navigateAdmin } from './shell.js';
import {
  createDataTable,
  openModal,
  renderButton,
  renderDateInput,
  renderEmptyState,
  renderFormField,
  renderIcon,
  renderInput,
  renderKvList,
  renderMoneyInput,
  renderSelect,
  renderStatCard,
  renderStepper,
  renderSwitch,
  renderTabs,
  renderTextarea
} from '../components/index.js';
import { escapeHtml, formatBookletId, formatDate, formatDateTime, formatMoney, formatPhone } from '../core/format.js';
import { can } from '../core/rbac.js';
import { on } from '../core/store.js';
import { toast } from '../core/ui.js';
import {
  GRANT_CATEGORIES,
  GRANT_PAYOUT_CHANNELS,
  GRANT_STAGE_META,
  GRANT_STAGE_ORDER,
  grantsService,
  settingsService
} from '../services/index.js';

function stageBadgeTone(status) {
  if (status === 'approved' || status === 'disbursed') return 'mw-badge-success';
  if (status === 'declined') return 'mw-badge-danger';
  if (status === 'screening' || status === 'committee_review') return 'mw-badge-info';
  if (status === 'not_applied') return 'mw-badge-neutral';
  return 'mw-badge-warning';
}

function makeBadge(label, tone = 'mw-badge-neutral') {
  const span = document.createElement('span');
  span.className = `mw-badge ${tone}`;
  span.textContent = label;
  return span;
}

function scoreBadgeTone(total) {
  if (total >= 75) return 'mw-badge-success';
  if (total >= 50) return 'mw-badge-warning';
  return 'mw-badge-danger';
}

function channelLabel(value) {
  return GRANT_PAYOUT_CHANNELS.find((c) => c.value === value)?.label || value || 'Bank transfer';
}

async function renderGrantReviewPage(applicationId) {
  const backBtn = renderButton({
    label: 'Back to grants',
    variant: 'secondary',
    size: 'sm',
    icon: 'chevron-left',
    onClick: () => navigateAdmin('/admin/grants.html')
  });

  const displayId = String(applicationId || '').toUpperCase();
  const shell = await initAdminShell({
    pageId: 'grants',
    title: `Grant application ${displayId}`,
    subtitle: 'Multi-stage underwriting, field verification, committee scoring & disbursement',
    breadcrumb: [
      { label: 'Admin', href: '/admin/dashboard.html' },
      { label: 'Grants', href: '/admin/grants.html' },
      { label: displayId }
    ],
    permission: 'grants.view',
    primaryAction: backBtn
  });

  if (!shell) return;

  const [labels, policy] = await Promise.all([
    settingsService.getGroup('labels'),
    grantsService.getPolicy()
  ]);
  const grantLabel = labels.grant || 'Grant';
  const todayStr = dayjs().format('YYYY-MM-DD');

  const pageRoot = document.createElement('div');
  pageRoot.className = 'space-y-6';
  shell.contentEl.replaceChildren(pageRoot);

  async function renderWorkbench() {
    let detail;
    try {
      detail = await grantsService.getApplicationById(applicationId);
    } catch (err) {
      const errCard = document.createElement('section');
      errCard.className = 'card p-6 space-y-3';
      errCard.innerHTML = `<div class="text-[14px] font-semibold text-danger">Unable to load grant application</div><p class="text-[13px] text-text-muted">${escapeHtml(err?.message || 'Record not found.')}</p>`;
      errCard.appendChild(renderButton({
        label: 'Return to grants',
        variant: 'secondary',
        size: 'sm',
        icon: 'chevron-left',
        onClick: () => navigateAdmin('/admin/grants.html')
      }));
      pageRoot.replaceChildren(errCard);
      return;
    }

    const minReq = Number(policy?.minContinuousMonths ?? 6);
    const canDecide = can('grants.decide', shell.session);
    const canDisburse = can('grants.disburse', shell.session);
    const remainingPool = Number(detail.poolSnapshot?.remainingPool ?? 0);

    pageRoot.innerHTML = '';

    // 1. Top Identity & 5-Stage Lifecycle Card
    const heroCard = document.createElement('section');
    heroCard.className = 'card p-5 space-y-4';

    const topRow = document.createElement('div');
    topRow.className = 'flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-border';

    const idLeft = document.createElement('div');
    idLeft.className = 'space-y-1';
    const cusRow = document.createElement('div');
    cusRow.className = 'flex flex-wrap items-center gap-2.5';
    const cusLink = document.createElement('a');
    cusLink.href = `/admin/customers/detail.html?id=${encodeURIComponent(detail.customerId)}`;
    cusLink.className = 'text-[17px] font-semibold text-accent hover:underline';
    cusLink.textContent = detail.customer?.name || 'Customer profile';
    cusRow.append(cusLink, makeBadge(detail.category || 'Business expansion', 'mw-badge-info'));

    const metaSub = document.createElement('div');
    metaSub.className = 'text-[13px] text-text-muted tabular-nums';
    metaSub.textContent = `${detail.id.toUpperCase()} · Booklet ${formatBookletId(detail.bookletId)} · Submitted ${formatDate(detail.createdAt)} · Requested ${formatMoney(detail.requestedAmount)}`;
    idLeft.append(cusRow, metaSub);

    const idRight = document.createElement('div');
    idRight.className = 'flex flex-wrap items-center gap-2';
    if (detail.scorecard) {
      idRight.appendChild(makeBadge(`Score ${detail.scorecard.total}/100 · ${detail.scorecard.riskBand}`, scoreBadgeTone(detail.scorecard.total)));
    }
    idRight.appendChild(makeBadge(GRANT_STAGE_META[detail.status]?.label || detail.status, stageBadgeTone(detail.status)));
    topRow.append(idLeft, idRight);
    heroCard.appendChild(topRow);

    if (detail.status === 'declined') {
      const declBanner = document.createElement('div');
      declBanner.className = 'p-3.5 border border-danger/40 rounded-[var(--radius)] bg-surface-muted/40 text-[13px] text-danger flex items-start gap-2.5';
      declBanner.appendChild(renderIcon('alert-circle', { size: 17, className: 'mt-0.5 shrink-0' }));
      const msg = document.createElement('div');
      msg.innerHTML = `<div class="font-semibold">Application declined</div><div class="text-text-muted text-[12.5px] mt-0.5">${escapeHtml(detail.decisionNote || 'Deferred by reviewer.')}</div>`;
      declBanner.appendChild(msg);
      heroCard.appendChild(declBanner);
    } else {
      const currentIdx = GRANT_STAGE_META[detail.status]?.stepIndex ?? 0;
      const stepWrap = document.createElement('div');
      stepWrap.className = 'pt-1';
      stepWrap.appendChild(renderStepper({
        currentIndex: detail.status === 'disbursed' ? 5 : currentIdx,
        steps: GRANT_STAGE_ORDER.map((k) => ({ label: GRANT_STAGE_META[k].label }))
      }));
      heroCard.appendChild(stepWrap);
    }
    pageRoot.appendChild(heroCard);

    // 2. Main Two-Column Executive Grid
    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-1 xl:grid-cols-[1.55fr_1fr] gap-6 items-start';

    const leftCol = document.createElement('div');
    leftCol.className = 'space-y-6';

    const rightCol = document.createElement('div');
    rightCol.className = 'space-y-6 xl:sticky xl:top-6';

    // 2A. Active Stage Action Workbench
    if (detail.status === 'pending' && canDecide) {
      const sec = document.createElement('section');
      sec.className = 'card p-5 space-y-4';
      sec.innerHTML = `
        <div class="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-border">
          <div>
            <h2 class="section-title">Stage 1: Intake & initial screening</h2>
            <p class="text-[12.5px] text-text-muted mt-0.5">Verify proposal completeness and queue for field & document verification.</p>
          </div>
          <span class="mw-badge mw-badge-warning">Action required</span>
        </div>
      `;
      const noteIn = renderTextarea({ rows: 3, placeholder: 'Intake screening note or specific questions for field verification...' });
      const errEl = document.createElement('p');
      errEl.className = 'field-error hidden';

      const btnRow = document.createElement('div');
      btnRow.className = 'flex flex-wrap items-center gap-2 pt-2 border-t border-border';
      btnRow.append(
        renderButton({
          label: 'Advance to verification',
          variant: 'primary',
          size: 'sm',
          icon: 'arrow-right',
          onClick: async () => {
            errEl.classList.add('hidden');
            try {
              await grantsService.advanceStage(detail.id, {
                targetStage: 'screening',
                note: noteIn.value
              });
              toast.success('Moved to verification stage');
              await renderWorkbench();
            } catch (err) {
              errEl.textContent = err?.message || 'Unable to advance stage.';
              errEl.classList.remove('hidden');
            }
          }
        }),
        renderButton({
          label: 'Decline application',
          variant: 'danger',
          size: 'sm',
          icon: 'x',
          onClick: async () => {
            errEl.classList.add('hidden');
            try {
              await grantsService.decideApplication(detail.id, {
                decision: 'declined',
                decisionNote: noteIn.value
              });
              toast.info(`${grantLabel} application declined`);
              await renderWorkbench();
            } catch (err) {
              errEl.textContent = err?.message || 'Enter a decline reason above.';
              errEl.classList.remove('hidden');
            }
          }
        })
      );

      sec.append(renderFormField({ label: 'Screening note', control: noteIn }), errEl, btnRow);
      leftCol.appendChild(sec);
    } else if (detail.status === 'screening' && canDecide) {
      const sec = document.createElement('section');
      sec.className = 'card p-5 space-y-4';
      sec.innerHTML = `
        <div class="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-border">
          <div>
            <h2 class="section-title">Stage 2: Field & document verification</h2>
            <p class="text-[12.5px] text-text-muted mt-0.5">Complete all 4 due-diligence checks before forwarding to Committee appraisal.</p>
          </div>
          <span class="mw-badge mw-badge-info">Verification</span>
        </div>
      `;

      const verState = { ...(detail.verification || {}) };
      const checkList = document.createElement('div');
      checkList.className = 'space-y-2.5';

      const checks = [
        {
          key: 'continuityVerified',
          label: 'Booklet continuity & ledger streak verified',
          hint: 'Confirmed uninterrupted daily contribution cadence against Continuity Rules.'
        },
        {
          key: 'businessVerified',
          label: 'Operating shop / business activity sighted in field',
          hint: 'Physical trade premises or workshop confirmed active during agent inspection.'
        },
        {
          key: 'identityVerified',
          label: 'Customer identity & payout account details verified',
          hint: 'Matched customer profile, phone record, and designated bank/branch instructions.'
        },
        {
          key: 'budgetVerified',
          label: 'Itemised budget line items & vendor quotes reasonable',
          hint: 'Unit prices and procurement quantities align with local market rates.'
        },
        {
          key: 'agentEndorsed',
          label: `Endorsed by supervising agent (${detail.agentName})`,
          hint: 'Optional field endorsement from assigned relationship officer.'
        }
      ];

      for (const item of checks) {
        const rowCard = document.createElement('div');
        rowCard.className = 'p-3.5 rounded-[var(--radius)] border border-border bg-surface-muted/30';
        rowCard.appendChild(renderSwitch({
          label: item.label,
          hint: item.hint,
          checked: Boolean(verState[item.key]),
          onChange: (checked) => { verState[item.key] = checked; }
        }));
        checkList.appendChild(rowCard);
      }

      const noteIn = renderTextarea({
        rows: 3,
        value: verState.notes || '',
        placeholder: 'Field inspection findings, vendor confirmation, or decline reason...'
      });
      const errEl = document.createElement('p');
      errEl.className = 'field-error hidden';

      const btnRow = document.createElement('div');
      btnRow.className = 'flex flex-wrap items-center gap-2 pt-2 border-t border-border';
      btnRow.append(
        renderButton({
          label: 'Send to committee review',
          variant: 'primary',
          size: 'sm',
          icon: 'arrow-right',
          onClick: async () => {
            errEl.classList.add('hidden');
            try {
              await grantsService.advanceStage(detail.id, {
                targetStage: 'committee_review',
                note: noteIn.value,
                verification: { ...verState, notes: noteIn.value }
              });
              toast.success('Forwarded to committee review');
              await renderWorkbench();
            } catch (err) {
              errEl.textContent = err?.message || 'Unable to forward.';
              errEl.classList.remove('hidden');
            }
          }
        }),
        renderButton({
          label: 'Return to submitted',
          variant: 'secondary',
          size: 'sm',
          icon: 'chevron-left',
          onClick: async () => {
            await grantsService.advanceStage(detail.id, {
              targetStage: 'pending',
              note: noteIn.value || 'Returned for additional applicant details',
              verification: { ...verState, notes: noteIn.value }
            });
            toast.info('Returned to submitted stage');
            await renderWorkbench();
          }
        }),
        renderButton({
          label: 'Decline',
          variant: 'danger',
          size: 'sm',
          icon: 'x',
          onClick: async () => {
            errEl.classList.add('hidden');
            try {
              await grantsService.decideApplication(detail.id, {
                decision: 'declined',
                decisionNote: noteIn.value
              });
              toast.info(`${grantLabel} application declined`);
              await renderWorkbench();
            } catch (err) {
              errEl.textContent = err?.message || 'Enter a decline reason above.';
              errEl.classList.remove('hidden');
            }
          }
        })
      );

      sec.append(checkList, renderFormField({ label: 'Verification findings', control: noteIn }), errEl, btnRow);
      leftCol.appendChild(sec);
    } else if (detail.status === 'committee_review' && canDecide) {
      const sec = document.createElement('section');
      sec.className = 'card p-5 space-y-4';

      const existingScore = detail.scorecard || {
        consistency: 30,
        tenureVolume: 20,
        viabilityImpact: 20,
        endorsement: 12,
        recommendedAmount: detail.requestedAmount,
        notes: ''
      };
      const scoreDraft = { ...existingScore };

      const headerRow = document.createElement('div');
      headerRow.className = 'flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-border';
      const titleBlock = document.createElement('div');
      titleBlock.innerHTML = `
        <h2 class="section-title">Stage 3: Technical appraisal & scorecard</h2>
        <p class="text-[12.5px] text-text-muted mt-0.5">Score proposal criteria (100 pts) and approve grant tranche against remaining pool.</p>
      `;
      const liveScoreBadge = document.createElement('div');
      headerRow.append(titleBlock, liveScoreBadge);

      const criteriaGrid = document.createElement('div');
      criteriaGrid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-[var(--radius)] bg-surface-muted/40 border border-border';

      const criteria = [
        { key: 'consistency', label: 'Saving consistency', max: 35 },
        { key: 'tenureVolume', label: 'Tenure & balance volume', max: 25 },
        { key: 'viabilityImpact', label: 'Proposal viability & impact', max: 25 },
        { key: 'endorsement', label: 'Field verification & endorsement', max: 15 }
      ];

      const updateLiveScore = () => {
        const total = criteria.reduce((s, c) => s + Math.min(c.max, Math.max(0, Number(scoreDraft[c.key] || 0))), 0);
        const band = total >= 75 ? 'Strong' : total >= 50 ? 'Moderate' : 'Weak';
        liveScoreBadge.replaceChildren(makeBadge(`Total ${total}/100 · ${band}`, scoreBadgeTone(total)));
      };
      updateLiveScore();

      for (const c of criteria) {
        const inp = renderInput({
          type: 'number',
          value: String(scoreDraft[c.key] ?? c.max),
          attrs: { min: '0', max: String(c.max), step: '1' },
          onInput: (val) => {
            scoreDraft[c.key] = Math.min(c.max, Math.max(0, Number(val || 0)));
            updateLiveScore();
          }
        });
        criteriaGrid.appendChild(renderFormField({ label: `${c.label} (max ${c.max})`, control: inp }));
      }

      const poolHint = document.createElement('div');
      poolHint.className = 'text-[12px] text-text-muted tabular-nums';
      const amtMoney = renderMoneyInput({
        value: scoreDraft.recommendedAmount || detail.requestedAmount,
        onChange: (val) => {
          const num = Number(val || 0);
          const pct = remainingPool > 0 ? Math.round((num / remainingPool) * 100) : 100;
          poolHint.textContent = `Uses ${pct}% of remaining pool (${formatMoney(remainingPool)} available)`;
        }
      });
      const initAmt = Number(amtMoney.getValue() || detail.requestedAmount || 0);
      const initPct = remainingPool > 0 ? Math.round((initAmt / remainingPool) * 100) : 100;
      poolHint.textContent = `Uses ${initPct}% of remaining pool (${formatMoney(remainingPool)} available)`;

      const amtWrap = document.createElement('div');
      amtWrap.className = 'space-y-1.5';
      amtWrap.append(renderFormField({ label: 'Approved grant amount', required: true, control: amtMoney.element }), poolHint);

      const noteIn = renderTextarea({
        rows: 3,
        value: scoreDraft.notes || '',
        placeholder: 'Committee appraisal rationale or conditions...'
      });

      const errEl = document.createElement('p');
      errEl.className = 'field-error hidden';

      const collectScorecard = () => ({
        consistency: Number(scoreDraft.consistency || 0),
        tenureVolume: Number(scoreDraft.tenureVolume || 0),
        viabilityImpact: Number(scoreDraft.viabilityImpact || 0),
        endorsement: Number(scoreDraft.endorsement || 0),
        recommendedAmount: Number(amtMoney.getValue() || 0),
        notes: noteIn.value
      });

      const btnRow = document.createElement('div');
      btnRow.className = 'flex flex-wrap items-center gap-2 pt-2 border-t border-border';
      btnRow.append(
        renderButton({
          label: 'Approve grant award',
          variant: 'primary',
          size: 'sm',
          icon: 'check',
          onClick: async () => {
            errEl.classList.add('hidden');
            try {
              await grantsService.decideApplication(detail.id, {
                decision: 'approved',
                approvedAmount: amtMoney.getValue(),
                decisionNote: noteIn.value,
                scorecard: collectScorecard()
              });
              toast.success(`${grantLabel} award approved`);
              await renderWorkbench();
            } catch (err) {
              errEl.textContent = err?.message || 'Unable to approve application.';
              errEl.classList.remove('hidden');
            }
          }
        }),
        renderButton({
          label: 'Save score draft',
          variant: 'secondary',
          size: 'sm',
          onClick: async () => {
            await grantsService.advanceStage(detail.id, {
              targetStage: 'committee_review',
              note: noteIn.value || 'Scorecard draft saved',
              scorecard: collectScorecard()
            });
            toast.success('Scorecard draft saved');
            await renderWorkbench();
          }
        }),
        renderButton({
          label: 'Return to verification',
          variant: 'secondary',
          size: 'sm',
          icon: 'chevron-left',
          onClick: async () => {
            await grantsService.advanceStage(detail.id, {
              targetStage: 'screening',
              note: noteIn.value || 'Returned for additional verification',
              scorecard: collectScorecard()
            });
            toast.info('Returned to verification');
            await renderWorkbench();
          }
        }),
        renderButton({
          label: 'Decline',
          variant: 'danger',
          size: 'sm',
          icon: 'x',
          onClick: async () => {
            errEl.classList.add('hidden');
            try {
              await grantsService.decideApplication(detail.id, {
                decision: 'declined',
                decisionNote: noteIn.value,
                scorecard: collectScorecard()
              });
              toast.info(`${grantLabel} application declined`);
              await renderWorkbench();
            } catch (err) {
              errEl.textContent = err?.message || 'Enter a decline rationale above.';
              errEl.classList.remove('hidden');
            }
          }
        })
      );

      sec.append(headerRow, criteriaGrid, amtWrap, renderFormField({ label: 'Committee note', control: noteIn }), errEl, btnRow);
      leftCol.appendChild(sec);
    } else if (detail.status === 'approved' && canDisburse) {
      const sec = document.createElement('section');
      sec.className = 'card p-5 space-y-4';
      sec.innerHTML = `
        <div class="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-border">
          <div>
            <h2 class="section-title">Stage 4: Disbursement execution</h2>
            <p class="text-[12.5px] text-text-muted mt-0.5">Approved award of <strong class="text-text tabular-nums">${escapeHtml(formatMoney(detail.approvedAmount))}</strong> ready for payout release.</p>
          </div>
          <span class="mw-badge mw-badge-success">Awaiting payout</span>
        </div>
      `;

      const formGrid = document.createElement('div');
      formGrid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-4';
      const channelSel = renderSelect({
        value: detail.payoutMethod || 'bank_transfer',
        options: GRANT_PAYOUT_CHANNELS
      });
      const dateInput = renderDateInput({ value: todayStr, max: todayStr });
      const refInput = renderInput({ placeholder: 'e.g. GRN-TRF-2026-014' });
      const trancheInput = renderInput({ placeholder: 'e.g. Full single-tranche release' });

      formGrid.append(
        renderFormField({ label: 'Payout channel', control: channelSel }),
        renderFormField({ label: 'Disbursement date', control: dateInput }),
        renderFormField({ label: 'Payment reference', required: true, control: refInput }),
        renderFormField({ label: 'Settlement / tranche note', control: trancheInput })
      );

      const errEl = document.createElement('p');
      errEl.className = 'field-error hidden';

      const btnRow = document.createElement('div');
      btnRow.className = 'pt-2 border-t border-border';
      btnRow.appendChild(renderButton({
        label: 'Confirm & mark disbursed',
        variant: 'primary',
        size: 'sm',
        icon: 'check',
        onClick: async () => {
          errEl.classList.add('hidden');
          try {
            await grantsService.recordDisbursement(detail.id, {
              disbursementDate: dateInput.value || todayStr,
              reference: refInput.value,
              channel: channelSel.value,
              trancheNote: trancheInput.value
            });
            toast.success(`${grantLabel} marked as disbursed`);
            await renderWorkbench();
          } catch (err) {
            errEl.textContent = err?.message || 'Unable to record disbursement.';
            errEl.classList.remove('hidden');
          }
        }
      }));

      sec.append(formGrid, errEl, btnRow);
      leftCol.appendChild(sec);
    } else if (detail.status === 'disbursed') {
      const sec = document.createElement('section');
      sec.className = 'card p-5 space-y-4';
      sec.innerHTML = `<h2 class="section-title pb-3 border-b border-border">Stage 5: Disbursement receipt & impact follow-up</h2>`;
      sec.appendChild(renderKvList({
        items: [
          { label: 'Disbursed amount', value: formatMoney(detail.approvedAmount), numeric: true },
          { label: 'Disbursement date', value: detail.disbursement?.date ? formatDate(detail.disbursement.date) : formatDate(detail.disbursedAt) },
          { label: 'Payout channel', value: channelLabel(detail.disbursement?.channel || detail.payoutMethod) },
          { label: 'Payment reference', value: detail.disbursement?.reference || detail.disbursementReference || '—' },
          ...(detail.disbursement?.trancheNote ? [{ label: 'Settlement note', value: detail.disbursement.trancheNote }] : [])
        ]
      }));

      if (detail.impactCheckIn?.completed) {
        const doneBox = document.createElement('div');
        doneBox.className = 'p-3.5 rounded-[var(--radius)] border border-emerald-500/30 bg-emerald-500/5 space-y-1 text-[13px]';
        doneBox.innerHTML = `
          <div class="font-medium text-text">Post-disbursement impact check-in logged (${escapeHtml(formatDate(detail.impactCheckIn.date))})</div>
          <div class="text-text-muted">${escapeHtml(detail.impactCheckIn.outcomeNote)}</div>
          <div class="text-[11.5px] text-text-muted">Recorded by ${escapeHtml(detail.impactCheckIn.recordedBy || 'Operations')}</div>
        `;
        sec.appendChild(doneBox);
      } else if (canDecide || canDisburse) {
        const checkForm = document.createElement('div');
        checkForm.className = 'pt-3 border-t border-border space-y-3';
        let verifiedFlag = true;
        const sw = renderSwitch({
          label: 'Verified funds deployed as proposed',
          hint: 'Confirm shop visit / procurement inspection after payout.',
          checked: true,
          onChange: (checked) => { verifiedFlag = checked; }
        });
        const outcomeIn = renderTextarea({ rows: 2, placeholder: 'Record 30-day shop visit observation, equipment installed, or stock purchased...' });
        const errEl = document.createElement('p');
        errEl.className = 'field-error hidden';

        const logBtn = renderButton({
          label: 'Log impact check-in',
          variant: 'secondary',
          size: 'sm',
          icon: 'check-circle-2',
          onClick: async () => {
            errEl.classList.add('hidden');
            try {
              await grantsService.recordImpactCheckIn(detail.id, {
                outcomeNote: outcomeIn.value,
                verified: verifiedFlag
              });
              toast.success('Impact check-in logged');
              await renderWorkbench();
            } catch (err) {
              errEl.textContent = err?.message || 'Unable to log check-in.';
              errEl.classList.remove('hidden');
            }
          }
        });
        checkForm.append(sw, renderFormField({ label: 'Post-disbursement field observation', required: true, control: outcomeIn }), errEl, logBtn);
        sec.appendChild(checkForm);
      }
      leftCol.appendChild(sec);
    }

    // 2B. Proposal & Itemised Budget Card
    const propCard = document.createElement('section');
    propCard.className = 'card p-5 space-y-5';

    const propHead = document.createElement('div');
    propHead.className = 'space-y-2 pb-4 border-b border-border';
    propHead.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="text-[11.5px] font-semibold uppercase tracking-wider text-text-muted">${escapeHtml(detail.category || 'Grant proposal')}</span>
        <span class="text-[12px] text-text-muted tabular-nums">Deployment window: ${escapeHtml(String(detail.timelineDays || 60))} days</span>
      </div>
      <h2 class="text-[17px] font-semibold text-text leading-snug">${escapeHtml(detail.title)}</h2>
      <p class="text-[13.5px] text-text leading-relaxed">${escapeHtml(detail.purpose)}</p>
    `;

    if (detail.impactSummary) {
      const impBox = document.createElement('div');
      impBox.className = 'p-3.5 rounded-[var(--radius)] bg-surface-muted/50 border border-border text-[13px]';
      impBox.innerHTML = `<span class="font-medium text-text">Expected business outcome: </span><span class="text-text-muted">${escapeHtml(detail.impactSummary)}</span>`;
      propHead.appendChild(impBox);
    }
    propCard.appendChild(propHead);

    // Itemised budget table
    const budgetItems = detail.budgetItems || [];
    const budgetTotal = budgetItems.reduce((s, b) => s + Number(b.amount || 0), 0) || Number(detail.requestedAmount || 0);
    const budgetWrap = document.createElement('div');
    budgetWrap.className = 'space-y-2.5';
    budgetWrap.innerHTML = '<div class="text-[12.5px] font-semibold text-text uppercase tracking-wider">Itemised fund allocation</div>';
    const tblWrap = document.createElement('div');
    tblWrap.className = 'border border-border rounded-[var(--radius)] overflow-hidden';
    tblWrap.innerHTML = `
      <table class="table">
        <thead>
          <tr>
            <th>Line item</th>
            <th class="num">Amount</th>
            <th class="num">Share</th>
          </tr>
        </thead>
        <tbody>
          ${budgetItems.map((b) => {
            const pct = budgetTotal > 0 ? Math.round((Number(b.amount || 0) / budgetTotal) * 100) : 0;
            return `
              <tr>
                <td>${escapeHtml(b.item)}</td>
                <td class="num font-medium tabular-nums">${escapeHtml(formatMoney(b.amount))}</td>
                <td class="num text-text-muted tabular-nums">${pct}%</td>
              </tr>
            `;
          }).join('')}
        </tbody>
        <tfoot>
          <tr class="bg-surface-muted/60 font-semibold">
            <td>Total requested${detail.approvedAmount ? ` · Approved ${escapeHtml(formatMoney(detail.approvedAmount))}` : ''}</td>
            <td class="num tabular-nums">${escapeHtml(formatMoney(detail.requestedAmount))}</td>
            <td class="num tabular-nums">100%</td>
          </tr>
        </tfoot>
      </table>
    `;
    budgetWrap.appendChild(tblWrap);
    propCard.appendChild(budgetWrap);

    const payText = detail.payoutMethod === 'cash_pickup'
      ? `Cash pickup · ${detail.payoutDetails?.branch || 'Asaba Main Office'}`
      : `${detail.payoutDetails?.bankName || 'Bank transfer'} · ${detail.payoutDetails?.accountNumber || '—'}${detail.payoutDetails?.accountName ? ` (${detail.payoutDetails.accountName})` : ''}`;

    propCard.appendChild(renderKvList({
      items: [
        { label: 'Payout destination', value: payText },
        ...(detail.notes ? [{ label: 'Applicant notes', value: detail.notes }] : []),
        ...(detail.attachmentName ? [{ label: 'Supporting document', value: detail.attachmentName }] : [])
      ]
    }));

    if (detail.attachmentDataUrl && detail.attachmentDataUrl.startsWith('data:image/')) {
      const img = document.createElement('img');
      img.src = detail.attachmentDataUrl;
      img.alt = detail.attachmentName || 'Supporting document';
      img.className = 'max-h-56 rounded-[var(--radius)] border border-border object-contain bg-surface-muted';
      propCard.appendChild(img);
    }
    leftCol.appendChild(propCard);

    // 2C. Right Column: Eligibility Telemetry Card
    const snapCard = document.createElement('section');
    snapCard.className = 'card p-5 space-y-4';
    snapCard.innerHTML = '<h2 class="section-title pb-3 border-b border-border">Applicant & eligibility telemetry</h2>';

    const elig = detail.eligibilitySnapshot || {};
    const poolOk = remainingPool >= Number(detail.requestedAmount || 0);
    const streakOk = Number(elig.continuousMonths || 0) >= minReq;
    const chipGrid = document.createElement('div');
    chipGrid.className = 'grid grid-cols-2 gap-3';
    const telemetry = [
      { label: 'Saving streak', value: `${elig.continuousMonths ?? detail.continuousMonths} mo`, ok: streakOk, hint: `Min ${minReq} mo` },
      { label: 'Missed days', value: String(elig.missedDays ?? 0), ok: Number(elig.missedDays ?? 0) <= 3, hint: 'Continuity rule' },
      { label: 'Savings balance', value: formatMoney(elig.totalBalance ?? 0), ok: true, hint: formatBookletId(detail.bookletId) },
      { label: 'Pool headroom', value: formatMoney(remainingPool), ok: poolOk, hint: poolOk ? 'Covers request' : 'Exceeds pool' }
    ];
    for (const item of telemetry) {
      const box = document.createElement('div');
      box.className = 'p-3 rounded-[var(--radius)] border border-border bg-surface-muted/40 space-y-0.5';
      box.innerHTML = `
        <div class="text-[11.5px] text-text-muted">${escapeHtml(item.label)}</div>
        <div class="text-[15px] font-semibold tabular-nums text-text">${escapeHtml(item.value)}</div>
        <div class="text-[11.5px] ${item.ok ? 'text-emerald-700' : 'text-amber-700'}">${escapeHtml(item.hint)}</div>
      `;
      chipGrid.appendChild(box);
    }
    snapCard.appendChild(chipGrid);

    snapCard.appendChild(renderKvList({
      items: [
        { label: 'Phone', value: formatPhone(detail.customer?.phone) },
        { label: 'Supervising agent', value: detail.agentName || 'Unassigned' },
        { label: 'Verification', value: detail.verification?.verifiedBy ? `Verified by ${detail.verification.verifiedBy}` : 'Pending verification' }
      ]
    }));

    if (detail.scorecard) {
      const scBox = document.createElement('div');
      scBox.className = 'pt-3 border-t border-border space-y-2.5';
      scBox.innerHTML = `<div class="flex items-center justify-between text-[12.5px] font-semibold text-text"><span>Committee scorecard</span><span class="tabular-nums">${detail.scorecard.total}/100</span></div>`;
      const bars = [
        { label: 'Saving consistency', val: detail.scorecard.consistency, max: 35 },
        { label: 'Tenure & balance volume', val: detail.scorecard.tenureVolume, max: 25 },
        { label: 'Proposal viability', val: detail.scorecard.viabilityImpact, max: 25 },
        { label: 'Field endorsement', val: detail.scorecard.endorsement, max: 15 }
      ];
      for (const b of bars) {
        const pct = Math.min(100, Math.round((Number(b.val || 0) / b.max) * 100));
        const row = document.createElement('div');
        row.className = 'space-y-1';
        row.innerHTML = `
          <div class="flex justify-between text-[12px] text-text-muted tabular-nums">
            <span>${escapeHtml(b.label)}</span>
            <span class="text-text font-medium">${b.val}/${b.max}</span>
          </div>
          <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
        `;
        scBox.appendChild(row);
      }
      snapCard.appendChild(scBox);
    }
    rightCol.appendChild(snapCard);

    // 2D. Right Column: Workflow Audit Timeline
    const timelineCard = document.createElement('section');
    timelineCard.className = 'card p-5 space-y-3';
    timelineCard.innerHTML = '<h2 class="section-title pb-3 border-b border-border">Workflow audit trail</h2>';

    const histList = document.createElement('div');
    histList.className = 'space-y-3.5';
    const events = [...(detail.stageHistory || [])].reverse();
    for (const ev of events) {
      const row = document.createElement('div');
      row.className = 'flex items-start gap-3 text-[12.5px]';
      const dotWrap = document.createElement('div');
      dotWrap.className = 'w-2 h-2 rounded-full bg-accent mt-1.5 shrink-0';
      const content = document.createElement('div');
      content.className = 'flex-1 min-w-0';
      content.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="font-medium text-text">${escapeHtml(ev.label || 'Stage update')}</span>
          <span class="text-[11.5px] text-text-muted tabular-nums">${escapeHtml(formatDateTime(ev.at))}</span>
        </div>
        <div class="text-text-muted mt-0.5">${escapeHtml(ev.actor || 'System')}${ev.note ? ` · ${escapeHtml(ev.note)}` : ''}</div>
      `;
      row.append(dotWrap, content);
      histList.appendChild(row);
    }
    timelineCard.appendChild(histList);
    rightCol.appendChild(timelineCard);

    grid.append(leftCol, rightCol);
    pageRoot.appendChild(grid);
  }

  await renderWorkbench();
  shell.refreshPermissions();
}

async function initGrantsPage() {
  const reviewId = new URLSearchParams(window.location.search).get('id');
  if (reviewId) {
    await renderGrantReviewPage(reviewId);
    return;
  }

  const actionsWrap = document.createElement('div');
  actionsWrap.className = 'flex items-center gap-2';

  const editSettingsBtn = renderButton({
    label: 'Edit policy in Settings',
    variant: 'secondary',
    size: 'sm',
    icon: 'sliders-horizontal',
    attrs: { 'data-can': 'settings.grants.edit' },
    onClick: () => navigateAdmin('/admin/settings.html?group=grants')
  });

  const adjustPoolBtn = renderButton({
    label: 'Adjust pool',
    variant: 'primary',
    size: 'sm',
    icon: 'wallet',
    attrs: { 'data-can': 'grants.decide' }
  });

  actionsWrap.append(editSettingsBtn, adjustPoolBtn);

  const shell = await initAdminShell({
    pageId: 'grants',
    title: 'Grants',
    subtitle: 'Profit-funded loyalty grants, technical appraisal, stage workflow & disbursements',
    breadcrumb: [{ label: 'Admin', href: '/admin/dashboard.html' }, { label: 'Grants' }],
    permission: 'grants.view',
    primaryAction: actionsWrap
  });

  if (!shell) return;

  const labels = await settingsService.getGroup('labels');
  const grantLabel = labels.grant || 'Grant';
  const bookletLabel = labels.booklet || 'Booklet';

  const topHost = document.createElement('div');
  topHost.className = 'space-y-4';

  let activeStageFilter = '';
  let cachedPool = null;
  let reloadApplications = null;
  let reloadEligible = null;
  let reloadCycleOverview = null;
  let updateStageChips = null;

  async function refreshTopSummary() {
    const [policy, pool] = await Promise.all([
      grantsService.getPolicy(),
      grantsService.getPoolSummary()
    ]);
    cachedPool = pool;

    const policyBar = document.createElement('section');
    policyBar.className = 'card py-3.5 px-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3';

    const leftBar = document.createElement('div');
    leftBar.className = 'flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px]';
    leftBar.innerHTML = `
      <div class="flex items-center gap-2">
        <span class="font-semibold text-text">${escapeHtml(grantLabel)} policy</span>
        <span class="mw-badge ${policy?.enabled !== false ? 'mw-badge-success' : 'mw-badge-neutral'}">${policy?.enabled !== false ? 'Active' : 'Disabled'}</span>
      </div>
      <span class="text-text-muted">Funded by <strong class="text-text font-medium">${escapeHtml(String(policy?.profitSharePercent ?? 5))}% profit</strong></span>
      <span class="text-text-muted">Cycle <strong class="text-text font-medium capitalize">${escapeHtml(policy?.reviewFrequency || 'monthly')}</strong></span>
      <span class="text-text-muted">Eligibility <strong class="text-text font-medium">${escapeHtml(String(policy?.minContinuousMonths ?? 6))}+ mo continuous</strong></span>
    `;

    const rightBar = document.createElement('p');
    rightBar.className = 'text-[12.5px] text-text-muted truncate max-w-xl';
    rightBar.textContent = policy?.policySummary || 'Open to continuous savers with unbroken deposit streaks.';

    policyBar.append(leftBar, rightBar);

    const poolGrid = document.createElement('div');
    poolGrid.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4';
    poolGrid.append(
      renderStatCard({
        label: `${grantLabel} pool (${pool.activeCycle?.cycleLabel || 'Current'})`,
        value: formatMoney(pool.poolAmount),
        subtext: `${pool.utilizationPercent}% committed`,
        progress: pool.utilizationPercent,
        icon: 'award'
      }),
      renderStatCard({
        label: 'Active pipeline',
        value: String(pool.pipelineCount),
        subtext: `Requested: ${formatMoney(pool.pipelineRequestedAmount)}`,
        icon: 'file-text'
      }),
      renderStatCard({
        label: 'Awarded',
        value: formatMoney(pool.awardedAmount),
        subtext: `Disbursed: ${formatMoney(pool.disbursedAmount)}`,
        icon: 'check-circle-2'
      }),
      renderStatCard({
        label: 'Remaining pool',
        value: formatMoney(pool.remainingPool),
        subtext: 'Available to award',
        icon: 'wallet'
      })
    );

    topHost.replaceChildren(policyBar, poolGrid);
    updateStageChips?.(pool.byStage);
  }

  function refreshAll() {
    refreshTopSummary();
    reloadApplications?.();
    reloadEligible?.();
    reloadCycleOverview?.();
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
          toast.success(`${grantLabel} pool updated`);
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

  function openApplicationReviewPage(applicationId) {
    navigateAdmin(`/admin/grants.html?id=${encodeURIComponent(applicationId)}`);
  }

  function buildApplicationsTab() {
    const wrap = document.createElement('div');
    wrap.className = 'space-y-3';

    const stageStrip = document.createElement('div');
    stageStrip.className = 'flex flex-wrap items-center gap-2';

    const STAGE_FILTERS = [
      { value: '', label: 'All' },
      { value: 'pending', label: 'Submitted' },
      { value: 'screening', label: 'Verification' },
      { value: 'committee_review', label: 'Committee' },
      { value: 'approved', label: 'Approved' },
      { value: 'disbursed', label: 'Disbursed' },
      { value: 'declined', label: 'Declined' }
    ];

    const chipButtons = new Map();
    const renderStripState = (counts = cachedPool?.byStage || {}) => {
      for (const f of STAGE_FILTERS) {
        const btn = chipButtons.get(f.value);
        if (!btn) continue;
        const active = activeStageFilter === f.value;
        const countKey = f.value === '' ? 'all' : f.value;
        const count = counts[countKey];
        btn.className = [
          'px-3 py-1.5 rounded-[var(--radius)] text-[12.5px] font-medium border transition-colors cursor-pointer inline-flex items-center gap-1.5',
          active
            ? 'bg-accent text-accent-contrast border-accent'
            : 'bg-surface text-text border-border hover:bg-surface-muted'
        ].join(' ');
        const badge = btn.querySelector('[data-count]');
        if (badge) {
          badge.textContent = count !== undefined ? String(count) : '0';
          badge.className = active
            ? 'px-1.5 py-0.5 rounded text-[11px] bg-white/20 text-white tabular-nums'
            : 'px-1.5 py-0.5 rounded text-[11px] bg-surface-muted text-text-muted tabular-nums';
        }
      }
    };

    for (const f of STAGE_FILTERS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.innerHTML = `<span>${escapeHtml(f.label)}</span><span data-count>0</span>`;
      btn.addEventListener('click', () => {
        activeStageFilter = f.value;
        renderStripState(cachedPool?.byStage || {});
        const catSel = tableApi.element.querySelector('select[aria-label="Category"]');
        const nextFilters = {};
        if (f.value) nextFilters.status = f.value;
        if (catSel && catSel.value) nextFilters.category = catSel.value;
        tableApi.setFilters(nextFilters);
      });
      chipButtons.set(f.value, btn);
      stageStrip.appendChild(btn);
    }

    updateStageChips = renderStripState;
    renderStripState(cachedPool?.byStage || {});

    const tableApi = createDataTable({
      pageSize: 15,
      searchPlaceholder: 'Search applicant, title, category or ID...',
      filters: [
        {
          key: 'status',
          label: 'Stage',
          options: [
            { value: 'pending', label: 'Submitted' },
            { value: 'screening', label: 'Verification' },
            { value: 'committee_review', label: 'Committee review' },
            { value: 'approved', label: 'Approved' },
            { value: 'disbursed', label: 'Disbursed' },
            { value: 'declined', label: 'Declined' }
          ]
        },
        {
          key: 'category',
          label: 'Category',
          options: GRANT_CATEGORIES.map((c) => ({ value: c, label: c }))
        }
      ],
      columns: [
        { key: 'createdAt', label: 'Applied', type: 'date', sortable: true },
        {
          key: 'customerName',
          label: 'Applicant',
          sortable: true,
          render: (v, row) => {
            const cell = document.createElement('div');
            cell.className = 'leading-tight';
            const nameEl = document.createElement('div');
            nameEl.className = 'font-medium text-text whitespace-nowrap';
            nameEl.textContent = v || 'Unknown';
            const subEl = document.createElement('div');
            subEl.className = 'text-[11.5px] text-text-muted tabular-nums whitespace-nowrap mt-0.5';
            subEl.textContent = `${formatBookletId(row.bookletId)} · ${row.continuousMonths} mo streak`;
            cell.append(nameEl, subEl);
            return cell;
          }
        },
        {
          key: 'title',
          label: 'Proposal',
          render: (v, row) => {
            const cell = document.createElement('div');
            cell.className = 'space-y-0.5 max-w-[260px]';
            const catEl = document.createElement('div');
            catEl.className = 'text-[11px] font-medium text-text-muted uppercase tracking-wide truncate';
            catEl.textContent = row.category || 'Grant proposal';
            const titleEl = document.createElement('div');
            titleEl.className = 'text-[13px] font-medium text-text truncate';
            titleEl.title = v || row.purpose || '';
            titleEl.textContent = v || row.purpose || '—';
            cell.append(catEl, titleEl);
            return cell;
          }
        },
        {
          key: 'status',
          label: 'Stage',
          sortable: true,
          render: (v) => makeBadge(GRANT_STAGE_META[v]?.label || v, stageBadgeTone(v))
        },
        {
          key: 'score',
          label: 'Score',
          sortable: true,
          exportValue: (_v, row) => (row.scorecard ? `${row.scorecard.total}/100` : 'Unscored'),
          render: (_v, row) => {
            if (!row.scorecard) {
              const span = document.createElement('span');
              span.className = 'text-[12px] text-text-muted';
              span.textContent = 'Unscored';
              return span;
            }
            return makeBadge(`${row.scorecard.total}/100`, scoreBadgeTone(row.scorecard.total));
          }
        },
        {
          key: 'requestedAmount',
          label: 'Amount',
          type: 'money',
          sortable: true,
          render: (v, row) => {
            const cell = document.createElement('div');
            cell.className = 'flex flex-col items-end leading-tight';
            const hasApproved = Number(row.approvedAmount || 0) > 0;
            const mainEl = document.createElement('span');
            mainEl.className = 'font-semibold tabular-nums text-text whitespace-nowrap';
            mainEl.textContent = formatMoney(hasApproved ? row.approvedAmount : v);
            const subEl = document.createElement('span');
            subEl.className = 'text-[11px] font-normal text-text-muted tabular-nums whitespace-nowrap mt-0.5';
            subEl.textContent = hasApproved && Number(row.approvedAmount) !== Number(v)
              ? `Req: ${formatMoney(v)}`
              : `${(row.budgetItems || []).length} budget items`;
            cell.append(mainEl, subEl);
            return cell;
          }
        }
      ],
      can: (perm) => can(perm, shell.session),
      rowActions: [
        {
          label: 'Review',
          icon: 'eye',
          permission: 'grants.view',
          onClick: (row) => openApplicationReviewPage(row.id)
        }
      ],
      onRowClick: (row) => openApplicationReviewPage(row.id),
      exportFilename: 'monieway-grant-applications.csv',
      emptyMessage: `No ${grantLabel.toLowerCase()} applications found.`,
      fetchData: (q) => {
        const nextStatus = q.filters?.status || '';
        if (nextStatus !== activeStageFilter) {
          activeStageFilter = nextStatus;
          renderStripState(cachedPool?.byStage || {});
        }
        return grantsService.listApplications(q);
      }
    });

    reloadApplications = () => tableApi.reload();
    wrap.append(stageStrip, tableApi.element);
    return wrap;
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
              <th class="num">Streak</th>
              <th class="num">Balance</th>
              <th class="num">Missed days</th>
              <th>${escapeHtml(bookletLabel)}s</th>
              <th>Application stage</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((r) => {
              const stageLabel = GRANT_STAGE_META[r.applicationStatus]?.label || r.applicationStatus;
              const badgeCls = stageBadgeTone(r.applicationStatus);
              return `
                <tr>
                  <td><a href="/admin/customers/detail.html?id=${encodeURIComponent(r.customerId)}" class="font-medium text-accent hover:underline">${escapeHtml(r.customerName)}</a></td>
                  <td class="whitespace-nowrap">${escapeHtml(formatPhone(r.phone))}</td>
                  <td class="whitespace-nowrap">${escapeHtml(r.agentName)}</td>
                  <td class="num tabular-nums font-medium">${r.continuousMonths} mo</td>
                  <td class="num font-semibold tabular-nums">${escapeHtml(formatMoney(r.totalBalance))}</td>
                  <td class="num tabular-nums">${r.missedDays}</td>
                  <td class="font-mono text-[12px] whitespace-nowrap">${escapeHtml(r.qualifyingBookletIds.map(formatBookletId).join(', '))}</td>
                  <td><span class="mw-badge ${badgeCls}">${escapeHtml(stageLabel)}</span></td>
                </tr>
              `;
            }).join('')}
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

  function buildCycleOverviewTab() {
    const wrap = document.createElement('div');
    wrap.className = 'space-y-4';

    const renderOverview = async () => {
      const [pool, appsRes] = await Promise.all([
        grantsService.getPoolSummary(),
        grantsService.listApplications({ pageSize: Infinity })
      ]);
      const apps = appsRes.items || [];
      const totalPool = Math.max(1, Number(pool.poolAmount || 0));
      const disbursed = Number(pool.disbursedAmount || 0);
      const awaitingPayout = Math.max(0, Number(pool.awardedAmount || 0) - disbursed);
      const remaining = Number(pool.remainingPool || 0);

      const disbPct = Math.round((disbursed / totalPool) * 100);
      const awaitPct = Math.round((awaitingPayout / totalPool) * 100);
      const remPct = Math.max(0, 100 - disbPct - awaitPct);

      const barCard = document.createElement('section');
      barCard.className = 'card p-5 space-y-4';
      barCard.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="section-title">${escapeHtml(pool.activeCycle?.cycleLabel || 'Current cycle')} pool allocation</h3>
            <p class="text-[12.5px] text-text-muted">Live breakdown of disbursed awards, pending payouts, and remaining budget</p>
          </div>
          <span class="text-[14px] font-semibold tabular-nums text-text">${escapeHtml(formatMoney(pool.poolAmount))}</span>
        </div>
        <div class="w-full h-3 rounded-full bg-surface-muted overflow-hidden flex border border-border">
          <div style="width:${disbPct}%" class="bg-emerald-600 h-full" title="Disbursed"></div>
          <div style="width:${awaitPct}%" class="bg-amber-500 h-full" title="Approved awaiting payout"></div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[13px]">
          <div class="p-3 rounded-[var(--radius)] border border-border bg-surface-muted/30">
            <div class="flex items-center gap-2 text-text-muted text-[12px]"><span class="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block"></span>Disbursed (${disbPct}%)</div>
            <div class="font-semibold text-text tabular-nums mt-0.5">${escapeHtml(formatMoney(disbursed))}</div>
          </div>
          <div class="p-3 rounded-[var(--radius)] border border-border bg-surface-muted/30">
            <div class="flex items-center gap-2 text-text-muted text-[12px]"><span class="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block"></span>Approved awaiting payout (${awaitPct}%)</div>
            <div class="font-semibold text-text tabular-nums mt-0.5">${escapeHtml(formatMoney(awaitingPayout))}</div>
          </div>
          <div class="p-3 rounded-[var(--radius)] border border-border bg-surface-muted/30">
            <div class="flex items-center gap-2 text-text-muted text-[12px]"><span class="w-2.5 h-2.5 rounded-sm bg-border-strong inline-block"></span>Remaining unallocated (${remPct}%)</div>
            <div class="font-semibold text-text tabular-nums mt-0.5">${escapeHtml(formatMoney(remaining))}</div>
          </div>
        </div>
      `;

      const byCategory = new Map();
      for (const app of apps) {
        const cat = app.category || 'Business expansion';
        const cur = byCategory.get(cat) || { category: cat, count: 0, requested: 0, awarded: 0 };
        cur.count += 1;
        cur.requested += Number(app.requestedAmount || 0);
        if (app.status === 'approved' || app.status === 'disbursed') {
          cur.awarded += Number(app.approvedAmount || 0);
        }
        byCategory.set(cat, cur);
      }
      const catRows = [...byCategory.values()].sort((a, b) => b.requested - a.requested);
      const totalRequestedAll = catRows.reduce((s, c) => s + c.requested, 0);

      const catCard = document.createElement('section');
      catCard.className = 'card p-0 overflow-hidden';
      catCard.innerHTML = `
        <div class="px-5 py-3.5 border-b border-border flex items-center justify-between">
          <h3 class="section-title">Category demand & award allocation</h3>
          <span class="text-[12px] text-text-muted tabular-nums">${apps.length} total applications</span>
        </div>
        <div class="overflow-x-auto">
          <table class="table">
            <thead>
              <tr>
                <th>Category</th>
                <th class="num">Applications</th>
                <th class="num">Requested</th>
                <th class="num">Awarded</th>
                <th class="num">Demand share</th>
              </tr>
            </thead>
            <tbody>
              ${catRows.length === 0 ? '<tr><td colspan="5" class="text-center text-text-muted py-6">No grant applications in current cycle.</td></tr>' : catRows.map((c) => {
                const share = totalRequestedAll > 0 ? Math.round((c.requested / totalRequestedAll) * 100) : 0;
                return `
                  <tr>
                    <td class="font-medium text-text">${escapeHtml(c.category)}</td>
                    <td class="num tabular-nums">${c.count}</td>
                    <td class="num tabular-nums">${escapeHtml(formatMoney(c.requested))}</td>
                    <td class="num font-semibold tabular-nums">${escapeHtml(formatMoney(c.awarded))}</td>
                    <td class="num text-text-muted tabular-nums">${share}%</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;

      const disbursedApps = apps.filter((a) => a.status === 'disbursed');
      const disbCard = document.createElement('section');
      disbCard.className = 'card p-0 overflow-hidden';
      disbCard.innerHTML = `
        <div class="px-5 py-3.5 border-b border-border flex items-center justify-between">
          <h3 class="section-title">Completed disbursements</h3>
          <span class="text-[12px] text-text-muted tabular-nums">${disbursedApps.length} paid</span>
        </div>
      `;
      if (disbursedApps.length === 0) {
        const emptyPad = document.createElement('div');
        emptyPad.className = 'p-5';
        emptyPad.appendChild(renderEmptyState({ message: 'No grant awards have been disbursed yet in this cycle.' }));
        disbCard.appendChild(emptyPad);
      } else {
        const tbl = document.createElement('div');
        tbl.className = 'overflow-x-auto';
        tbl.innerHTML = `
          <table class="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Recipient</th>
                <th>Proposal</th>
                <th>Channel</th>
                <th>Reference</th>
                <th class="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${disbursedApps.map((a) => `
                <tr>
                  <td class="whitespace-nowrap tabular-nums">${escapeHtml(formatDate(a.disbursedAt || a.createdAt))}</td>
                  <td class="font-medium text-text whitespace-nowrap">${escapeHtml(a.customerName)}</td>
                  <td class="max-w-[240px] truncate">${escapeHtml(a.title)}</td>
                  <td class="whitespace-nowrap">${escapeHtml(channelLabel(a.disbursement?.channel || a.payoutMethod))}</td>
                  <td class="font-mono text-[12px] whitespace-nowrap">${escapeHtml(a.disbursement?.reference || a.disbursementReference || '—')}</td>
                  <td class="num font-semibold tabular-nums">${escapeHtml(formatMoney(a.approvedAmount))}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `;
        disbCard.appendChild(tbl);
      }

      wrap.replaceChildren(barCard, catCard, disbCard);
    };

    reloadCycleOverview = renderOverview;
    renderOverview();
    return wrap;
  }

  await refreshTopSummary();

  const tabs = renderTabs({
    can: (perm) => can(perm, shell.session),
    items: [
      { id: 'applications', label: 'Applications', content: buildApplicationsTab },
      { id: 'eligible', label: 'Eligible customers', content: buildEligibleTab },
      { id: 'overview', label: 'Cycle & pool overview', content: buildCycleOverviewTab }
    ]
  });

  shell.contentEl.append(topHost, tabs);
  shell.refreshPermissions();

  on('grants:updated', refreshAll);
}

export const initPage = initGrantsPage;
if (!window.__MW_ADMIN_ROUTER__) initGrantsPage();
