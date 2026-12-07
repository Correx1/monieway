import dayjs from 'dayjs';
import {
  renderButton,
  renderDateInput,
  renderFormField,
  renderInput,
  renderKvList,
  renderMoneyInput,
  renderSelect
} from '../../components/index.js';
import { t } from '../../core/config.js';
import { escapeHtml, formatMoney } from '../../core/format.js';
import { can } from '../../core/rbac.js';
import { toast } from '../../core/ui.js';
import { agentsService, authService, settingsService } from '../../services/index.js';
import { renderSettingsHeader } from './shared.js';

const COMMISSION_MODELS = [
  { value: 'percentage', label: 'Percentage of collections (%)' },
  { value: 'flat_per_day', label: 'Flat rate per active collection day (₦)' },
  { value: 'flat_per_customer', label: 'Flat bonus per new customer (₦)' },
  { value: 'tiered', label: 'Tiered by daily collected amount' },
  { value: 'salary', label: 'Fixed salary (₦)' },
  { value: 'none', label: 'None (no commission)' }
];

const PAYOUT_FREQUENCIES = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'biweekly', label: 'Every 2 weeks' },
  { value: 'monthly', label: 'Monthly' }
];

function summarizeOverrideRule(rule) {
  if (!rule) return '—';
  const m = rule.model || 'percentage';
  if (m === 'percentage') return `${rule.ratePercent ?? 0}% of collections`;
  if (m === 'flat_per_day') return `${formatMoney(rule.flatPerDay ?? 0)} / day`;
  if (m === 'flat_per_customer') return `${formatMoney(rule.flatPerNewCustomer ?? 0)} / new customer`;
  if (m === 'salary') return `Salary ${formatMoney(rule.salaryAmount ?? 0)}`;
  if (m === 'tiered') return 'Uses tiered schedule';
  if (m === 'none') return 'No commission';
  return m;
}

