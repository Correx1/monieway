import {
  openModal,
  renderButton,
  renderCheckbox,
  renderFormField,
  renderInput,
  renderMoneyInput,
  renderSearchableSelect,
  renderSelect,
  renderSwitch
} from '../components/index.js';
import { APP_CONFIG } from '../core/config.js';
import { formatPhone } from '../core/format.js';
import { toast } from '../core/ui.js';
import { agentsService, customersService, settingsService } from '../services/index.js';
import { isValidNigerianPhone, normalizeNigerianPhone } from './customer-modals.js';

const COMMISSION_MODELS = [
  { value: 'percentage', label: 'Percentage of collections (%)' },
  { value: 'flat_per_day', label: 'Flat amount per active day (NGN)' },
  { value: 'flat_per_customer', label: 'Flat amount per new customer (NGN)' },
  { value: 'tiered', label: 'Tiered percentage (from Settings)' },
  { value: 'salary', label: 'Fixed salary (NGN)' },
  { value: 'none', label: 'None (no commission)' }
];

function buildOverrideObject(model, numericVal) {
  const val = Number(numericVal || 0);
  if (model === 'percentage') return { model, ratePercent: val };
  if (model === 'flat_per_day') return { model, flatPerDay: val };
  if (model === 'flat_per_customer') return { model, flatPerNewCustomer: val };
  if (model === 'salary') return { model, salaryAmount: val };
  return { model };
}

function getOverrideNumericValue(override, commissionSettings = {}) {
  if (!override) return commissionSettings?.ratePercent ?? 0;
  if (override.model === 'percentage') return override.ratePercent ?? commissionSettings?.ratePercent ?? 0;
  if (override.model === 'flat_per_day') return override.flatPerDay ?? commissionSettings?.flatPerDay ?? 0;
  if (override.model === 'flat_per_customer') return override.flatPerNewCustomer ?? commissionSettings?.flatPerNewCustomer ?? 0;
  if (override.model === 'salary') return override.salaryAmount ?? commissionSettings?.salaryAmount ?? 0;
  return 0;
}

/**
 * Add or Edit Agent modal with region, device policy placeholder, target, status, and commission override.
 */
