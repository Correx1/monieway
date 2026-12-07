import {
  renderButton,
  renderCheckbox,
  renderFormField,
  renderInput,
  renderMoneyInput,
  renderRadioGroup,
  renderSelect,
  renderSwitch,
  renderTabs,
  renderTextarea
} from '../../components/index.js';
import { t } from '../../core/config.js';
import { can } from '../../core/rbac.js';
import { toast } from '../../core/ui.js';
import { settingsService } from '../../services/index.js';
import { renderSettingsHeader } from './shared.js';

export async function renderRulesSettings({ session }) {
  const canEdit = can('settings.rules.edit', session);

  const [colGroup, recGroup, depGroup, wdrGroup, contGroup] = await Promise.all([
    settingsService.getGroupWithMeta('collectionRules'),
    settingsService.getGroupWithMeta('reconciliationRules'),
    settingsService.getGroupWithMeta('deposits'),
    settingsService.getGroupWithMeta('withdrawalRules'),
    settingsService.getGroupWithMeta('continuityRules')
  ]);

  // ---------------------------------------------------------------------------
  // TAB 1: COLLECTION RULES
  // ---------------------------------------------------------------------------
  function buildCollectionsTab() {
    const val = structuredClone(colGroup.value || {});
    const card = document.createElement('section');
    card.className = 'card space-y-5';

    const header = renderSettingsHeader({
      title: `${t('collection') || 'Collection'} rules`,
      description: `Default ${t('agent', { lower: true }) || 'agent'} targets, collection limits, edit window, reversals and booklet stamp rules.`,
      meta: colGroup,
      canEdit
    });
    card.appendChild(header.element);

    const form = document.createElement('form');
    form.className = 'space-y-4';

    const defTargetIn = renderMoneyInput({ value: val.defaultAgentDailyTarget ?? '', disabled: !canEdit });
    const minTargetIn = renderMoneyInput({ value: val.agentTargetMin ?? '', disabled: !canEdit });
    const maxTargetIn = renderMoneyInput({ value: val.agentTargetMax ?? '', disabled: !canEdit });

    const targetRow = document.createElement('div');
    targetRow.className = 'grid grid-cols-1 sm:grid-cols-3 gap-3';
    targetRow.append(
      renderFormField({ label: 'Default agent daily target', control: defTargetIn.element }),
      renderFormField({ label: 'Min allowed target', hint: 'Leave blank if uncapped', control: minTargetIn.element }),
      renderFormField({ label: 'Max allowed target', hint: 'Leave blank if uncapped', control: maxTargetIn.element })
    );

    const minColIn = renderMoneyInput({ value: val.minAmount ?? '', disabled: !canEdit });
    const maxColIn = renderMoneyInput({ value: val.maxAmount ?? '', disabled: !canEdit });
    const editWindowIn = renderInput({
      type: 'number',
      value: val.allowedEditWindowHours ?? '',
      placeholder: 'Unlimited while day open',
      disabled: !canEdit,
      attrs: { min: '1' }
    });

    const limitRow = document.createElement('div');
    limitRow.className = 'grid grid-cols-1 sm:grid-cols-3 gap-3';
    limitRow.append(
      renderFormField({ label: 'Minimum collection amount', required: true, control: minColIn.element }),
      renderFormField({ label: 'Maximum collection amount', hint: 'Leave blank if no global max', control: maxColIn.element }),
      renderFormField({ label: 'Allowed edit window (hours)', hint: 'Leave blank to allow until day lock', control: editWindowIn })
    );

    const reqApprovalSw = renderSwitch({
      label: 'Require manager approval for edits & reversals',
      hint: 'Agents request adjustments; managers with collections.reverse.approve decide.',
      checked: val.requireApprovalForEditOrReversal !== false,
      disabled: !canEdit
    });
    const reqStampSw = renderSwitch({
      label: 'Require physical booklet stamp note on collection',
      hint: 'Enforces a stamp/signature confirmation note on every submitted field collection.',
      checked: Boolean(val.requireStampNote),
      disabled: !canEdit
    });
    const warnDupSw = renderSwitch({
      label: 'Warn on duplicate same-day collection',
      hint: 'Prompts agent confirmation if a customer has already paid today.',
      checked: val.warnDuplicateSameDay !== false,
      disabled: !canEdit
    });
    const backdateSw = renderSwitch({
      label: 'Allow backdated manual admin entries',
      hint: 'Permits admins with collections.create to post entries on unlocked past dates.',
      checked: val.allowBackdatedAdminEntry !== false,
      disabled: !canEdit
    });

    const swBox = document.createElement('div');
    swBox.className = 'space-y-3 pt-2 border-t border-border';
    swBox.append(reqApprovalSw, reqStampSw, warnDupSw, backdateSw);

    form.append(targetRow, limitRow, swBox);

    if (canEdit) {
      const actions = document.createElement('div');
      actions.className = 'pt-3 border-t border-border flex justify-end';
      const saveBtn = renderButton({ label: 'Save collection rules', variant: 'primary', size: 'sm', type: 'submit' });
      actions.appendChild(saveBtn);
      form.appendChild(actions);

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const minAmount = minColIn.getValue();
        if (!minAmount || minAmount <= 0) {
          toast.error('Minimum collection amount must be greater than zero.');
          return;
        }
        saveBtn.disabled = true;
        try {
          await settingsService.updateGroup('collectionRules', {
            ...val,
            defaultAgentDailyTarget: defTargetIn.getValue(),
            agentTargetMin: minTargetIn.getValue(),
            agentTargetMax: maxTargetIn.getValue(),
            minAmount,
            maxAmount: maxColIn.getValue(),
            allowedEditWindowHours: editWindowIn.value === '' ? null : Number(editWindowIn.value),
            requireApprovalForEditOrReversal: reqApprovalSw.getValue(),
            requireStampNote: reqStampSw.getValue(),
            warnDuplicateSameDay: warnDupSw.getValue(),
            allowBackdatedAdminEntry: backdateSw.getValue()
          });
          const refreshed = await settingsService.getGroupWithMeta('collectionRules');
          header.updateMeta(refreshed);
          toast.success('Collection rules saved');
        } catch (err) {
          toast.error(err?.message || 'Unable to save collection rules.');
        } finally {
          saveBtn.disabled = false;
        }
      });
    }

    card.appendChild(form);
    return card;
  }

  // ---------------------------------------------------------------------------
  // TAB 2: RECONCILIATION RULES
  // ---------------------------------------------------------------------------
  function buildReconciliationTab() {
    const val = structuredClone(recGroup.value || {});
    const depVal = structuredClone(depGroup.value || {});
    const card = document.createElement('section');
    card.className = 'card space-y-5';

    const header = renderSettingsHeader({
      title: 'Reconciliation rules',
      description: 'Deposit recording mode, matching tolerance, shortfall handling and auto-lock cadence.',
      meta: recGroup,
      canEdit
    });
    card.appendChild(header.element);

    const form = document.createElement('form');
    form.className = 'space-y-4';

    let recordingMethod = depVal.recordingMethod || 'manual_entry';
    const recMethodRadio = renderRadioGroup({
      label: 'Deposit recording method',
      value: recordingMethod,
      disabled: !canEdit,
      options: [
        { value: 'manual_entry', label: 'Manual deposit entry (active)' },
        { value: 'bank_feed', label: 'Automated bank feed integration (disabled in Phase 1)', disabled: true }
      ],
      onChange: (v) => { recordingMethod = v; }
    });

    const tolIn = renderMoneyInput({
      value: val.toleranceAmount ?? 0,
      disabled: !canEdit
    });
    const autoLockIn = renderInput({
      type: 'number',
      value: val.autoLockAfterDays ?? '',
      placeholder: 'Manual locking only',
      disabled: !canEdit,
      attrs: { min: '1' }
    });

    const numRow = document.createElement('div');
    numRow.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
    numRow.append(
      renderFormField({
        label: 'Matching tolerance amount (NGN)',
        hint: 'Variances within ± this amount automatically mark as Matched.',
        control: tolIn.element
      }),
      renderFormField({
        label: 'Auto-lock reconciliation day after (days)',
        hint: 'Leave blank to require manual day locking.',
        control: autoLockIn
      })
    );

    let shortfallHandling = val.shortfallHandling || 'flag_only';
    const shortfallRadio = renderRadioGroup({
      label: 'Shortfall handling',
      value: shortfallHandling,
      disabled: !canEdit,
      options: [
        { value: 'flag_only', label: 'Flag variance only (review & note)' },
        { value: 'track_agent_debt', label: 'Track shortfall as agent debt balance' }
      ],
      onChange: (v) => { shortfallHandling = v; }
    });

    const lockAfterSw = renderSwitch({
      label: 'Lock immediately after reconciling',
      hint: 'Prevent further edits once deposits match expected collections.',
      checked: Boolean(val.lockAfterReconcile),
      disabled: !canEdit
    });

    form.append(recMethodRadio, numRow, shortfallRadio, lockAfterSw);

    if (canEdit) {
      const actions = document.createElement('div');
      actions.className = 'pt-3 border-t border-border flex justify-end';
      const saveBtn = renderButton({ label: 'Save reconciliation rules', variant: 'primary', size: 'sm', type: 'submit' });
      actions.appendChild(saveBtn);
      form.appendChild(actions);

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        saveBtn.disabled = true;
        try {
          await settingsService.updateGroup('reconciliationRules', {
            ...val,
            toleranceAmount: Number(tolIn.getValue() || 0),
            shortfallHandling,
            allowAgentDebtTracking: shortfallHandling === 'track_agent_debt',
            lockAfterReconcile: lockAfterSw.getValue(),
            autoLockAfterDays: autoLockIn.value === '' ? null : Number(autoLockIn.value)
          });
          if (depVal.recordingMethod !== recordingMethod) {
            await settingsService.updateGroup('deposits', { ...depVal, recordingMethod });
          }
          const refreshed = await settingsService.getGroupWithMeta('reconciliationRules');
          header.updateMeta(refreshed);
          toast.success('Reconciliation rules saved');
        } catch (err) {
          toast.error(err?.message || 'Unable to save reconciliation rules.');
        } finally {
          saveBtn.disabled = false;
        }
      });
    }

    card.appendChild(form);
    return card;
  }

  // ---------------------------------------------------------------------------
  // TAB 3: WITHDRAWAL RULES
  // ---------------------------------------------------------------------------
  function buildWithdrawalsTab() {
    const val = structuredClone(wdrGroup.value || {});
    const card = document.createElement('section');
    card.className = 'card space-y-5';

    const header = renderSettingsHeader({
      title: 'Withdrawal rules',
      description: 'Approval permission, enabled payout channels, withdrawal fees, notice period and portal access.',
      meta: wdrGroup,
      canEdit
    });
    card.appendChild(header.element);

    const form = document.createElement('form');
    form.className = 'space-y-4';

    const approverSel = renderSelect({
      value: val.approverPermission || 'withdrawals.approve',
      disabled: !canEdit,
      options: [
        { value: 'withdrawals.approve', label: 'withdrawals.approve (Manager & Super Admin)' },
        { value: 'grants.decide', label: 'grants.decide (Founder only)' }
      ]
    });

    const enabledChannels = new Set(Array.isArray(val.payoutChannels) ? val.payoutChannels : ['cash', 'transfer']);
    const chWrap = document.createElement('div');
    chWrap.className = 'flex flex-wrap gap-4 pt-1';
    for (const ch of [{ id: 'cash', label: 'Cash payout' }, { id: 'transfer', label: 'Bank transfer' }]) {
      chWrap.appendChild(renderCheckbox({
        label: ch.label,
        checked: enabledChannels.has(ch.id),
        disabled: !canEdit,
        onChange: (checked) => {
          if (checked) enabledChannels.add(ch.id);
          else enabledChannels.delete(ch.id);
        }
      }));
    }

    const defaultChannelSel = renderSelect({
      value: val.payoutChannel || 'transfer',
      disabled: !canEdit,
      options: [
        { value: 'transfer', label: 'Bank transfer' },
        { value: 'cash', label: 'Cash' }
      ]
    });

    const row1 = document.createElement('div');
    row1.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
    row1.append(
      renderFormField({ label: 'Required approver permission', control: approverSel }),
      renderFormField({ label: 'Default payout channel', control: defaultChannelSel })
    );

    const feeTypeSel = renderSelect({
      value: val.feeType || 'none',
      disabled: !canEdit,
      options: [
        { value: 'none', label: 'No withdrawal fee' },
        { value: 'flat', label: 'Flat Naira fee (₦)' },
        { value: 'percentage', label: 'Percentage of payout (%)' }
      ],
      onChange: (v) => {
        feeValueWrap.classList.toggle('hidden', v === 'none');
      }
    });

    const feeValIn = renderInput({
      type: 'number',
      value: String(val.feeValue ?? 0),
      disabled: !canEdit,
      attrs: { min: '0', step: '0.1' }
    });
    const feeValueWrap = renderFormField({ label: 'Fee value (₦ or %)', control: feeValIn });
    if ((val.feeType || 'none') === 'none') feeValueWrap.classList.add('hidden');

    const minNoticeIn = renderInput({
      type: 'number',
      value: val.minNoticeDays ?? '',
      placeholder: 'Immediate request allowed',
      disabled: !canEdit,
      attrs: { min: '0' }
    });

    const row2 = document.createElement('div');
    row2.className = 'grid grid-cols-1 sm:grid-cols-3 gap-3';
    row2.append(
      renderFormField({ label: 'Withdrawal fee rule', control: feeTypeSel }),
      feeValueWrap,
      renderFormField({ label: 'Minimum notice (days)', hint: 'Leave blank if no notice wait', control: minNoticeIn })
    );

    const portalSw = renderSwitch({
      label: 'Allow customers to request withdrawals in Customer Portal',
      hint: 'When turned off, only staff or agents can submit withdrawal requests.',
      checked: val.enabledForCustomerPortal !== false,
      disabled: !canEdit
    });

    const mgrApproveSw = renderSwitch({
      label: 'Require manager approval before payout',
      hint: 'Pending requests stay queued until approved by an authorised supervisor.',
      checked: val.requireManagerApproval !== false,
      disabled: !canEdit
    });

    form.append(row1, renderFormField({ label: 'Enabled payout channels', control: chWrap }), row2, portalSw, mgrApproveSw);

    if (canEdit) {
      const actions = document.createElement('div');
      actions.className = 'pt-3 border-t border-border flex justify-end';
      const saveBtn = renderButton({ label: 'Save withdrawal rules', variant: 'primary', size: 'sm', type: 'submit' });
      actions.appendChild(saveBtn);
      form.appendChild(actions);

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (enabledChannels.size === 0) {
          toast.error('At least one payout channel must remain enabled.');
          return;
        }
        saveBtn.disabled = true;
        try {
          await settingsService.updateGroup('withdrawalRules', {
            ...val,
            approverPermission: approverSel.value,
            payoutChannels: Array.from(enabledChannels),
            payoutChannel: enabledChannels.has(defaultChannelSel.value)
              ? defaultChannelSel.value
              : Array.from(enabledChannels)[0],
            feeType: feeTypeSel.value,
            feeValue: feeTypeSel.value === 'none' ? 0 : Number(feeValIn.value || 0),
            minNoticeDays: minNoticeIn.value === '' ? null : Number(minNoticeIn.value),
            enabledForCustomerPortal: portalSw.getValue(),
            requireManagerApproval: mgrApproveSw.getValue()
          });
          const refreshed = await settingsService.getGroupWithMeta('withdrawalRules');
          header.updateMeta(refreshed);
          toast.success('Withdrawal rules saved');
        } catch (err) {
          toast.error(err?.message || 'Unable to save withdrawal rules.');
        } finally {
          saveBtn.disabled = false;
        }
      });
    }

    card.appendChild(form);
    return card;
  }

  // ---------------------------------------------------------------------------
  // TAB 4: CONTINUITY RULES
  // ---------------------------------------------------------------------------
  function buildContinuityTab() {
    const val = structuredClone(contGroup.value || {});
    const card = document.createElement('section');
    card.className = 'card space-y-5';

    const header = renderSettingsHeader({
      title: 'Continuity rules',
      description: 'Define what counts as a streak break, monthly grace allowance, consequences and the customer-facing explanation.',
      meta: contGroup,
      canEdit
    });
    card.appendChild(header.element);

    const form = document.createElement('form');
    form.className = 'space-y-4';

    const missedIn = renderInput({
      type: 'number',
      value: String(val.missedDaysForBreak ?? 3),
      disabled: !canEdit,
      attrs: { min: '1', max: '30' }
    });
    const graceIn = renderInput({
      type: 'number',
      value: String(val.graceDaysPerMonth ?? 2),
      disabled: !canEdit,
      attrs: { min: '0', max: '20' }
    });

    const numRow = document.createElement('div');
    numRow.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
    numRow.append(
      renderFormField({
        label: 'Consecutive missed days for break',
        hint: 'Number of missed working days in a row that triggers a continuity break.',
        required: true,
        control: missedIn
      }),
      renderFormField({
        label: 'Grace days allowed per month',
        hint: 'Monthly allowance before missed days reset continuity.',
        required: true,
        control: graceIn
      })
    );

    const resetInterestSw = renderSwitch({
      label: `Break resets ${t('interest', { lower: true }) || 'interest'} eligibility`,
      hint: 'When enabled, a booklet with a broken streak earns principal only.',
      checked: val.breakResetsInterest !== false,
      disabled: !canEdit
    });

    const resetGrantSw = renderSwitch({
      label: `Break resets ${t('grant') || 'Grant'} eligibility`,
      hint: 'When enabled, consecutive saving months restart from the break date.',
      checked: val.breakResetsGrant !== false,
      disabled: !canEdit
    });

    const defTextarea = renderTextarea({
      rows: 3,
      value: val.customerPortalDefinition || '',
      disabled: !canEdit
    });

    form.append(
      numRow,
      resetInterestSw,
      resetGrantSw,
      renderFormField({
        label: 'Plain-text definition of "continuous" shown on Customer Portal',
        hint: 'Displayed directly to customers under Grant eligibility and booklet progress.',
        required: true,
        control: defTextarea
      })
    );

    if (canEdit) {
      const actions = document.createElement('div');
      actions.className = 'pt-3 border-t border-border flex justify-end';
      const saveBtn = renderButton({ label: 'Save continuity rules', variant: 'primary', size: 'sm', type: 'submit' });
      actions.appendChild(saveBtn);
      form.appendChild(actions);

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!defTextarea.value.trim()) {
          toast.error('Customer portal definition cannot be empty.');
          return;
        }
        saveBtn.disabled = true;
        try {
          await settingsService.updateGroup('continuityRules', {
            ...val,
            missedDaysForBreak: Math.max(1, Number(missedIn.value || 1)),
            graceDaysPerMonth: Math.max(0, Number(graceIn.value || 0)),
            breakResetsInterest: resetInterestSw.getValue(),
            breakResetsGrant: resetGrantSw.getValue(),
            customerPortalDefinition: defTextarea.value.trim()
          });
          const refreshed = await settingsService.getGroupWithMeta('continuityRules');
          header.updateMeta(refreshed);
          toast.success('Continuity rules saved');
        } catch (err) {
          toast.error(err?.message || 'Unable to save continuity rules.');
        } finally {
          saveBtn.disabled = false;
        }
      });
    }

    card.appendChild(form);
    return card;
  }

  return renderTabs({
    activeId: 'collections',
    items: [
      { id: 'collections', label: 'Collections', content: buildCollectionsTab },
      { id: 'reconciliation', label: 'Reconciliation', content: buildReconciliationTab },
      { id: 'withdrawals', label: 'Withdrawals', content: buildWithdrawalsTab },
      { id: 'continuity', label: 'Continuity', content: buildContinuityTab }
    ]
  });
}
