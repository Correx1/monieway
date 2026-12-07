import {
  openModal,
  renderButton,
  renderDateInput,
  renderFormField,
  renderInput,
  renderMoneyInput,
  renderSearchableSelect,
  renderSelect,
  renderTextarea
} from '../components/index.js';
import { formatBookletId, formatDate, formatMoney } from '../core/format.js';
import { toast } from '../core/ui.js';
import { bookletsService, customersService, settingsService } from '../services/index.js';

export const ID_TYPE_OPTIONS = [
  { value: 'NIN Slip', label: 'NIN Slip' },
  { value: 'National ID', label: 'National ID' },
  { value: 'Voter Card', label: 'Voter Card' },
  { value: 'Driver Licence', label: 'Driver Licence' },
  { value: 'International Passport', label: 'International Passport' }
];

export const KIN_RELATIONSHIP_OPTIONS = [
  { value: 'Spouse', label: 'Spouse' },
  { value: 'Sibling', label: 'Sibling' },
  { value: 'Parent', label: 'Parent' },
  { value: 'Child', label: 'Child' },
  { value: 'Cousin', label: 'Cousin' },
  { value: 'Other', label: 'Other' }
];

/**
 * Validate Nigerian mobile numbers (080/081/070/090/091 or +234 prefix).
 */
export function isValidNigerianPhone(phone) {
  const digits = String(phone || '').replace(/[\s-]/g, '');
  return /^(0[789][01]\d{8}|\+?234[789][01]\d{8})$/.test(digits);
}

/**
 * Normalize Nigerian phone string by stripping spaces/hyphens.
 */
export function normalizeNigerianPhone(phone) {
  return String(phone || '').replace(/[\s-]/g, '').trim();
}

/**
 * Shared Edit Customer modal used by both Customer List and Customer Detail.
 */
export function openEditCustomerModal({ customer, onSaved }) {
  const nameInput = renderInput({ value: customer.name || '' });
  const phoneInput = renderInput({ type: 'tel', value: customer.phone || '' });
  const addressInput = renderTextarea({ value: customer.address || '', rows: 2 });
  const idTypeSelect = renderSelect({ options: ID_TYPE_OPTIONS, value: customer.idType || '', placeholder: 'Select ID type' });
  const idNumInput = renderInput({ value: customer.idNumber || '' });
  const bvnInput = renderInput({ value: customer.bvnNin || '' });
  const kinNameInput = renderInput({ value: customer.nextOfKin?.name || '' });
  const kinPhoneInput = renderInput({ type: 'tel', value: customer.nextOfKin?.phone || '' });
  const kinRelSelect = renderSelect({
    options: KIN_RELATIONSHIP_OPTIONS,
    value: customer.nextOfKin?.relationship || '',
    placeholder: 'Relationship'
  });

  const errorBanner = document.createElement('p');
  errorBanner.className = 'field-error hidden';

  const form = document.createElement('form');
  form.className = 'space-y-3';
  form.append(
    renderFormField({ label: 'Full name', required: true, control: nameInput }),
    renderFormField({ label: 'Phone number', required: true, control: phoneInput }),
    renderFormField({ label: 'Address', required: true, control: addressInput }),
    (() => {
      const grid = document.createElement('div');
      grid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
      grid.append(
        renderFormField({ label: 'ID type', control: idTypeSelect }),
        renderFormField({ label: 'ID number', control: idNumInput })
      );
      return grid;
    })(),
    renderFormField({ label: 'BVN / NIN', control: bvnInput }),
    (() => {
      const grid = document.createElement('div');
      grid.className = 'grid grid-cols-1 sm:grid-cols-3 gap-3';
      grid.append(
        renderFormField({ label: 'Next of kin', required: true, control: kinNameInput }),
        renderFormField({ label: 'Kin phone', required: true, control: kinPhoneInput }),
        renderFormField({ label: 'Relationship', control: kinRelSelect })
      );
      return grid;
    })(),
    errorBanner
  );

  const saveBtn = renderButton({
    label: 'Save changes',
    variant: 'primary',
    size: 'sm',
    onClick: async () => {
      errorBanner.classList.add('hidden');
      const name = nameInput.value.trim();
      const phone = normalizeNigerianPhone(phoneInput.value);
      const address = addressInput.value.trim();
      const kinName = kinNameInput.value.trim();
      const kinPhone = normalizeNigerianPhone(kinPhoneInput.value);

      if (!name || !address || !kinName) {
        errorBanner.textContent = 'Name, address and next of kin name are required.';
        errorBanner.classList.remove('hidden');
        return;
      }
      if (!isValidNigerianPhone(phone)) {
        errorBanner.textContent = 'Enter a valid Nigerian phone number (e.g. 0803 123 4567).';
        errorBanner.classList.remove('hidden');
        return;
      }
      if (!isValidNigerianPhone(kinPhone)) {
        errorBanner.textContent = 'Enter a valid Nigerian phone number for next of kin.';
        errorBanner.classList.remove('hidden');
        return;
      }

      saveBtn.disabled = true;
      try {
        const updated = await customersService.update(customer.id, {
          name,
          phone,
          address,
          idType: idTypeSelect.value,
          idNumber: idNumInput.value.trim(),
          bvnNin: bvnInput.value.trim(),
          nextOfKin: {
            name: kinName,
            phone: kinPhone,
            relationship: kinRelSelect.value
          }
        });
        modal.close();
        toast('Customer updated');
        onSaved?.(updated);
      } catch (err) {
        errorBanner.textContent = err?.message || 'Unable to update customer.';
        errorBanner.classList.remove('hidden');
        saveBtn.disabled = false;
      }
    }
  });

  const modal = openModal({
    title: 'Edit customer',
    size: 'lg',
    content: form,
    footer: [
      renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
      saveBtn
    ]
  });
}