export async function openAgentFormModal({ agent = null, onSaved } = {}) {
  const [collectionRules, commissionSettings] = await Promise.all([
    settingsService.getGroup('collectionRules'),
    settingsService.getGroup('commission')
  ]);
  const defaultTarget = Number(collectionRules?.defaultAgentDailyTarget || 0);

  const isEdit = Boolean(agent);
  const nameInput = renderInput({ value: agent?.name || '', placeholder: 'Full name' });
  const phoneInput = renderInput({ type: 'tel', value: agent?.phone || '', placeholder: '0803 100 0001' });
  const zoneInput = renderInput({ value: agent?.zone || '', placeholder: 'e.g. Cable Point & Ogbeogonogo' });
  const regionInput = renderInput({ value: agent?.region || APP_CONFIG.defaultRegion });
  const deviceInput = renderInput({
    value: agent?.devicePolicy || APP_CONFIG.defaultDevicePolicy,
    placeholder: 'Device binding policy'
  });
  const targetMoney = renderMoneyInput({ value: agent?.dailyTarget ?? defaultTarget });
  const statusSelect = renderSelect({
    value: agent?.status || 'active',
    options: [
      { value: 'active', label: 'Active' },
      { value: 'inactive', label: 'Inactive (paused)' }
    ]
  });

  let useOverride = Boolean(agent?.commissionOverride);
  let overrideModel = agent?.commissionOverride?.model || commissionSettings?.defaultModel || 'percentage';
  const overrideRateInput = renderInput({
    type: 'number',
    value: String(getOverrideNumericValue(agent?.commissionOverride, commissionSettings)),
    attrs: { step: '0.1', min: '0' }
  });

  const overrideModelSelect = renderSelect({
    value: overrideModel,
    options: COMMISSION_MODELS,
    onChange: (val) => {
      overrideModel = val;
      rateFieldWrap.classList.toggle('hidden', val === 'tiered' || val === 'none');
    }
  });

  const rateFieldWrap = renderFormField({
    label: 'Override rate / amount',
    hint: 'Percentage (%) or fixed Naira depending on model',
    control: overrideRateInput
  });
  rateFieldWrap.classList.toggle('hidden', overrideModel === 'tiered' || overrideModel === 'none');

  const overridePanel = document.createElement('div');
  overridePanel.className = `grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border ${useOverride ? '' : 'hidden'}`;
  overridePanel.append(
    renderFormField({ label: 'Override commission model', control: overrideModelSelect }),
    rateFieldWrap
  );

  const overrideBox = document.createElement('div');
  overrideBox.className = 'border border-border rounded-[var(--radius)] p-3 bg-surface-muted space-y-2';
  overrideBox.append(
    renderSwitch({
      label: 'Custom commission override',
      hint: 'Overrides global commission settings for this agent.',
      checked: useOverride,
      onChange: (checked) => {
        useOverride = checked;
        overridePanel.classList.toggle('hidden', !checked);
      }
    }),
    overridePanel
  );

  const errEl = document.createElement('p');
  errEl.className = 'field-error hidden';

  const form = document.createElement('div');
  form.className = 'space-y-4';

  const makeSection = (heading, children) => {
    const sec = document.createElement('div');
    sec.className = 'p-3.5 rounded-[var(--radius)] border border-border bg-surface-muted/30 space-y-3';
    const title = document.createElement('div');
    title.className = 'text-[11.5px] font-semibold uppercase tracking-wider text-text-muted';
    title.textContent = heading;
    sec.append(title, ...children);
    return sec;
  };

  const rowIdentity = document.createElement('div');
  rowIdentity.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
  rowIdentity.append(
    renderFormField({ label: 'Agent full name', required: true, control: nameInput }),
    renderFormField({ label: 'Phone number', required: true, control: phoneInput })
  );

  const rowTerritory = document.createElement('div');
  rowTerritory.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
  rowTerritory.append(
    renderFormField({ label: 'Collection zone', control: zoneInput }),
    renderFormField({ label: 'Region', hint: 'Single region for Phase 1', control: regionInput })
  );

  const rowTargets = document.createElement('div');
  rowTargets.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
  rowTargets.append(
    renderFormField({ label: 'Daily collection target', required: true, control: targetMoney.element }),
    renderFormField({ label: 'Account status', control: statusSelect })
  );

  form.append(
    makeSection('Identity & territory', [rowIdentity, rowTerritory]),
    makeSection('Target, status & device', [
      rowTargets,
      renderFormField({
        label: 'Device policy (placeholder)',
        hint: 'Deferred to backend device enforcement',
        control: deviceInput
      })
    ]),
    overrideBox,
    errEl
  );

  const saveBtn = renderButton({
    label: isEdit ? 'Save changes' : 'Create agent',
    variant: 'primary',
    size: 'sm',
    onClick: async () => {
      errEl.classList.add('hidden');
      const name = nameInput.value.trim();
      const phone = normalizeNigerianPhone(phoneInput.value);
      const dailyTarget = targetMoney.getValue();

      if (!name) {
        errEl.textContent = 'Agent name is required.';
        errEl.classList.remove('hidden');
        return;
      }
      if (!isValidNigerianPhone(phone)) {
        errEl.textContent = 'Enter a valid Nigerian phone number.';
        errEl.classList.remove('hidden');
        return;
      }
      if (!dailyTarget || dailyTarget <= 0) {
        errEl.textContent = 'Enter a positive daily target.';
        errEl.classList.remove('hidden');
        return;
      }

      const payload = {
        name,
        phone,
        zone: zoneInput.value.trim(),
        region: regionInput.value.trim() || APP_CONFIG.defaultRegion,
        devicePolicy: deviceInput.value.trim() || APP_CONFIG.defaultDevicePolicy,
        dailyTarget,
        status: statusSelect.value,
        commissionOverride: useOverride ? buildOverrideObject(overrideModel, overrideRateInput.value) : null
      };

      saveBtn.disabled = true;
      try {
        const saved = isEdit
          ? await agentsService.update(agent.id, payload)
          : await agentsService.create(payload);
        modal.close();
        toast.success(isEdit ? 'Agent updated' : 'Agent created');
        onSaved?.(saved);
      } catch (err) {
        errEl.textContent = err?.message || 'Unable to save agent.';
        errEl.classList.remove('hidden');
        saveBtn.disabled = false;
      }
    }
  });

  const modal = openModal({
    title: isEdit ? `Edit agent — ${agent.name}` : 'Add field agent',
    size: 'lg',
    content: form,
    footer: [
      renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
      saveBtn
    ]
  });
}