export async function renderCommissionSettings({ session }) {
  const canEdit = can('settings.commission.edit', session);
  const [group, agentsRes, rolesList] = await Promise.all([
    settingsService.getGroupWithMeta('commission'),
    agentsService.list({ pageSize: Infinity }),
    authService.listRoles()
  ]);

  const draft = structuredClone(group.value || {});
  if (!Array.isArray(draft.tiers)) draft.tiers = [];
  if (!draft.agentOverrides) draft.agentOverrides = {};
  if (!draft.roleOverrides) draft.roleOverrides = {};

  const agents = agentsRes.items || [];
  const roles = rolesList || [];
  const agentMap = new Map(agents.map((a) => [a.id, a]));
  const roleMap = new Map(roles.map((r) => [r.id, r]));

  const container = document.createElement('div');
  container.className = 'space-y-6';

  const configCard = document.createElement('section');
  const overridesCard = document.createElement('section');
  const simCard = document.createElement('section');
  container.append(configCard, overridesCard, simCard);

  let headerRef = null;

  function renderConfigCard() {
    configCard.className = 'card space-y-5';
    configCard.innerHTML = '';

    headerRef = renderSettingsHeader({
      title: `${t('agent') || 'Agent'} commission rules`,
      description: 'Default commission model, rates, tiered daily collection schedule and payout cadence.',
      meta: group,
      canEdit
    });
    configCard.appendChild(headerRef.element);

    const row1 = document.createElement('div');
    row1.className = 'grid grid-cols-1 sm:grid-cols-2 gap-4';

    const modelSel = renderSelect({
      value: draft.defaultModel || 'percentage',
      disabled: !canEdit,
      options: COMMISSION_MODELS,
      onChange: (val) => {
        draft.defaultModel = val;
        syncModelPanels();
        runSimulator();
      }
    });

    const freqSel = renderSelect({
      value: draft.payoutFrequency || 'monthly',
      disabled: !canEdit,
      options: PAYOUT_FREQUENCIES,
      onChange: (val) => {
        draft.payoutFrequency = val;
      }
    });

    row1.append(
      renderFormField({ label: 'Default commission model', control: modelSel }),
      renderFormField({ label: 'Payout frequency', control: freqSel })
    );
    configCard.appendChild(row1);

    const rateFieldsWrap = document.createElement('div');
    configCard.appendChild(rateFieldsWrap);

    function syncModelPanels() {
      rateFieldsWrap.innerHTML = '';
      const m = draft.defaultModel || 'percentage';

      if (m === 'percentage') {
        const pctIn = renderInput({
          type: 'number',
          value: String(draft.ratePercent ?? 0),
          disabled: !canEdit,
          attrs: { min: '0', max: '100', step: '0.1' },
          onInput: (v) => { draft.ratePercent = Number(v || 0); runSimulator(); }
        });
        rateFieldsWrap.appendChild(renderFormField({
          label: 'Commission percentage (%)',
          hint: 'Applied to total verified collections in the period.',
          control: pctIn
        }));
      } else if (m === 'flat_per_day') {
        const flatDayIn = renderMoneyInput({
          value: draft.flatPerDay ?? 0,
          disabled: !canEdit,
          onChange: (v) => { draft.flatPerDay = Number(v || 0); runSimulator(); }
        });
        rateFieldsWrap.appendChild(renderFormField({
          label: 'Flat amount per active day (₦)',
          control: flatDayIn.element
        }));
      } else if (m === 'flat_per_customer') {
        const flatCusIn = renderMoneyInput({
          value: draft.flatPerNewCustomer ?? 0,
          disabled: !canEdit,
          onChange: (v) => { draft.flatPerNewCustomer = Number(v || 0); runSimulator(); }
        });
        rateFieldsWrap.appendChild(renderFormField({
          label: 'Flat bonus per onboarded customer (₦)',
          control: flatCusIn.element
        }));
      } else if (m === 'salary') {
        const salIn = renderMoneyInput({
          value: draft.salaryAmount ?? 0,
          disabled: !canEdit,
          onChange: (v) => { draft.salaryAmount = Number(v || 0); runSimulator(); }
        });
        rateFieldsWrap.appendChild(renderFormField({
          label: 'Fixed period salary (₦)',
          control: salIn.element
        }));
      } else if (m === 'tiered') {
        const tierSection = document.createElement('div');
        tierSection.className = 'space-y-2';
        tierSection.innerHTML = '<div class="text-[13px] font-medium text-text">Daily collection tiers</div>';

        const wrap = document.createElement('div');
        wrap.className = 'border border-border rounded-[var(--radius)] overflow-x-auto';
        const tbl = document.createElement('table');
        tbl.className = 'table';
        tbl.innerHTML = `
          <thead>
            <tr>
              <th>Min daily collected (₦)</th>
              <th>Max daily collected (₦)</th>
              <th>Rate (%)</th>
              ${canEdit ? '<th class="text-right">Remove</th>' : ''}
            </tr>
          </thead>
          <tbody></tbody>
        `;
        const tbody = tbl.querySelector('tbody');

        draft.tiers.forEach((tier, idx) => {
          const tr = document.createElement('tr');
          const minIn = renderMoneyInput({
            value: tier.min ?? 0,
            disabled: !canEdit,
            onChange: (v) => { tier.min = Number(v || 0); runSimulator(); }
          });
          const maxIn = renderMoneyInput({
            value: tier.max ?? '',
            disabled: !canEdit,
            onChange: (v) => { tier.max = v === null ? 99999999 : Number(v); runSimulator(); }
          });
          const rateIn = renderInput({
            type: 'number',
            value: String(tier.ratePercent ?? 0),
            disabled: !canEdit,
            attrs: { min: '0', max: '100', step: '0.1' },
            onInput: (v) => { tier.ratePercent = Number(v || 0); runSimulator(); }
          });
          rateIn.classList.add('w-24', 'text-right', 'tabular-nums');

          const td1 = document.createElement('td');
          td1.appendChild(minIn.element);
          const td2 = document.createElement('td');
          td2.appendChild(maxIn.element);
          const td3 = document.createElement('td');
          td3.appendChild(rateIn);
          tr.append(td1, td2, td3);

          if (canEdit) {
            const td4 = document.createElement('td');
            td4.className = 'text-right';
            td4.appendChild(renderButton({
              label: 'Remove',
              variant: 'ghost',
              size: 'sm',
              onClick: () => {
                draft.tiers.splice(idx, 1);
                syncModelPanels();
                runSimulator();
              }
            }));
            tr.appendChild(td4);
          }

          tbody.appendChild(tr);
        });

        wrap.appendChild(tbl);
        tierSection.appendChild(wrap);

        if (canEdit) {
          tierSection.appendChild(renderButton({
            label: 'Add tier row',
            variant: 'secondary',
            size: 'sm',
            icon: 'plus',
            onClick: () => {
              const lastMax = draft.tiers.length > 0 ? Number(draft.tiers[draft.tiers.length - 1].max || 0) : 0;
              draft.tiers.push({ min: lastMax + 1, max: lastMax + 100000, ratePercent: 3.0 });
              syncModelPanels();
              runSimulator();
            }
          }));
        }

        rateFieldsWrap.appendChild(tierSection);
      } else {
        const p = document.createElement('p');
        p.className = 'text-[13px] text-text-muted';
        p.textContent = 'No automated commission is calculated unless an agent or role override applies.';
        rateFieldsWrap.appendChild(p);
      }
    }

    syncModelPanels();
  }

  function buildOverrideAdder({ targetMap, entityOptions, entityLabel, onAdded }) {
    const row = document.createElement('div');
    row.className = 'grid grid-cols-1 sm:grid-cols-4 gap-2 items-end pt-2 border-t border-border';

    const entitySel = renderSelect({
      placeholder: `Select ${entityLabel.toLowerCase()}`,
      options: entityOptions
    });
    const modSel = renderSelect({
      value: 'percentage',
      options: COMMISSION_MODELS.filter((m) => m.value !== 'tiered')
    });
    const valIn = renderInput({
      type: 'number',
      value: '3',
      placeholder: 'Rate % or ₦ amount',
      attrs: { min: '0', step: '0.1' }
    });

    const addBtn = renderButton({
      label: 'Set override',
      variant: 'secondary',
      size: 'sm',
      onClick: () => {
        const key = entitySel.value;
        if (!key) return;
        const m = modSel.value;
        const num = Number(valIn.value || 0);
        const rule = { model: m };
        if (m === 'percentage') rule.ratePercent = num;
        else if (m === 'flat_per_day') rule.flatPerDay = num;
        else if (m === 'flat_per_customer') rule.flatPerNewCustomer = num;
        else if (m === 'salary') rule.salaryAmount = num;
        targetMap[key] = rule;
        onAdded();
      }
    });

    row.append(
      renderFormField({ label: entityLabel, control: entitySel }),
      renderFormField({ label: 'Override model', control: modSel }),
      renderFormField({ label: 'Rate (%) or Amount (₦)', control: valIn }),
      addBtn
    );
    return row;
  }

  function renderOverridesCard() {
    overridesCard.className = 'card space-y-5';
    overridesCard.innerHTML = `
      <div class="pb-3 border-b border-border space-y-1">
        <h3 class="section-title">Per-agent and per-role overrides</h3>
        <p class="text-[13px] text-text-muted">Precedence order: Agent override &gt; Role override &gt; Default commission rule.</p>
      </div>
    `;

    // Agent overrides table
    const agBlock = document.createElement('div');
    agBlock.className = 'space-y-2';
    agBlock.innerHTML = '<div class="text-[13px] font-medium text-text">Agent overrides</div>';

    const agWrap = document.createElement('div');
    agWrap.className = 'border border-border rounded-[var(--radius)] overflow-x-auto';
    const agEntries = Object.entries(draft.agentOverrides || {});
    if (agEntries.length === 0) {
      agWrap.innerHTML = '<div class="p-3 text-[13px] text-text-muted">No agent-specific overrides configured.</div>';
    } else {
      const tbl = document.createElement('table');
      tbl.className = 'table';
      tbl.innerHTML = `<thead><tr><th>Agent</th><th>Model</th><th>Rule</th>${canEdit ? '<th class="text-right">Remove</th>' : ''}</tr></thead><tbody></tbody>`;
      const tbody = tbl.querySelector('tbody');
      for (const [agentId, rule] of agEntries) {
        const ag = agentMap.get(agentId);
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td class="font-medium">${escapeHtml(ag?.name || agentId)}</td>
          <td>${escapeHtml(rule.model || 'percentage')}</td>
          <td>${escapeHtml(summarizeOverrideRule(rule))}</td>
        `;
        if (canEdit) {
          const td = document.createElement('td');
          td.className = 'text-right';
          td.appendChild(renderButton({
            label: 'Remove',
            variant: 'ghost',
            size: 'sm',
            onClick: () => {
              delete draft.agentOverrides[agentId];
              renderOverridesCard();
              runSimulator();
            }
          }));
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
      agWrap.appendChild(tbl);
    }
    agBlock.appendChild(agWrap);
    if (canEdit) {
      agBlock.appendChild(buildOverrideAdder({
        targetMap: draft.agentOverrides,
        entityOptions: agents.map((a) => ({ value: a.id, label: a.name })),
        entityLabel: 'Agent',
        onAdded: () => { renderOverridesCard(); runSimulator(); }
      }));
    }

    // Role overrides table
    const roleBlock = document.createElement('div');
    roleBlock.className = 'space-y-2 pt-3 border-t border-border';
    roleBlock.innerHTML = '<div class="text-[13px] font-medium text-text">Role overrides</div>';

    const roleWrap = document.createElement('div');
    roleWrap.className = 'border border-border rounded-[var(--radius)] overflow-x-auto';
    const roleEntries = Object.entries(draft.roleOverrides || {});
    if (roleEntries.length === 0) {
      roleWrap.innerHTML = '<div class="p-3 text-[13px] text-text-muted">No role-level overrides configured.</div>';
    } else {
      const tbl = document.createElement('table');
      tbl.className = 'table';
      tbl.innerHTML = `<thead><tr><th>Role</th><th>Model</th><th>Rule</th>${canEdit ? '<th class="text-right">Remove</th>' : ''}</tr></thead><tbody></tbody>`;
      const tbody = tbl.querySelector('tbody');
      for (const [roleId, rule] of roleEntries) {
        const role = roleMap.get(roleId);
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td class="font-medium">${escapeHtml(role?.name || roleId)}</td>
          <td>${escapeHtml(rule.model || 'percentage')}</td>
          <td>${escapeHtml(summarizeOverrideRule(rule))}</td>
        `;
        if (canEdit) {
          const td = document.createElement('td');
          td.className = 'text-right';
          td.appendChild(renderButton({
            label: 'Remove',
            variant: 'ghost',
            size: 'sm',
            onClick: () => {
              delete draft.roleOverrides[roleId];
              renderOverridesCard();
              runSimulator();
            }
          }));
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
      roleWrap.appendChild(tbl);
    }
    roleBlock.appendChild(roleWrap);
    if (canEdit) {
      roleBlock.appendChild(buildOverrideAdder({
        targetMap: draft.roleOverrides,
        entityOptions: roles.filter((r) => r.id !== 'customer').map((r) => ({ value: r.id, label: r.name })),
        entityLabel: 'Role',
        onAdded: () => { renderOverridesCard(); runSimulator(); }
      }));
    }

    overridesCard.append(agBlock, roleBlock);

    if (canEdit) {
      const saveRow = document.createElement('div');
      saveRow.className = 'pt-3 border-t border-border flex justify-end';
      const saveBtn = renderButton({
        label: 'Save commission rules',
        variant: 'primary',
        size: 'sm',
        onClick: async () => {
          saveBtn.disabled = true;
          try {
            await settingsService.updateGroup('commission', draft);
            const refreshed = await settingsService.getGroupWithMeta('commission');
            headerRef?.updateMeta(refreshed);
            toast.success('Commission rules saved');
          } catch (err) {
            toast.error(err?.message || 'Unable to save commission rules.');
          } finally {
            saveBtn.disabled = false;
          }
        }
      });
      saveRow.appendChild(saveBtn);
      overridesCard.appendChild(saveRow);
    }
  }

  // ---------------------------------------------------------------------------
  // LIVE COMMISSION SIMULATOR CARD
  // ---------------------------------------------------------------------------
  const simState = {
    agentId: agents[0]?.id || '',
    fromDate: dayjs().subtract(29, 'day').format('YYYY-MM-DD'),
    toDate: dayjs().format('YYYY-MM-DD')
  };
  let simResultHost = null;

  async function runSimulator() {
    if (!simResultHost || !simState.agentId) return;
    try {
      const res = await settingsService.simulateCommission({
        agentId: simState.agentId,
        fromDate: simState.fromDate,
        toDate: simState.toDate,
        previewCommission: draft
      });
      simResultHost.replaceChildren(renderKvList({
        items: [
          { label: 'Agent & zone', value: `${res.agentName} (${res.zone || '—'})` },
          { label: 'Rule source applied', value: `${res.ruleSource.replace('_', ' ')} (${res.breakdown})` },
          { label: 'Verified collections in period', value: `${formatMoney(res.grossCollections)} across ${res.visits} visits (${res.activeDays} days)` },
          { label: 'New customers onboarded', value: String(res.newCustomersCount) },
          { label: 'Simulated commission payable', value: formatMoney(res.commissionAmount) }
        ]
      }));
    } catch (err) {
      simResultHost.textContent = err?.message || 'Unable to simulate commission.';
    }
  }

  function renderSimulatorCard() {
    simCard.className = 'card space-y-4';
    simCard.innerHTML = `
      <div class="pb-3 border-b border-border space-y-1">
        <h3 class="section-title">Commission simulator</h3>
        <p class="text-[13px] text-text-muted">Pick an agent and period to test payouts under the current rules and unsaved overrides.</p>
      </div>
    `;

    const controls = document.createElement('div');
    controls.className = 'grid grid-cols-1 sm:grid-cols-3 gap-3';

    controls.append(
      renderFormField({
        label: 'Agent',
        control: renderSelect({
          value: simState.agentId,
          options: agents.map((a) => ({ value: a.id, label: a.name })),
          onChange: (v) => { simState.agentId = v; runSimulator(); }
        })
      }),
      renderFormField({
        label: 'From date',
        control: renderDateInput({
          value: simState.fromDate,
          onChange: (v) => { simState.fromDate = v; runSimulator(); }
        })
      }),
      renderFormField({
        label: 'To date',
        control: renderDateInput({
          value: simState.toDate,
          onChange: (v) => { simState.toDate = v; runSimulator(); }
        })
      })
    );

    simResultHost = document.createElement('div');
    simResultHost.className = 'border border-border rounded-[var(--radius)] p-3 bg-surface-muted';

    simCard.append(controls, simResultHost);
    runSimulator();
  }

  renderConfigCard();
  renderOverridesCard();
  renderSimulatorCard();

  return container;
}