/**
 * Shared Reassign Agent modal for single or bulk customer assignment.
 */
export function openReassignAgentModal({ customerIds = [], currentAgentId = '', customerName = '', agents = [], onSaved }) {
  const selectCtrl = renderSearchableSelect({
    value: currentAgentId || '',
    placeholder: 'Choose field agent',
    options: agents.map((a) => ({ value: a.id, label: `${a.name} — ${a.zone}` }))
  });

  const errEl = document.createElement('p');
  errEl.className = 'field-error hidden';

  const body = document.createElement('div');
  body.className = 'space-y-3';
  const desc = document.createElement('p');
  desc.className = 'text-[13px] text-text-muted';
  desc.textContent = customerIds.length > 1
    ? `Select the agent who will manage these ${customerIds.length} selected customers.`
    : `Assign a new field agent for ${customerName || 'this customer'}.`;

  body.append(desc, renderFormField({ label: 'Field agent', required: true, control: selectCtrl.element }), errEl);

  const saveBtn = renderButton({
    label: 'Reassign agent',
    variant: 'primary',
    size: 'sm',
    onClick: async () => {
      const nextAgentId = selectCtrl.getValue();
      if (!nextAgentId) {
        errEl.textContent = 'Select an agent.';
        errEl.classList.remove('hidden');
        return;
      }
      saveBtn.disabled = true;
      try {
        if (customerIds.length > 1) {
          await customersService.bulkReassignAgent(customerIds, nextAgentId);
        } else {
          await customersService.reassignAgent(customerIds[0], nextAgentId);
        }
        modal.close();
        toast('Agent reassigned');
        onSaved?.();
      } catch (err) {
        errEl.textContent = err?.message || 'Unable to reassign agent.';
        errEl.classList.remove('hidden');
        saveBtn.disabled = false;
      }
    }
  });

  const modal = openModal({
    title: 'Reassign field agent',
    size: 'sm',
    content: body,
    footer: [
      renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
      saveBtn
    ]
  });
}

/**
 * Count working days between startDate and endDate using configured company.workingDays.
 */
