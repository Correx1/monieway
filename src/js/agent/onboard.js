import dayjs from 'dayjs';
import { initAgentShell, navigateAgent } from './shell.js';
import {
  renderButton,
  renderEmptyState,
  renderFileInput,
  renderFormField,
  renderInput,
  renderKvList,
  renderMoneyInput,
  renderSelect,
  renderStepper,
  renderTextarea
} from '../components/index.js';
import { t } from '../core/config.js';
import { escapeHtml, formatBookletId, formatDate, formatMoney } from '../core/format.js';
import { toast } from '../core/ui.js';
import { bookletsService, customersService, settingsService } from '../services/index.js';

const ID_TYPES = [
  { value: 'NIN Slip', label: 'NIN Slip' },
  { value: 'Voter Card', label: 'Voter Card' },
  { value: 'National ID', label: 'National ID' },
  { value: 'Driver Licence', label: 'Driver Licence' }
];

const KIN_RELATIONS = [
  { value: 'Spouse', label: 'Spouse' },
  { value: 'Sibling', label: 'Sibling' },
  { value: 'Parent', label: 'Parent' },
  { value: 'Child', label: 'Child' },
  { value: 'Cousin', label: 'Cousin' },
  { value: 'Other', label: 'Other' }
];

async function initAgentOnboardPage() {
  const shell = await initAgentShell({
    pageId: 'onboard',
    title: 'Onboard Customer',
    subtitle: 'Register a new saver, assign a physical booklet from your stock and configure their plan',
    permission: 'agent_app.onboard'
  });
  if (!shell) return;

  const { contentEl, session } = shell;
  const bookletLabel = t('booklet') || 'Booklet';
  const interestLabel = t('interest') || 'Interest';

  const params = new URLSearchParams(window.location.search);
  const requestedBookletId = String(params.get('bookletId') || '').trim().toUpperCase();

  const [allSettings, nextUnused] = await Promise.all([
    settingsService.getAll(),
    requestedBookletId
      ? bookletsService.resolveQrCode(requestedBookletId)
          .then((res) => (res.booklet?.status === 'unused' ? res.booklet : bookletsService.getNextUnusedForAgent(session.userId)))
          .catch(() => bookletsService.getNextUnusedForAgent(session.userId))
      : bookletsService.getNextUnusedForAgent(session.userId)
  ]);

  if (!nextUnused) {
    contentEl.replaceChildren(renderEmptyState({
      title: `No unused ${bookletLabel.toLowerCase()}s in stock`,
      message: `Your assigned ${bookletLabel.toLowerCase()} stock is empty. Ask your supervisor to assign a new batch before onboarding customers.`,
      actionLabel: 'Back to customers',
      onAction: () => { navigateAgent('/agent/customers.html'); }
    }));
    return;
  }

  const activePackages = (allSettings.packages || []).filter((p) => p.active !== false);
  const activeTerms = (allSettings.terms?.items || []).filter((tm) => tm.active !== false);
  const defaultPkg = activePackages[0];
  const defaultAllowed = new Set((defaultPkg?.allowedTerms || []).map(Number));
  const defaultTerm = activeTerms.find((tm) => defaultAllowed.size === 0 || defaultAllowed.has(Number(tm.months))) || activeTerms[0];

  const draft = {
    step: 0,
    name: '',
    phone: '',
    address: '',
    idType: 'NIN Slip',
    idNumber: '',
    bvnNin: '',
    photoUrl: '',
    kinName: '',
    kinPhone: '',
    kinRelationship: 'Spouse',
    bookletId: nextUnused.id,
    packageId: defaultPkg?.id || 'daily_basic',
    termMonths: Number(defaultTerm?.months || 6),
    dailyAmount: Number(defaultPkg?.minDailyAmount || 1000),
    targetGoal: null,
    membersText: '',
    previewSim: null
  };

  const wrapper = document.createElement('div');
  wrapper.className = 'max-w-[840px] space-y-5';

  const stepperHost = document.createElement('div');
  const bodyHost = document.createElement('div');
  wrapper.append(stepperHost, bodyHost);
  contentEl.appendChild(wrapper);

  function renderTopStepper() {
    stepperHost.replaceChildren(renderStepper({
      currentIndex: draft.step,
      steps: [
        { label: 'Details' },
        { label: bookletLabel },
        { label: 'Confirm' }
      ],
      onStepClick: (idx) => {
        if (idx < draft.step) {
          draft.step = idx;
          renderStep();
        }
      }
    }));
  }

  function renderStep1() {
    const card = document.createElement('section');
    card.className = 'card p-5 space-y-5';
    card.innerHTML = `
      <div class="pb-3 border-b border-border">
        <h2 class="section-title">Customer details</h2>
        <p class="text-[12px] text-text-muted mt-0.5">Personal identity and next of kin information</p>
      </div>
    `;

    const nameIn = renderInput({ value: draft.name, placeholder: 'Full legal name' });
    const phoneIn = renderInput({ type: 'tel', value: draft.phone, placeholder: '0803 000 0000' });
    const addrIn = renderTextarea({ rows: 2, value: draft.address, placeholder: 'Shop / home address in Asaba' });
    const idTypeSel = renderSelect({ value: draft.idType, options: ID_TYPES });
    const idNumIn = renderInput({ value: draft.idNumber, placeholder: 'ID number' });
    const bvnIn = renderInput({ value: draft.bvnNin, placeholder: '11-digit BVN or NIN' });

    const photoControl = renderFileInput({
      accept: 'image/*',
      label: 'Take / upload passport photo',
      helper: 'Camera or gallery photo (max 500 KB)',
      previewUrl: draft.photoUrl,
      onChange: (file, dataUrl) => {
        if (file && file.size > 500 * 1024) {
          toast.error('Photo must be 500 KB or smaller.');
          return;
        }
        draft.photoUrl = dataUrl || '';
      }
    });
    const innerFile = photoControl.querySelector('input[type="file"]');
    if (innerFile) innerFile.setAttribute('capture', 'user');

    const identityGrid = document.createElement('div');
    identityGrid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-4';

    const addrWrap = renderFormField({ label: 'Address', required: true, control: addrIn });
    addrWrap.classList.add('sm:col-span-2');

    identityGrid.append(
      renderFormField({ label: 'Full name', required: true, control: nameIn }),
      renderFormField({ label: 'Phone number', required: true, control: phoneIn }),
      addrWrap,
      renderFormField({ label: 'ID type', control: idTypeSel }),
      renderFormField({ label: 'ID number', control: idNumIn }),
      renderFormField({ label: 'BVN / NIN', control: bvnIn }),
      renderFormField({ label: 'Passport photo', control: photoControl })
    );

    const kinSection = document.createElement('div');
    kinSection.className = 'space-y-3 pt-4 border-t border-border';
    kinSection.innerHTML = '<div class="text-[12px] font-semibold uppercase tracking-wide text-text-muted">Next of kin</div>';

    const kinNameIn = renderInput({ value: draft.kinName, placeholder: 'Next of kin full name' });
    const kinPhoneIn = renderInput({ type: 'tel', value: draft.kinPhone, placeholder: 'Next of kin phone' });
    const kinRelSel = renderSelect({ value: draft.kinRelationship, options: KIN_RELATIONS });

    const kinGrid = document.createElement('div');
    kinGrid.className = 'grid grid-cols-1 sm:grid-cols-3 gap-4';
    kinGrid.append(
      renderFormField({ label: 'Next of kin name', control: kinNameIn }),
      renderFormField({ label: 'Next of kin phone', control: kinPhoneIn }),
      renderFormField({ label: 'Relationship', control: kinRelSel })
    );
    kinSection.appendChild(kinGrid);

    const errEl = document.createElement('p');
    errEl.className = 'field-error hidden';

    const footer = document.createElement('div');
    footer.className = 'pt-4 border-t border-border flex justify-end';
    footer.appendChild(renderButton({
      label: `Next: Assign ${bookletLabel.toLowerCase()}`,
      variant: 'primary',
      size: 'sm',
      icon: 'arrow-right',
      type: 'submit'
    }));

    const form = document.createElement('form');
    form.className = 'space-y-5';
    form.append(identityGrid, kinSection, errEl, footer);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errEl.classList.add('hidden');
      if (!nameIn.value.trim() || !phoneIn.value.trim() || !addrIn.value.trim()) {
        errEl.textContent = 'Name, phone number and address are required.';
        errEl.classList.remove('hidden');
        return;
      }
      const existing = await customersService.findByPhone(phoneIn.value.trim());
      if (existing) {
        errEl.textContent = 'A customer with this phone number is already registered.';
        errEl.classList.remove('hidden');
        return;
      }
      draft.name = nameIn.value.trim();
      draft.phone = phoneIn.value.trim();
      draft.address = addrIn.value.trim();
      draft.idType = idTypeSel.value;
      draft.idNumber = idNumIn.value.trim();
      draft.bvnNin = bvnIn.value.trim();
      draft.kinName = kinNameIn.value.trim();
      draft.kinPhone = kinPhoneIn.value.trim();
      draft.kinRelationship = kinRelSel.value;
      draft.step = 1;
      renderStep();
    });

    card.appendChild(form);
    bodyHost.replaceChildren(card);
  }

  function renderStep2() {
    const card = document.createElement('section');
    card.className = 'card p-5 space-y-5';
    card.innerHTML = `
      <div class="pb-3 border-b border-border">
        <h2 class="section-title">Assign ${escapeHtml(bookletLabel.toLowerCase())} &amp; savings plan</h2>
        <p class="text-[12px] text-text-muted mt-0.5">Select the package, term duration and daily target amount</p>
      </div>
    `;

    const stockBanner = document.createElement('div');
    stockBanner.className = 'p-3.5 border border-border rounded-[var(--radius)] bg-surface-muted/60 flex items-center justify-between gap-3';
    stockBanner.innerHTML = `
      <div>
        <div class="text-[11px] uppercase tracking-wide text-text-muted">Assigned ${escapeHtml(bookletLabel.toLowerCase())}</div>
        <div class="text-[15px] font-semibold text-text tabular-nums">${escapeHtml(formatBookletId(draft.bookletId))}</div>
      </div>
      <span class="mw-badge mw-badge-success">From your stock</span>
    `;

    const pkgSel = renderSelect({
      value: draft.packageId,
      options: activePackages.map((p) => ({ value: p.id, label: p.name }))
    });

    const termFieldHost = document.createElement('div');
    const pkgSpecificHost = document.createElement('div');
    pkgSpecificHost.className = 'space-y-3';

    const previewCard = document.createElement('div');
    previewCard.className = 'border border-border rounded-xl p-4 bg-surface-muted/40 space-y-3';
    previewCard.innerHTML = '<div class="text-[12px] font-semibold uppercase tracking-wide text-text-muted">Maturity projection</div>';
    const previewHost = document.createElement('div');
    previewCard.appendChild(previewHost);

    const dailyIn = renderMoneyInput({
      value: draft.dailyAmount,
      onChange: (val) => {
        draft.dailyAmount = Number(val || 0);
        updatePreview();
      }
    });

    function getCurrentPkg() {
      return activePackages.find((p) => p.id === draft.packageId) || activePackages[0];
    }

    function syncTermsForPkg() {
      const pkg = getCurrentPkg();
      const allowed = new Set((pkg?.allowedTerms || []).map(Number));
      const available = activeTerms.filter((tm) => allowed.size === 0 || allowed.has(Number(tm.months)));
      if (available.length > 0 && !available.some((tm) => Number(tm.months) === Number(draft.termMonths))) {
        draft.termMonths = Number(available[0].months);
      }
      const termSel = renderSelect({
        value: String(draft.termMonths),
        options: available.map((tm) => ({ value: String(tm.months), label: tm.label || `${tm.months} months` })),
        onChange: (val) => {
          draft.termMonths = Number(val);
          updatePreview();
        }
      });
      termFieldHost.replaceChildren(renderFormField({ label: 'Term duration', required: true, control: termSel }));
    }

    function syncPackageSpecific() {
      const pkg = getCurrentPkg();
      pkgSpecificHost.innerHTML = '';

      if (pkg?.id === 'target_save' || pkg?.category === 'Goal-based') {
        const goalIn = renderMoneyInput({
          value: draft.targetGoal ?? '',
          placeholder: 'Target amount (e.g. 150,000)',
          onChange: (v) => { draft.targetGoal = v === null ? null : Number(v); }
        });
        pkgSpecificHost.appendChild(renderFormField({
          label: 'Target savings goal (NGN)',
          hint: pkg.recalculateOnMissedDays
            ? 'Daily amount will recalculate if days are missed.'
            : 'Fixed daily amount towards your goal.',
          control: goalIn.element
        }));
      }

      if (pkg?.id === 'group_save' || pkg?.category === 'Group') {
        const memIn = renderInput({
          value: draft.membersText,
          placeholder: 'e.g. Ngozi Okafor, Chidi Okafor',
          onInput: (v) => { draft.membersText = v; }
        });
        pkgSpecificHost.appendChild(renderFormField({
          label: 'Group / family member names',
          hint: pkg.maxMembers ? `Comma-separated (maximum ${pkg.maxMembers} members)` : 'Comma-separated member names',
          control: memIn
        }));
      }

      if (pkg?.dailyCeiling) {
        const note = document.createElement('p');
        note.className = 'text-[12px] text-text-muted';
        note.textContent = `${pkg.name} daily deposit ceiling: ${formatMoney(pkg.dailyCeiling)}.`;
        pkgSpecificHost.appendChild(note);
      }
    }

    async function updatePreview() {
      const sim = await settingsService.simulateInterest({
        dailyAmount: draft.dailyAmount,
        packageId: draft.packageId,
        termMonths: draft.termMonths
      });
      draft.previewSim = sim;
      const maturityDate = dayjs().add(Number(draft.termMonths), 'month').format('YYYY-MM-DD');

      previewHost.replaceChildren(renderKvList({
        items: [
          { label: 'Maturity date', value: formatDate(maturityDate) },
          { label: 'Projected principal', value: formatMoney(sim.projectedPrincipal) },
          { label: `${interestLabel} rate`, value: `${sim.maturity.ratePercent}%` },
          { label: `Estimated ${interestLabel.toLowerCase()}`, value: formatMoney(sim.maturity.interestEarned) },
          { label: 'Estimated payout', value: formatMoney(sim.maturity.payable) }
        ]
      }));
    }

    pkgSel.addEventListener('change', () => {
      draft.packageId = pkgSel.value;
      const pkg = getCurrentPkg();
      if (pkg?.minDailyAmount && draft.dailyAmount < Number(pkg.minDailyAmount)) {
        draft.dailyAmount = Number(pkg.minDailyAmount);
        dailyIn.setValue(draft.dailyAmount);
      }
      syncTermsForPkg();
      syncPackageSpecific();
      updatePreview();
    });

    syncTermsForPkg();
    syncPackageSpecific();
    updatePreview();

    const twoCol = document.createElement('div');
    twoCol.className = 'grid grid-cols-1 md:grid-cols-[1.2fr_1fr] gap-5 items-start';

    const leftFields = document.createElement('div');
    leftFields.className = 'space-y-3.5';
    leftFields.append(
      stockBanner,
      renderFormField({ label: 'Package', required: true, control: pkgSel }),
      termFieldHost,
      renderFormField({ label: 'Daily amount (NGN)', required: true, control: dailyIn.element }),
      pkgSpecificHost
    );

    twoCol.append(leftFields, previewCard);

    const errEl = document.createElement('p');
    errEl.className = 'field-error hidden';

    const btnRow = document.createElement('div');
    btnRow.className = 'pt-4 border-t border-border flex items-center justify-between gap-2';
    btnRow.appendChild(renderButton({
      label: 'Back',
      variant: 'secondary',
      size: 'sm',
      icon: 'chevron-left',
      onClick: () => {
        draft.step = 0;
        renderStep();
      }
    }));

    btnRow.appendChild(renderButton({
      label: 'Review & confirm',
      variant: 'primary',
      size: 'sm',
      icon: 'arrow-right',
      type: 'submit'
    }));

    const form = document.createElement('form');
    form.className = 'space-y-5';
    form.append(twoCol, errEl, btnRow);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      errEl.classList.add('hidden');
      const pkg = getCurrentPkg();
      const globalMin = Number(allSettings.collectionRules?.minAmount || 0);
      const minRequired = Math.max(globalMin, Number(pkg?.minDailyAmount || 0));
      if (!draft.dailyAmount || draft.dailyAmount < minRequired) {
        errEl.textContent = `Daily amount must be at least ${formatMoney(minRequired)}.`;
        errEl.classList.remove('hidden');
        return;
      }
      if (pkg?.maxDailyAmount && draft.dailyAmount > Number(pkg.maxDailyAmount)) {
        errEl.textContent = `Daily amount cannot exceed ${formatMoney(pkg.maxDailyAmount)}.`;
        errEl.classList.remove('hidden');
        return;
      }
      if (pkg?.dailyCeiling && draft.dailyAmount > Number(pkg.dailyCeiling)) {
        errEl.textContent = `Daily amount cannot exceed ${formatMoney(pkg.dailyCeiling)}.`;
        errEl.classList.remove('hidden');
        return;
      }
      const members = draft.membersText
        ? draft.membersText.split(',').map((s) => s.trim()).filter(Boolean)
        : [];
      if (pkg?.maxMembers && members.length > Number(pkg.maxMembers)) {
        errEl.textContent = `Maximum ${pkg.maxMembers} members permitted for ${pkg.name}.`;
        errEl.classList.remove('hidden');
        return;
      }
      draft.step = 2;
      renderStep();
    });

    card.appendChild(form);
    bodyHost.replaceChildren(card);
  }

  function renderStep3() {
    const pkg = activePackages.find((p) => p.id === draft.packageId);
    const term = activeTerms.find((tm) => Number(tm.months) === Number(draft.termMonths));
    const maturityDate = dayjs().add(Number(draft.termMonths), 'month').format('YYYY-MM-DD');

    const card = document.createElement('section');
    card.className = 'card p-5 space-y-5';
    card.innerHTML = `
      <div class="pb-3 border-b border-border">
        <h2 class="section-title">Confirm onboarding</h2>
        <p class="text-[12px] text-text-muted mt-0.5">Review customer identity and booklet plan before creating account</p>
      </div>
    `;

    const summaryGrid = document.createElement('div');
    summaryGrid.className = 'grid grid-cols-1 md:grid-cols-2 gap-4';

    const cusCard = document.createElement('div');
    cusCard.className = 'border border-border rounded-xl p-4 space-y-2';
    cusCard.innerHTML = '<div class="text-[12px] font-semibold uppercase tracking-wide text-text-muted">Customer summary</div>';
    cusCard.appendChild(renderKvList({
      items: [
        { label: 'Full name', value: draft.name },
        { label: 'Phone', value: draft.phone },
        { label: 'Address', value: draft.address },
        { label: 'Next of kin', value: draft.kinName ? `${draft.kinName} (${draft.kinRelationship})` : '—' }
      ]
    }));

    const planCard = document.createElement('div');
    planCard.className = 'border border-border rounded-xl p-4 space-y-2';
    planCard.innerHTML = `<div class="text-[12px] font-semibold uppercase tracking-wide text-text-muted">${escapeHtml(bookletLabel)} &amp; plan</div>`;
    planCard.appendChild(renderKvList({
      items: [
        { label: `${bookletLabel} ID`, value: formatBookletId(draft.bookletId) },
        { label: 'Package & term', value: `${pkg?.name || draft.packageId} · ${term?.label || `${draft.termMonths}m`}` },
        { label: 'Daily amount', value: formatMoney(draft.dailyAmount) },
        { label: 'Maturity date', value: formatDate(maturityDate) },
        { label: `Estimated ${interestLabel.toLowerCase()}`, value: draft.previewSim ? formatMoney(draft.previewSim.maturity.interestEarned) : '—' }
      ]
    }));

    summaryGrid.append(cusCard, planCard);

    const errEl = document.createElement('p');
    errEl.className = 'field-error hidden';

    const btnRow = document.createElement('div');
    btnRow.className = 'pt-4 border-t border-border flex items-center justify-between gap-2';

    const backBtn = renderButton({
      label: 'Back',
      variant: 'secondary',
      size: 'sm',
      icon: 'chevron-left',
      onClick: () => {
        draft.step = 1;
        renderStep();
      }
    });

    const submitBtn = renderButton({
      label: 'Confirm & create',
      variant: 'primary',
      size: 'sm',
      icon: 'check',
      onClick: async () => {
        errEl.classList.add('hidden');
        submitBtn.disabled = true;
        try {
          const members = draft.membersText
            ? draft.membersText.split(',').map((s) => s.trim()).filter(Boolean)
            : [];
          const created = await customersService.create({
            name: draft.name,
            phone: draft.phone,
            address: draft.address,
            idType: draft.idType,
            idNumber: draft.idNumber,
            bvnNin: draft.bvnNin,
            photoUrl: draft.photoUrl,
            nextOfKin: {
              name: draft.kinName,
              phone: draft.kinPhone,
              relationship: draft.kinRelationship
            },
            agentId: session.userId,
            initialBooklet: {
              bookletId: draft.bookletId,
              packageId: draft.packageId,
              termMonths: draft.termMonths,
              dailyAmount: draft.dailyAmount,
              targetGoal: draft.targetGoal,
              members
            }
          });
          renderSuccess(created);
        } catch (err) {
          errEl.textContent = err?.message || 'Unable to onboard customer.';
          errEl.classList.remove('hidden');
          submitBtn.disabled = false;
        }
      }
    });

    btnRow.append(backBtn, submitBtn);
    card.append(summaryGrid, errEl, btnRow);
    bodyHost.replaceChildren(card);
  }

  function renderSuccess(created) {
    stepperHost.innerHTML = '';
    const card = document.createElement('section');
    card.className = 'card max-w-[540px] p-5 space-y-4 border-accent';
    const bId = created.booklet?.id || draft.bookletId;
    card.innerHTML = `
      <div class="space-y-1">
        <div class="text-[12px] font-medium uppercase tracking-wide text-accent">Onboarding complete</div>
        <h2 class="section-title">Give ${escapeHtml(bookletLabel.toLowerCase())} to customer</h2>
        <p class="text-[13px] text-text-muted">${escapeHtml(created.customer.name)} is now active with ${escapeHtml(bookletLabel.toLowerCase())}:</p>
      </div>
      <div class="p-4 border border-border rounded-[var(--radius)] bg-surface-muted text-center">
        <div class="text-[11px] uppercase tracking-wide text-text-muted">${escapeHtml(bookletLabel)} ID</div>
        <div class="text-[22px] font-semibold text-text tabular-nums mt-0.5">${escapeHtml(formatBookletId(bId))}</div>
      </div>
    `;

    const actions = document.createElement('div');
    actions.className = 'pt-2 flex flex-wrap items-center gap-2.5';
    actions.append(
      renderButton({
        label: 'Collect first payment',
        variant: 'primary',
        size: 'sm',
        icon: 'wallet',
        onClick: () => { navigateAgent(`/agent/collect.html?bookletId=${encodeURIComponent(bId)}`); }
      }),
      renderButton({
        label: 'Onboard another',
        variant: 'secondary',
        size: 'sm',
        icon: 'plus',
        onClick: () => { navigateAgent('/agent/onboard.html'); }
      }),
      renderButton({
        label: 'Back to customers',
        variant: 'ghost',
        size: 'sm',
        onClick: () => { navigateAgent('/agent/customers.html'); }
      })
    );

    card.appendChild(actions);
    bodyHost.replaceChildren(card);
  }

  function renderStep() {
    renderTopStepper();
    if (draft.step === 0) renderStep1();
    else if (draft.step === 1) renderStep2();
    else renderStep3();
  }

  renderStep();
}

export const initPage = initAgentOnboardPage;
if (!window.__MW_AGENT_ROUTER__) initAgentOnboardPage();