/**
 * Quick Set Daily Target modal.
 */
export async function openSetTargetModal({ agent, onSaved }) {
  const collectionRules = await settingsService.getGroup('collectionRules');
  const defaultTarget = Number(collectionRules?.defaultAgentDailyTarget || 0);
  const targetMoney = renderMoneyInput({ value: agent.dailyTarget || defaultTarget });
  const errEl = document.createElement('p');
  errEl.className = 'field-error hidden';

  const body = document.createElement('div');
  body.className = 'space-y-3';
  body.append(
    renderFormField({ label: `Daily target for ${agent.name}`, required: true, control: targetMoney.element }),
    errEl
  );

  const saveBtn = renderButton({
    label: 'Update target',
    variant: 'primary',
    size: 'sm',
    onClick: async () => {
      const val = targetMoney.getValue();
      if (!val || val <= 0) {
        errEl.textContent = 'Enter a positive daily target.';
        errEl.classList.remove('hidden');
        return;
      }
      saveBtn.disabled = true;
      await agentsService.update(agent.id, { dailyTarget: val });
      modal.close();
      toast('Daily target updated');
      onSaved?.();
    }
  });

  const modal = openModal({
    title: 'Set daily target',
    size: 'sm',
    content: body,
    footer: [
      renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
      saveBtn
    ]
  });
}

/**
 * Bulk reassign customers from an agent to another active agent.
 */
export async function openBulkReassignFromAgentModal({ agent, agents = [], onSaved }) {
  const cusRes = await customersService.list({ filters: { agentId: agent.id }, pageSize: Infinity });
  const customers = cusRes.items || [];
  if (customers.length === 0) {
    toast.error(`${agent.name} has no assigned customers.`);
    return;
  }

  const otherAgents = agents.filter((a) => a.id !== agent.id && a.status === 'active');
  if (otherAgents.length === 0) {
    toast.error('No other active agents available to reassign to.');
    return;
  }

  const targetSelect = renderSearchableSelect({
    value: otherAgents[0].id,
    options: otherAgents.map((a) => ({ value: a.id, label: `${a.name} — ${a.zone}` }))
  });

  const selectedIds = new Set(customers.map((c) => c.id));
  const listWrap = document.createElement('div');
  listWrap.className = 'max-h-56 overflow-y-auto border border-border rounded-[var(--radius)] divide-y divide-border p-2 space-y-1';

  for (const c of customers) {
    const row = document.createElement('div');
    row.className = 'py-1';
    row.appendChild(renderCheckbox({
      label: `${c.name} (${formatPhone(c.phone)})`,
      checked: true,
      onChange: (checked) => {
        if (checked) selectedIds.add(c.id);
        else selectedIds.delete(c.id);
      }
    }));
    listWrap.appendChild(row);
  }

  const errEl = document.createElement('p');
  errEl.className = 'field-error hidden';

  const body = document.createElement('div');
  body.className = 'space-y-3';
  body.append(
    renderFormField({ label: 'Reassign selected customers to', required: true, control: targetSelect.element }),
    renderFormField({ label: `Customers currently under ${agent.name} (${customers.length})`, control: listWrap }),
    errEl
  );

  const saveBtn = renderButton({
    label: 'Reassign customers',
    variant: 'primary',
    size: 'sm',
    onClick: async () => {
      const targetId = targetSelect.getValue();
      if (!targetId || selectedIds.size === 0) {
        errEl.textContent = 'Select a target agent and at least one customer.';
        errEl.classList.remove('hidden');
        return;
      }
      saveBtn.disabled = true;
      await customersService.bulkReassignAgent(Array.from(selectedIds), targetId);
      modal.close();
      toast(`Reassigned ${selectedIds.size} customer${selectedIds.size === 1 ? '' : 's'}`);
      onSaved?.();
    }
  });

  const modal = openModal({
    title: 'Bulk reassign customers',
    size: 'md',
    content: body,
    footer: [
      renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
      saveBtn
    ]
  });
}