function countWorkingDays(startStr, endStr, workingDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']) {
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const start = new Date(startStr);
  const end = new Date(endStr);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return 0;
  let count = 0;
  const cursor = new Date(start);
  while (cursor <= end && count < 2000) {
    if (workingDays.includes(names[cursor.getDay()])) count += 1;
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
}

/**
 * Shared Add-Booklet configuration form used in both Customer Onboarding and Customer Detail.
 * Handles Target Save computed daily amount, Group Save members, Business Float ceiling,
 * and live Settings-driven interest + maturity preview.
 */
export async function createBookletPlanForm({ unusedBooklets = [], preferredBookletId = '', agentId = null, settingsMap = null } = {}) {
  const settings = settingsMap || await settingsService.getAll();
  const packages = (settings.packages || []).filter((p) => p.active !== false);
  const terms = settings.terms?.items || [];
  const workingDays = settings.company?.workingDays || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const bookletLabel = settings.labels?.booklet || 'Booklet';
  const interestLabel = settings.labels?.interest || 'Interest';
  const todayStr = new Date().toISOString().slice(0, 10);

  let defaultBookletId = preferredBookletId;
  if (!defaultBookletId) {
    const next = await bookletsService.getNextUnusedForAgent(agentId);
    defaultBookletId = next?.id || unusedBooklets[0]?.id || '';
  }

  const bookletSelect = renderSearchableSelect({
    value: defaultBookletId,
    placeholder: `Choose unused ${bookletLabel.toLowerCase()}`,
    options: unusedBooklets.map((b) => ({
      value: b.id,
      label: `${formatBookletId(b.id)} (${b.agentName || 'Head Office'})`
    }))
  });

  const pkgSelect = renderSelect({
    value: packages[0]?.id || '',
    options: packages.map((p) => ({ value: p.id, label: p.name }))
  });

  const termSelect = renderSelect({
    value: String(terms[1]?.months || terms[0]?.months || 6),
    options: terms.map((t) => ({ value: String(t.months), label: t.label }))
  });

  const startInput = renderDateInput({ value: todayStr });
  const dailyMoney = renderMoneyInput({ value: 2000 });

  // Target Save fields
  const defaultDeadline = (() => {
    const d = new Date(todayStr);
    d.setMonth(d.getMonth() + Number(termSelect.value || 6));
    return d.toISOString().slice(0, 10);
  })();
  const goalTitleInput = renderInput({ placeholder: 'e.g. Shop rent renewal' });
  const goalAmountMoney = renderMoneyInput({ value: 250000 });
  const goalDeadlineInput = renderDateInput({ value: defaultDeadline });
  const targetHint = document.createElement('p');
  targetHint.className = 'text-[12px] text-text-muted sm:col-span-3';

  const goalWrap = document.createElement('div');
  goalWrap.className = 'hidden grid-cols-1 sm:grid-cols-3 gap-3';
  goalWrap.append(
    renderFormField({ label: 'Goal title', control: goalTitleInput }),
    renderFormField({ label: 'Target amount', control: goalAmountMoney.element }),
    renderFormField({ label: 'Target deadline', control: goalDeadlineInput }),
    targetHint
  );

  // Group Save fields
  const membersInput = renderInput({ placeholder: 'Comma-separated member names' });
  const membersHint = document.createElement('p');
  membersHint.className = 'field-hint';
  const membersWrap = document.createElement('div');
  membersWrap.className = 'hidden';
  membersWrap.append(
    renderFormField({ label: 'Group members', control: membersInput }),
    membersHint
  );

  // Business Float notice
  const floatNotice = document.createElement('div');
  floatNotice.className = 'hidden p-2.5 bg-surface-muted border border-border rounded-[var(--radius)] text-[12px] text-text-muted';

  // Live Maturity & Interest preview
  const previewLine = document.createElement('div');
  previewLine.className = 'p-3 bg-surface-muted border border-border rounded-[var(--radius)] text-[13px] text-text space-y-1';

  const isTargetPkg = (pkg) => pkg?.id === 'target_save' || pkg?.category === 'Goal-based' || pkg?.type === 'Goal-based';
  const isGroupPkg = (pkg) => pkg?.id === 'group_save' || pkg?.category === 'Group' || pkg?.type === 'Group';
  const isFloatPkg = (pkg) => pkg?.id === 'business_float' || pkg?.category === 'Trader-focused' || pkg?.type === 'Trader-focused';
  const selectedPkg = () => packages.find((p) => p.id === pkgSelect.value);

  const recomputeTargetDaily = () => {
    if (!isTargetPkg(selectedPkg())) return;
    const goalAmt = goalAmountMoney.getValue() || 0;
    const start = startInput.value || todayStr;
    const deadline = goalDeadlineInput.value || defaultDeadline;
    const days = countWorkingDays(start, deadline, workingDays);
    if (goalAmt > 0 && days > 0) {
      const computedDaily = Math.ceil(goalAmt / days / 100) * 100;
      dailyMoney.setValue(computedDaily);
      targetHint.textContent = `Computed daily amount: ${formatMoney(computedDaily)} across ${days} working days.`;
    } else {
      targetHint.textContent = 'Set target amount and future deadline to compute daily amount.';
    }
  };

  const updatePreview = async () => {
    const pkgId = pkgSelect.value;
    const pkgCfg = packages.find((p) => p.id === pkgId);
    const months = Number(termSelect.value || 3);
    const start = startInput.value || todayStr;
    const daily = dailyMoney.getValue() || 0;

    const targetMode = isTargetPkg(pkgCfg);
    const groupMode = isGroupPkg(pkgCfg);
    const floatMode = isFloatPkg(pkgCfg) || Boolean(pkgCfg?.dailyCeiling);

    goalWrap.classList.toggle('hidden', !targetMode);
    goalWrap.classList.toggle('grid', targetMode);
    membersWrap.classList.toggle('hidden', !groupMode);
    floatNotice.classList.toggle('hidden', !floatMode);

    if (groupMode) {
      membersHint.textContent = pkgCfg?.maxMembers
        ? `Maximum ${pkgCfg.maxMembers} members configured in Settings.`
        : 'Group member limit is currently unrestricted in Settings.';
    }

    if (floatMode) {
      floatNotice.textContent = pkgCfg?.dailyCeiling
        ? `${pkgCfg?.name || 'Package'} daily ceiling: ${formatMoney(pkgCfg.dailyCeiling)}`
        : `${pkgCfg?.name || 'Package'} daily ceiling is not set yet in Settings.`;
    }

    const estimatedDeposits = countWorkingDays(start, (() => {
      const d = new Date(start);
      d.setMonth(d.getMonth() + months);
      return d.toISOString().slice(0, 10);
    })(), workingDays) || months * 26;
    const projectedPrincipal = daily * estimatedDeposits;

    const sim = await settingsService.simulateInterest({
      principal: projectedPrincipal,
      packageId: pkgId,
      termMonths: months,
      isMatured: true
    });

    const matDate = new Date(start);
    matDate.setMonth(matDate.getMonth() + months);
    const matStr = Number.isNaN(matDate.getTime()) ? '—' : formatDate(matDate.toISOString().slice(0, 10));

    previewLine.innerHTML = `
      <div class="font-medium">Maturity: ${matStr} · Configured ${interestLabel.toLowerCase()} rate: ${sim.ratePercent}%</div>
      <div class="text-[12px] text-text-muted tabular-nums">Projected principal (${estimatedDeposits} working days): ${formatMoney(projectedPrincipal)} · Projected ${interestLabel.toLowerCase()}: ${formatMoney(sim.interestEarned)}</div>
    `;
  };

  pkgSelect.addEventListener('change', () => {
    if (isTargetPkg(selectedPkg())) recomputeTargetDaily();
    updatePreview();
  });
  termSelect.addEventListener('change', updatePreview);
  startInput.addEventListener('change', () => {
    recomputeTargetDaily();
    updatePreview();
  });
  goalDeadlineInput.addEventListener('change', () => {
    recomputeTargetDaily();
    updatePreview();
  });
  goalAmountMoney.input.addEventListener('input', () => {
    recomputeTargetDaily();
    updatePreview();
  });
  dailyMoney.input.addEventListener('input', updatePreview);

  await updatePreview();

  const container = document.createElement('div');
  container.className = 'space-y-3';
  container.append(
    renderFormField({ label: `${bookletLabel} ID`, required: true, control: bookletSelect.element }),
    (() => {
      const grid = document.createElement('div');
      grid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
      grid.append(
        renderFormField({ label: 'Package', required: true, control: pkgSelect }),
        renderFormField({ label: 'Savings term', required: true, control: termSelect })
      );
      return grid;
    })(),
    (() => {
      const grid = document.createElement('div');
      grid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
      grid.append(
        renderFormField({ label: 'Start date', required: true, control: startInput }),
        renderFormField({ label: 'Daily amount', required: true, control: dailyMoney.element })
      );
      return grid;
    })(),
    goalWrap,
    membersWrap,
    floatNotice,
    previewLine
  );

  return {
    element: container,
    validate() {
      const bookletId = bookletSelect.getValue();
      const amount = dailyMoney.getValue();
      const pkgId = pkgSelect.value;
      const pkgCfg = packages.find((p) => p.id === pkgId);
      if (!bookletId) return `Select an unused ${bookletLabel.toLowerCase()}.`;
      if (!amount || amount <= 0) return 'Enter a positive daily amount.';
      if (pkgCfg?.dailyCeiling && amount > Number(pkgCfg.dailyCeiling)) {
        return `Daily amount exceeds ${pkgCfg.name} ceiling of ${formatMoney(pkgCfg.dailyCeiling)}.`;
      }
      if (isGroupPkg(pkgCfg) && pkgCfg?.maxMembers) {
        const count = membersInput.value.split(',').map((s) => s.trim()).filter(Boolean).length;
        if (count > Number(pkgCfg.maxMembers)) {
          return `Maximum ${pkgCfg.maxMembers} group members allowed.`;
        }
      }
      return '';
    },
    getValue() {
      const pkgId = pkgSelect.value;
      const pkgCfg = packages.find((p) => p.id === pkgId);
      return {
        bookletId: bookletSelect.getValue(),
        packageId: pkgId,
        termMonths: Number(termSelect.value),
        startDate: startInput.value || todayStr,
        dailyAmount: Number(dailyMoney.getValue() || 0),
        targetGoal: isTargetPkg(pkgCfg)
          ? {
              title: goalTitleInput.value.trim() || 'Savings Goal',
              targetAmount: goalAmountMoney.getValue() || 0,
              deadline: goalDeadlineInput.value || defaultDeadline
            }
          : null,
        members: isGroupPkg(pkgCfg)
          ? membersInput.value.split(',').map((s) => s.trim()).filter(Boolean).map((name) => ({ name }))
          : []
      };
    }
  };
}

/**
 * Modal to assign a new unused booklet to an existing customer account.
 */
export async function openAddBookletModal({ customer, accountId, onSaved }) {
  const [settingsMap, unusedRes] = await Promise.all([
    settingsService.getAll(),
    bookletsService.list({ filters: { status: 'unused' }, pageSize: 100 })
  ]);

  const unused = unusedRes.items || [];
  if (unused.length === 0) {
    toast.error('No unused booklets available in stock. Generate a new batch first.');
    return;
  }

  const bookletLabel = settingsMap.labels?.booklet || 'Booklet';
  const planForm = await createBookletPlanForm({
    unusedBooklets: unused,
    agentId: customer.agentId,
    settingsMap
  });

  const errEl = document.createElement('p');
  errEl.className = 'field-error hidden';

  const body = document.createElement('div');
  body.className = 'space-y-3';
  body.append(planForm.element, errEl);

  const saveBtn = renderButton({
    label: `Assign ${bookletLabel.toLowerCase()}`,
    variant: 'primary',
    size: 'sm',
    onClick: async () => {
      errEl.classList.add('hidden');
      const errMsg = planForm.validate();
      if (errMsg) {
        errEl.textContent = errMsg;
        errEl.classList.remove('hidden');
        return;
      }

      saveBtn.disabled = true;
      try {
        const assigned = await bookletsService.assignBookletToAccount({
          accountId,
          ...planForm.getValue()
        });
        modal.close();
        toast(`${bookletLabel} ${assigned.id} assigned`);
        onSaved?.(assigned);
      } catch (err) {
        errEl.textContent = err?.message || 'Unable to assign booklet.';
        errEl.classList.remove('hidden');
        saveBtn.disabled = false;
      }
    }
  });

  const modal = openModal({
    title: `Add ${bookletLabel.toLowerCase()} for ${customer.name}`,
    size: 'md',
    content: body,
    footer: [
      renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
      saveBtn
    ]
  });
}
