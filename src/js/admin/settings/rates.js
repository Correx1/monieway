import {
  openModal,
  renderButton,
  renderCheckbox,
  renderFormField,
  renderInput,
  renderKvList,
  renderMoneyInput,
  renderSelect,
  renderSwitch,
  renderTextarea
} from '../../components/index.js';
import { t } from '../../core/config.js';
import { escapeHtml, formatMoney } from '../../core/format.js';
import { can } from '../../core/rbac.js';
import { toast } from '../../core/ui.js';
import { settingsService } from '../../services/index.js';
import { renderSettingsHeader } from './shared.js';

const PACKAGE_CATEGORIES = [
  { value: 'Core', label: 'Core (Standard daily savings)' },
  { value: 'Goal-based', label: 'Goal-based (Target savings)' },
  { value: 'Group', label: 'Group / Family savings' },
  { value: 'Trader-focused', label: 'Trader-focused (Float)' }
];

function slugifyId(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

export async function renderRatesSettings({ session }) {
  const canEdit = can('settings.rates.edit', session);
  const [termsGroup, packagesGroup, matrixGroup] = await Promise.all([
    settingsService.getGroupWithMeta('terms'),
    settingsService.getGroupWithMeta('packages'),
    settingsService.getGroupWithMeta('interestMatrix')
  ]);

  let termsState = structuredClone(termsGroup.value || { items: [] });
  if (!Array.isArray(termsState.items)) termsState.items = [];
  if (!termsState.earlyWithdrawalRule) {
    termsState.earlyWithdrawalRule = termsState.earlyWithdrawalForfeitsInterest === false ? 'full_interest' : 'forfeit_all';
  }

  let packagesState = structuredClone(Array.isArray(packagesGroup.value) ? packagesGroup.value : []);
  let matrixState = structuredClone(matrixGroup.value || { basis: 'final_principal_at_maturity', overrides: {} });
  if (!matrixState.overrides) matrixState.overrides = {};

  const container = document.createElement('div');
  container.className = 'space-y-6';

  const termsCard = document.createElement('section');
  const packagesCard = document.createElement('section');
  const matrixCard = document.createElement('section');
  const calcCard = document.createElement('section');
  container.append(termsCard, packagesCard, matrixCard, calcCard);

  // ---------------------------------------------------------------------------
  // 1. SAVINGS TERMS CARD
  // ---------------------------------------------------------------------------
  function renderTermsCard(meta = termsGroup) {
    termsCard.className = 'card space-y-4';
    termsCard.innerHTML = '';

    const header = renderSettingsHeader({
      title: 'Savings terms',
      description: `Configure available ${t('savings', { lower: true }) || 'savings'} durations (months), labels, default interest rates and active status.`,
      meta,
      canEdit
    });
    termsCard.appendChild(header.element);

    const tableWrap = document.createElement('div');
    tableWrap.className = 'border border-border rounded-[var(--radius)] overflow-x-auto';
    const table = document.createElement('table');
    table.className = 'table';
    table.innerHTML = `
      <thead>
        <tr>
          <th>Months</th>
          <th>Label</th>
          <th>Default rate (%)</th>
          <th>Note</th>
          <th>Active</th>
          ${canEdit ? '<th class="text-right">Remove</th>' : ''}
        </tr>
      </thead>
      <tbody></tbody>
    `;
    const tbody = table.querySelector('tbody');

    const sortedItems = [...termsState.items].sort((a, b) => Number(a.months) - Number(b.months));
    termsState.items = sortedItems;

    for (const item of termsState.items) {
      if (item.active === undefined) item.active = true;
      const tr = document.createElement('tr');

      const monthsTd = document.createElement('td');
      const monthsIn = renderInput({
        type: 'number',
        value: String(item.months),
        disabled: !canEdit,
        attrs: { min: '1', max: '120' },
        onChange: (v) => {
          const prevMonths = Number(item.months);
          const nextMonths = Math.max(1, Math.round(Number(v || 1)));
          item.months = nextMonths;
          // Keep package allowedTerms in sync if renamed
          for (const p of packagesState) {
            if (Array.isArray(p.allowedTerms)) {
              p.allowedTerms = p.allowedTerms.map((m) => (Number(m) === prevMonths ? nextMonths : m));
            }
          }
          renderPackagesCard();
          renderMatrixCard();
          updateCalculator();
        }
      });
      monthsIn.classList.add('w-20', 'tabular-nums');
      monthsTd.appendChild(monthsIn);

      const labelTd = document.createElement('td');
      const labelIn = renderInput({
        value: item.label || '',
        disabled: !canEdit,
        onInput: (v) => { item.label = v; }
      });
      labelIn.classList.add('min-w-[120px]');
      labelTd.appendChild(labelIn);

      const rateTd = document.createElement('td');
      const rateIn = renderInput({
        type: 'number',
        value: String(item.defaultInterestPercent ?? 0),
        disabled: !canEdit,
        attrs: { min: '0', max: '100', step: '0.1' },
        onInput: (v) => {
          item.defaultInterestPercent = v === '' ? 0 : Number(v);
          renderMatrixCard(matrixGroup, { skipRefreshCalc: false });
        }
      });
      rateIn.classList.add('w-24', 'text-right', 'tabular-nums');
      rateTd.appendChild(rateIn);

      const noteTd = document.createElement('td');
      const noteIn = renderInput({
        value: item.note || '',
        placeholder: 'Optional description',
        disabled: !canEdit,
        onInput: (v) => { item.note = v; }
      });
      noteIn.classList.add('min-w-[170px]');
      noteTd.appendChild(noteIn);

      const activeTd = document.createElement('td');
      const sw = renderSwitch({
        checked: item.active !== false,
        disabled: !canEdit,
        onChange: (checked) => {
          item.active = checked;
          renderMatrixCard();
          updateCalculator();
        }
      });
      activeTd.appendChild(sw);

      tr.append(monthsTd, labelTd, rateTd, noteTd, activeTd);

      if (canEdit) {
        const rmTd = document.createElement('td');
        rmTd.className = 'text-right';
        rmTd.appendChild(renderButton({
          label: 'Remove',
          variant: 'ghost',
          size: 'sm',
          onClick: () => {
            if (termsState.items.length <= 1) {
              toast.error('At least one savings term is required.');
              return;
            }
            termsState.items = termsState.items.filter((tItem) => tItem !== item);
            renderTermsCard(meta);
            renderPackagesCard();
            renderMatrixCard();
            updateCalculator();
          }
        }));
        tr.appendChild(rmTd);
      }

      tbody.appendChild(tr);
    }

    tableWrap.appendChild(table);
    termsCard.appendChild(tableWrap);

    if (canEdit) {
      const footer = document.createElement('div');
      footer.className = 'flex flex-wrap items-center justify-between gap-2 pt-2';
      footer.appendChild(renderButton({
        label: 'Add term',
        variant: 'secondary',
        size: 'sm',
        icon: 'plus',
        onClick: () => openAddTermModal()
      }));
      const saveBtn = renderButton({
        label: 'Save terms',
        variant: 'primary',
        size: 'sm',
        onClick: async () => {
          saveBtn.disabled = true;
          try {
            await settingsService.updateGroup('terms', termsState);
            const refreshed = await settingsService.getGroupWithMeta('terms');
            renderTermsCard(refreshed);
            renderMatrixCard();
            updateCalculator();
            toast.success('Savings terms saved');
          } catch (err) {
            toast.error(err?.message || 'Unable to save terms.');
          } finally {
            saveBtn.disabled = false;
          }
        }
      });
      footer.appendChild(saveBtn);
      termsCard.appendChild(footer);
    }
  }

  function openAddTermModal() {
    const monthsIn = renderInput({ type: 'number', placeholder: 'e.g. 18', attrs: { min: '1', max: '120' } });
    const labelIn = renderInput({ placeholder: 'e.g. 18 months' });
    const rateIn = renderInput({ type: 'number', value: '12', attrs: { min: '0', max: '100', step: '0.1' } });
    const noteIn = renderInput({ placeholder: 'Optional tier summary' });

    const form = document.createElement('form');
    form.className = 'space-y-3';
    form.appendChild(renderFormField({ label: 'Duration (months)', required: true, control: monthsIn }));
    form.appendChild(renderFormField({ label: 'Display label', required: true, control: labelIn }));
    form.appendChild(renderFormField({ label: 'Default interest (%)', required: true, control: rateIn }));
    form.appendChild(renderFormField({ label: 'Note', control: noteIn }));

    const errEl = document.createElement('p');
    errEl.className = 'field-error hidden';
    form.appendChild(errEl);

    const modal = openModal({
      title: 'Add savings term',
      size: 'sm',
      content: form,
      footer: [
        renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
        renderButton({
          label: 'Add term',
          variant: 'primary',
          size: 'sm',
          onClick: () => {
            const months = Number(monthsIn.value);
            const label = labelIn.value.trim();
            if (!Number.isInteger(months) || months < 1 || !label) {
              errEl.textContent = 'Valid integer months and label are required.';
              errEl.classList.remove('hidden');
              return;
            }
            if (termsState.items.some((tItem) => Number(tItem.months) === months)) {
              errEl.textContent = `A ${months}-month term already exists.`;
              errEl.classList.remove('hidden');
              return;
            }
            termsState.items.push({
              months,
              label,
              defaultInterestPercent: Number(rateIn.value || 0),
              active: true,
              note: noteIn.value.trim()
            });
            modal.close();
            renderTermsCard();
            renderPackagesCard();
            renderMatrixCard();
            updateCalculator();
          }
        })
      ]
    });
  }

  // ---------------------------------------------------------------------------
  // 2. PACKAGES CARD
  // ---------------------------------------------------------------------------
  function renderPackagesCard(meta = packagesGroup) {
    packagesCard.className = 'card space-y-4';
    packagesCard.innerHTML = '';

    const header = renderSettingsHeader({
      title: 'Savings packages',
      description: 'Configure package limits, allowed terms, daily ceiling, group size caps and Target Save recalculation mode.',
      meta,
      canEdit
    });
    packagesCard.appendChild(header.element);

    const list = document.createElement('div');
    list.className = 'space-y-4';

    for (const pkg of packagesState) {
      if (!Array.isArray(pkg.allowedTerms)) {
        pkg.allowedTerms = termsState.items.map((tItem) => Number(tItem.months));
      }

      const box = document.createElement('div');
      box.className = 'border border-border rounded-[var(--radius)] p-4 space-y-4 bg-surface';

      const topRow = document.createElement('div');
      topRow.className = 'flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border';

      const titleSide = document.createElement('div');
      titleSide.innerHTML = `<div class="text-[14px] font-semibold text-text">${escapeHtml(pkg.name)}</div><div class="text-[12px] text-text-muted">ID: ${escapeHtml(pkg.id)}</div>`;

      const activeSwitch = renderSwitch({
        label: 'Active',
        checked: pkg.active !== false,
        disabled: !canEdit,
        onChange: (checked) => {
          pkg.active = checked;
          updateCalculator();
        }
      });

      topRow.append(titleSide, activeSwitch);
      box.appendChild(topRow);

      const grid1 = document.createElement('div');
      grid1.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
      const nameIn = renderInput({
        value: pkg.name || '',
        disabled: !canEdit,
        onInput: (v) => {
          pkg.name = v;
          titleSide.querySelector('div').textContent = v || pkg.id;
        }
      });
      const catSel = renderSelect({
        value: pkg.category || 'Core',
        disabled: !canEdit,
        options: PACKAGE_CATEGORIES,
        onChange: (v) => {
          pkg.category = v;
          renderPackagesCard(meta);
        }
      });
      grid1.appendChild(renderFormField({ label: 'Package name', required: true, control: nameIn }));
      grid1.appendChild(renderFormField({ label: 'Package type', control: catSel }));
      box.appendChild(grid1);

      const descIn = renderTextarea({
        rows: 2,
        value: pkg.description || '',
        disabled: !canEdit,
        onInput: (v) => { pkg.description = v; }
      });
      box.appendChild(renderFormField({ label: 'Description', control: descIn }));

      const limitsRow = document.createElement('div');
      limitsRow.className = 'grid grid-cols-1 sm:grid-cols-3 gap-3';

      const minMoney = renderMoneyInput({
        value: pkg.minDailyAmount ?? '',
        placeholder: 'Optional',
        disabled: !canEdit,
        onChange: (v) => { pkg.minDailyAmount = v === null ? null : Number(v); }
      });
      const maxMoney = renderMoneyInput({
        value: pkg.maxDailyAmount ?? '',
        placeholder: 'No upper limit',
        disabled: !canEdit,
        onChange: (v) => { pkg.maxDailyAmount = v === null ? null : Number(v); }
      });
      const ceilingMoney = renderMoneyInput({
        value: pkg.dailyCeiling ?? '',
        placeholder: 'Leave blank until set',
        disabled: !canEdit,
        onChange: (v) => { pkg.dailyCeiling = v === null ? null : Number(v); }
      });

      limitsRow.appendChild(renderFormField({
        label: 'Min daily amount',
        hint: 'Leave blank if uncapped',
        control: minMoney.element
      }));
      limitsRow.appendChild(renderFormField({
        label: 'Max daily amount',
        hint: 'Leave blank for no upper limit',
        control: maxMoney.element
      }));
      limitsRow.appendChild(renderFormField({
        label: pkg.id === 'business_float' || pkg.category === 'Trader-focused' ? 'Daily float ceiling' : 'Optional daily ceiling',
        hint: 'Leave blank if no separate ceiling applies',
        control: ceilingMoney.element
      }));
      box.appendChild(limitsRow);

      // Type-specific fields (Business Float ceiling already prominently displayed; Group max members & Target recalculation switch)
      if (pkg.id === 'group_save' || pkg.category === 'Group') {
        const grpRow = document.createElement('div');
        grpRow.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
        const maxMemIn = renderInput({
          type: 'number',
          value: pkg.maxMembers ?? '',
          placeholder: 'Optional (leave blank if uncapped)',
          disabled: !canEdit,
          attrs: { min: '2' },
          onInput: (v) => { pkg.maxMembers = v === '' ? null : Number(v); }
        });
        grpRow.appendChild(renderFormField({
          label: 'Group maximum members',
          hint: 'Optional cap on linked family/group members; leave blank if open',
          control: maxMemIn
        }));
        box.appendChild(grpRow);
      }

      if (pkg.id === 'target_save' || pkg.category === 'Goal-based') {
        const recalcSw = renderSwitch({
          label: 'Recalculate daily amount when days are missed',
          hint: 'Off = fixed daily amount; On = recalculates daily amount to hit the target by deadline.',
          checked: Boolean(pkg.recalculateOnMissedDays),
          disabled: !canEdit,
          onChange: (checked) => { pkg.recalculateOnMissedDays = checked; }
        });
        box.appendChild(recalcSw);
      }

      // Allowed terms checkboxes
      const termsWrap = document.createElement('div');
      termsWrap.className = 'flex flex-wrap gap-4 pt-1';
      for (const term of termsState.items) {
        const monthsNum = Number(term.months);
        const cb = renderCheckbox({
          label: term.label || `${monthsNum} months`,
          checked: pkg.allowedTerms.map(Number).includes(monthsNum),
          disabled: !canEdit,
          onChange: (checked) => {
            const set = new Set(pkg.allowedTerms.map(Number));
            if (checked) set.add(monthsNum);
            else set.delete(monthsNum);
            pkg.allowedTerms = Array.from(set).sort((a, b) => a - b);
            updateCalculator();
          }
        });
        termsWrap.appendChild(cb);
      }
      box.appendChild(renderFormField({ label: 'Allowed terms', control: termsWrap }));

      list.appendChild(box);
    }

    packagesCard.appendChild(list);

    if (canEdit) {
      const footer = document.createElement('div');
      footer.className = 'flex flex-wrap items-center justify-between gap-2 pt-2';
      footer.appendChild(renderButton({
        label: 'Add package',
        variant: 'secondary',
        size: 'sm',
        icon: 'plus',
        onClick: () => openAddPackageModal()
      }));

      const saveBtn = renderButton({
        label: 'Save packages',
        variant: 'primary',
        size: 'sm',
        onClick: async () => {
          saveBtn.disabled = true;
          try {
            await settingsService.updateGroup('packages', packagesState);
            const refreshed = await settingsService.getGroupWithMeta('packages');
            renderPackagesCard(refreshed);
            renderMatrixCard();
            updateCalculator();
            toast.success('Packages saved');
          } catch (err) {
            toast.error(err?.message || 'Unable to save packages.');
          } finally {
            saveBtn.disabled = false;
          }
        }
      });
      footer.appendChild(saveBtn);
      packagesCard.appendChild(footer);
    }
  }

  function openAddPackageModal() {
    const nameIn = renderInput({ placeholder: 'e.g. Festive Save' });
    const catSel = renderSelect({ value: 'Core', options: PACKAGE_CATEGORIES });
    const descIn = renderTextarea({ rows: 2, placeholder: 'Short description for staff and customers' });

    const form = document.createElement('form');
    form.className = 'space-y-3';
    form.appendChild(renderFormField({ label: 'Package name', required: true, control: nameIn }));
    form.appendChild(renderFormField({ label: 'Type', control: catSel }));
    form.appendChild(renderFormField({ label: 'Description', control: descIn }));

    const errEl = document.createElement('p');
    errEl.className = 'field-error hidden';
    form.appendChild(errEl);

    const modal = openModal({
      title: 'Add savings package',
      size: 'sm',
      content: form,
      footer: [
        renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
        renderButton({
          label: 'Add package',
          variant: 'primary',
          size: 'sm',
          onClick: () => {
            const name = nameIn.value.trim();
            const id = slugifyId(name);
            if (!name || !id) {
              errEl.textContent = 'Package name is required.';
              errEl.classList.remove('hidden');
              return;
            }
            if (packagesState.some((p) => p.id === id)) {
              errEl.textContent = `A package with ID "${id}" already exists.`;
              errEl.classList.remove('hidden');
              return;
            }
            packagesState.push({
              id,
              name,
              category: catSel.value,
              description: descIn.value.trim(),
              active: true,
              minDailyAmount: null,
              maxDailyAmount: null,
              dailyCeiling: null,
              recalculateOnMissedDays: catSel.value === 'Goal-based' ? false : null,
              maxMembers: null,
              separateBookletsPerMember: null,
              allowedTerms: termsState.items.map((tItem) => Number(tItem.months))
            });
            matrixState.overrides[id] = { inherit: true, rates: {} };
            modal.close();
            renderPackagesCard();
            renderMatrixCard();
            updateCalculator();
          }
        })
      ]
    });
  }

  // ---------------------------------------------------------------------------
  // 3. INTEREST MATRIX & EARLY WITHDRAWAL RULE CARD
  // ---------------------------------------------------------------------------
  function renderMatrixCard(meta = matrixGroup) {
    matrixCard.className = 'card space-y-4';
    matrixCard.innerHTML = '';

    const interestLabel = t('interest') || 'Interest';
    const header = renderSettingsHeader({
      title: `${interestLabel} matrix & early-withdrawal rules`,
      description: 'Set calculation basis, early-withdrawal rules and package-by-term percentages (or inherit term defaults).',
      meta,
      canEdit
    });
    matrixCard.appendChild(header.element);

    const rulesRow = document.createElement('div');
    rulesRow.className = 'grid grid-cols-1 md:grid-cols-3 gap-4';

    const basisSelect = renderSelect({
      value: matrixState.basis || 'final_principal_at_maturity',
      disabled: !canEdit,
      options: [
        { value: 'final_principal_at_maturity', label: 'Final principal at maturity' },
        { value: 'running', label: 'Running average balance basis' }
      ],
      onChange: (val) => {
        matrixState.basis = val;
        updateCalculator();
      }
    });

    const earlyRuleSelect = renderSelect({
      value: termsState.earlyWithdrawalRule || 'forfeit_all',
      disabled: !canEdit,
      options: [
        { value: 'forfeit_all', label: 'Forfeit interest (principal only)' },
        { value: 'partial_interest', label: 'Allow partial interest (%)' }
      ],
      onChange: (val) => {
        termsState.earlyWithdrawalRule = val;
        termsState.earlyWithdrawalForfeitsInterest = val !== 'full_interest';
        partialWrap.classList.toggle('hidden', val !== 'partial_interest');
        updateCalculator();
      }
    });

    const partialInput = renderInput({
      type: 'number',
      value: termsState.earlyWithdrawalPartialPercent ?? '',
      placeholder: 'e.g. 25',
      disabled: !canEdit,
      attrs: { min: '0', max: '100', step: '1' },
      onInput: (v) => {
        termsState.earlyWithdrawalPartialPercent = v === '' ? null : Number(v);
        updateCalculator();
      }
    });
    const partialWrap = renderFormField({
      label: 'Partial interest awarded (%)',
      hint: 'Share of accrued interest kept on early withdrawal',
      control: partialInput
    });
    if ((termsState.earlyWithdrawalRule || 'forfeit_all') !== 'partial_interest') {
      partialWrap.classList.add('hidden');
    }

    rulesRow.append(
      renderFormField({ label: `${interestLabel} calculation basis`, control: basisSelect }),
      renderFormField({ label: 'Early-withdrawal rule', control: earlyRuleSelect }),
      partialWrap
    );
    matrixCard.appendChild(rulesRow);

    // Matrix table: Package x Term
    const tableWrap = document.createElement('div');
    tableWrap.className = 'border border-border rounded-[var(--radius)] overflow-x-auto';
    const table = document.createElement('table');
    table.className = 'table';

    const thead = document.createElement('thead');
    const headTr = document.createElement('tr');
    headTr.innerHTML = '<th>Package</th>';
    for (const term of termsState.items) {
      const th = document.createElement('th');
      th.className = 'num';
      th.textContent = `${term.label} (default ${term.defaultInterestPercent ?? 0}%)`;
      headTr.appendChild(th);
    }
    thead.appendChild(headTr);

    const tbody = document.createElement('tbody');
    for (const pkg of packagesState) {
      const override = matrixState.overrides[pkg.id] || { inherit: true, rates: {} };
      matrixState.overrides[pkg.id] = override;
      if (!override.rates) override.rates = {};

      const tr = document.createElement('tr');
      const nameTd = document.createElement('td');
      nameTd.className = 'font-medium';
      nameTd.textContent = pkg.name;
      tr.appendChild(nameTd);

      for (const term of termsState.items) {
        const mKey = String(term.months);
        const td = document.createElement('td');
        td.className = 'num';

        const cellOverride = override.inherit ? null : (override.rates[mKey] ?? override.rates[Number(mKey)] ?? null);
        const isInheriting = override.inherit || cellOverride === null || cellOverride === undefined || cellOverride === '';

        const cellWrap = document.createElement('div');
        cellWrap.className = 'inline-flex items-center justify-end gap-1.5';

        const rateIn = renderInput({
          type: 'number',
          value: isInheriting ? String(term.defaultInterestPercent ?? 0) : String(cellOverride),
          disabled: !canEdit || isInheriting,
          attrs: { min: '0', max: '100', step: '0.1', 'aria-label': `${pkg.name} ${term.label} rate` },
          onInput: (v) => {
            override.inherit = false;
            override.rates[mKey] = v === '' ? null : Number(v);
            updateCalculator();
          }
        });
        rateIn.classList.add('w-20', 'text-right', 'tabular-nums', 'h-8', 'text-[13px]');

        const inheritCb = renderCheckbox({
          label: 'Inherit',
          checked: isInheriting,
          disabled: !canEdit,
          onChange: (checked) => {
            if (checked) {
              override.rates[mKey] = null;
              rateIn.value = String(term.defaultInterestPercent ?? 0);
              rateIn.disabled = true;
              const allInherited = termsState.items.every((ti) => {
                const v = override.rates[String(ti.months)];
                return v === null || v === undefined || v === '';
              });
              override.inherit = allInherited;
            } else {
              override.inherit = false;
              const cur = Number(term.defaultInterestPercent ?? 0);
              override.rates[mKey] = cur;
              rateIn.value = String(cur);
              rateIn.disabled = !canEdit;
            }
            updateCalculator();
          }
        });
        inheritCb.classList.add('text-[12px]');

        cellWrap.append(rateIn, inheritCb);
        td.appendChild(cellWrap);
        tr.appendChild(td);
      }

      tbody.appendChild(tr);
    }

    table.append(thead, tbody);
    tableWrap.appendChild(table);
    matrixCard.appendChild(tableWrap);

    if (canEdit) {
      const actions = document.createElement('div');
      actions.className = 'flex justify-end pt-2';
      const saveBtn = renderButton({
        label: 'Save interest matrix & rules',
        variant: 'primary',
        size: 'sm',
        onClick: async () => {
          saveBtn.disabled = true;
          try {
            await Promise.all([
              settingsService.updateGroup('interestMatrix', matrixState),
              settingsService.updateGroup('terms', termsState)
            ]);
            const refreshed = await settingsService.getGroupWithMeta('interestMatrix');
            renderMatrixCard(refreshed);
            toast.success('Interest matrix and early-withdrawal rules saved');
          } catch (err) {
            toast.error(err?.message || 'Unable to save interest matrix.');
          } finally {
            saveBtn.disabled = false;
          }
        }
      });
      actions.appendChild(saveBtn);
      matrixCard.appendChild(actions);
    }
  }

  // ---------------------------------------------------------------------------
  // 4. LIVE INTEREST & PAYOUT CALCULATOR CARD
  // ---------------------------------------------------------------------------
  const calcState = {
    dailyAmount: 1000,
    packageId: packagesState[0]?.id || 'daily_basic',
    termMonths: Number(termsState.items.find((i) => i.active !== false)?.months || termsState.items[0]?.months || 6)
  };
  let calcResultHost = null;

  async function updateCalculator() {
    if (!calcResultHost) return;
    try {
      const sim = await settingsService.simulateInterest({
        dailyAmount: calcState.dailyAmount,
        packageId: calcState.packageId,
        termMonths: calcState.termMonths,
        previewSettings: {
          terms: termsState,
          packages: packagesState,
          interestMatrix: matrixState
        }
      });

      const items = [
        { label: 'Projected principal saved', value: `${formatMoney(sim.projectedPrincipal)} (${sim.workingDaysCount} working days)` },
        { label: 'Effective rate applied', value: `${sim.maturity.ratePercent}% (${matrixState.basis === 'running' ? 'running basis' : 'final principal'})` },
        { label: 'Interest at maturity', value: formatMoney(sim.maturity.interestEarned) },
        { label: 'Fee deducted', value: formatMoney(sim.maturity.fee) },
        { label: 'Total payout at maturity', value: formatMoney(sim.maturity.payable) },
        { label: 'If withdrawn early (principal + partial interest)', value: `${formatMoney(sim.early.payable)} (forfeits ${formatMoney(sim.early.interestForfeited)})` }
      ];

      calcResultHost.replaceChildren(renderKvList({ items }));
    } catch (err) {
      calcResultHost.textContent = err?.message || 'Unable to calculate.';
    }
  }

  function renderCalculatorCard() {
    calcCard.className = 'card space-y-4';
    calcCard.innerHTML = `
      <div class="pb-3 border-b border-border space-y-1">
        <h3 class="section-title">Live savings & payout calculator</h3>
        <p class="text-[13px] text-text-muted">Preview total saved, ${escapeHtml((t('interest') || 'Interest').toLowerCase())} and payout using the current rules and unsaved matrix edits above.</p>
      </div>
    `;

    const controls = document.createElement('div');
    controls.className = 'grid grid-cols-1 sm:grid-cols-3 gap-3';

    const dailyInput = renderMoneyInput({
      value: calcState.dailyAmount,
      onChange: (val) => {
        calcState.dailyAmount = Number(val || 0);
        updateCalculator();
      }
    });

    const pkgSelect = renderSelect({
      value: calcState.packageId,
      options: packagesState.filter((p) => p.active !== false).map((p) => ({ value: p.id, label: p.name })),
      onChange: (val) => {
        calcState.packageId = val;
        refreshTermSelect();
        updateCalculator();
      }
    });

    const termFieldHost = document.createElement('div');
    function refreshTermSelect() {
      const selectedPkg = packagesState.find((p) => p.id === calcState.packageId);
      const allowed = new Set((selectedPkg?.allowedTerms || []).map(Number));
      const availableTerms = termsState.items.filter(
        (ti) => ti.active !== false && (allowed.size === 0 || allowed.has(Number(ti.months)))
      );
      if (availableTerms.length > 0 && !availableTerms.some((ti) => Number(ti.months) === Number(calcState.termMonths))) {
        calcState.termMonths = Number(availableTerms[0].months);
      }
      const termSel = renderSelect({
        value: String(calcState.termMonths),
        options: availableTerms.map((ti) => ({ value: String(ti.months), label: ti.label || `${ti.months} months` })),
        onChange: (val) => {
          calcState.termMonths = Number(val);
          updateCalculator();
        }
      });
      termFieldHost.replaceChildren(renderFormField({ label: 'Term', control: termSel }));
    }
    refreshTermSelect();

    controls.append(
      renderFormField({ label: 'Daily amount (NGN)', control: dailyInput.element }),
      renderFormField({ label: 'Package', control: pkgSelect }),
      termFieldHost
    );

    calcResultHost = document.createElement('div');
    calcResultHost.className = 'border border-border rounded-[var(--radius)] p-3 bg-surface-muted';

    calcCard.append(controls, calcResultHost);
    updateCalculator();
  }

  renderTermsCard();
  renderPackagesCard();
  renderMatrixCard();
  renderCalculatorCard();

  return container;
}
