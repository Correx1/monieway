import { initAdminShell } from './shell.js';
import {
  renderButton,
  renderFileInput,
  renderFormField,
  renderInput,
  renderKvList,
  renderSearchableSelect,
  renderSelect,
  renderStepper,
  renderSwitch,
  renderTextarea
} from '../components/index.js';
import { formatPhone } from '../core/format.js';
import { can } from '../core/rbac.js';
import { toast } from '../core/ui.js';
import { agentsService, bookletsService, customersService, settingsService } from '../services/index.js';
import {
  createBookletPlanForm,
  ID_TYPE_OPTIONS,
  isValidNigerianPhone,
  KIN_RELATIONSHIP_OPTIONS,
  normalizeNigerianPhone
} from './customer-modals.js';

async function initNewCustomer() {
  const shell = await initAdminShell({
    pageId: 'customers',
    title: 'New customer',
    subtitle: 'Onboard customer identity, next of kin and optional initial booklet',
    breadcrumb: [
      { label: 'Admin', href: '/admin/dashboard.html' },
      { label: 'Customers', href: '/admin/customers/index.html' },
      { label: 'New customer' }
    ],
    permission: 'customers.create'
  });

  if (!shell) return;

  const [agentsRes, settingsMap, unusedRes] = await Promise.all([
    agentsService.list({ pageSize: Infinity }),
    settingsService.getAll(),
    bookletsService.list({ filters: { status: 'unused' }, pageSize: 100 })
  ]);

  const agents = agentsRes.items || [];
  const packages = (settingsMap.packages || []).filter((p) => p.active !== false);
  const terms = settingsMap.terms?.items || [];
  const unusedBooklets = unusedRes.items || [];
  const bookletLabel = settingsMap.labels?.booklet || 'Booklet';
  const agentLabel = settingsMap.labels?.agent || 'Agent';
  const canAssignBooklet = can('booklets.assign', shell.session);

  const draft = {
    name: '',
    phone: '',
    address: '',
    agentId: agents[0]?.id || '',
    idType: 'NIN Slip',
    idNumber: '',
    bvnNin: '',
    photoUrl: '',
    kinName: '',
    kinPhone: '',
    kinRelationship: 'Spouse',
    assignBookletNow: false,
    bookletId: unusedBooklets[0]?.id || '',
    packageId: packages[0]?.id || 'daily_basic',
    termMonths: String(terms[1]?.months || terms[0]?.months || 6),
    dailyAmount: 2000
  };

  let currentStep = 0;
  let fieldErrors = {};

  const card = document.createElement('section');
  card.className = 'card max-w-[760px] space-y-6';

  const stepperHost = document.createElement('div');
  const stepBody = document.createElement('div');
  const footer = document.createElement('div');
  footer.className = 'flex items-center justify-between gap-3 pt-4 border-t border-border';

  card.append(stepperHost, stepBody, footer);
  shell.contentEl.appendChild(card);

  let bookletPlanCtrl = null;

  async function validateStep(stepIndex) {
    fieldErrors = {};
    if (stepIndex === 0) {
      if (!draft.name.trim()) fieldErrors.name = 'Full name is required.';
      if (!draft.phone.trim()) {
        fieldErrors.phone = 'Phone number is required.';
      } else if (!isValidNigerianPhone(draft.phone)) {
        fieldErrors.phone = 'Enter a valid Nigerian mobile number (e.g. 0803 123 4567).';
      } else {
        const existing = await customersService.findByPhone(normalizeNigerianPhone(draft.phone));
        if (existing) {
          fieldErrors.phone = `Phone already belongs to ${existing.name}.`;
        }
      }
      if (!draft.address.trim()) fieldErrors.address = 'Residential address is required.';
      if (!draft.agentId) fieldErrors.agentId = `Select an assigned ${agentLabel.toLowerCase()}.`;
    } else if (stepIndex === 1) {
      if (draft.bvnNin.trim() && !/^\d{11}$/.test(draft.bvnNin.trim())) {
        fieldErrors.bvnNin = 'BVN or NIN must be 11 digits when provided.';
      }
      if (!draft.kinName.trim()) fieldErrors.kinName = 'Next of kin name is required.';
      if (!draft.kinPhone.trim()) {
        fieldErrors.kinPhone = 'Next of kin phone is required.';
      } else if (!isValidNigerianPhone(draft.kinPhone)) {
        fieldErrors.kinPhone = 'Enter a valid Nigerian mobile number for next of kin.';
      }
    } else if (stepIndex === 2 && draft.assignBookletNow && bookletPlanCtrl) {
      const errMsg = bookletPlanCtrl.validate();
      if (errMsg) fieldErrors.booklet = errMsg;
    }
    return Object.keys(fieldErrors).length === 0;
  }

  async function submitCustomer({ redirectToAddBooklet = false }) {
    if (!(await validateStep(2))) {
      render();
      return;
    }

    try {
      const payload = {
        name: draft.name.trim(),
        phone: normalizeNigerianPhone(draft.phone),
        address: draft.address.trim(),
        agentId: draft.agentId,
        idType: draft.idType,
        idNumber: draft.idNumber.trim(),
        bvnNin: draft.bvnNin.trim(),
        photoUrl: draft.photoUrl,
        nextOfKin: {
          name: draft.kinName.trim(),
          phone: normalizeNigerianPhone(draft.kinPhone),
          relationship: draft.kinRelationship
        },
        ...(draft.assignBookletNow && canAssignBooklet && bookletPlanCtrl ? {
          initialBooklet: bookletPlanCtrl.getValue()
        } : {})
      };

      const created = await customersService.create(payload);
      toast('Customer created');
      const nextUrl = redirectToAddBooklet
        ? `/admin/customers/detail.html?id=${encodeURIComponent(created.customer.id)}&action=add-booklet`
        : `/admin/customers/detail.html?id=${encodeURIComponent(created.customer.id)}`;
      window.location.href = nextUrl;
    } catch (err) {
      toast.error(err?.message || 'Unable to create customer.');
    }
  }

  async function render() {
    stepperHost.replaceChildren(renderStepper({
      currentIndex: currentStep,
      steps: [
        { label: 'Personal details', description: 'Contact & agent' },
        { label: 'KYC & next of kin', description: 'ID & passport photo' },
        { label: 'Review & booklet', description: 'Confirm onboarding' }
      ],
      onStepClick: (idx) => {
        if (idx < currentStep) {
          currentStep = idx;
          render();
        }
      }
    }));

    stepBody.innerHTML = '';

    if (currentStep === 0) {
      const grid = document.createElement('div');
      grid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-4';

      grid.appendChild(renderFormField({
        label: 'Full name',
        required: true,
        error: fieldErrors.name,
        control: renderInput({
          value: draft.name,
          placeholder: 'e.g. Ngozi Okafor',
          error: Boolean(fieldErrors.name),
          onInput: (v) => { draft.name = v; }
        })
      }));

      grid.appendChild(renderFormField({
        label: 'Phone number',
        required: true,
        hint: 'Nigerian format (e.g. 0803 123 4567)',
        error: fieldErrors.phone,
        control: renderInput({
          type: 'tel',
          value: draft.phone,
          placeholder: '0803 123 4567',
          error: Boolean(fieldErrors.phone),
          onInput: (v) => { draft.phone = v; }
        })
      }));

      const addrWrap = document.createElement('div');
      addrWrap.className = 'sm:col-span-2';
      addrWrap.appendChild(renderFormField({
        label: 'Residential / shop address',
        required: true,
        error: fieldErrors.address,
        control: renderTextarea({
          value: draft.address,
          rows: 2,
          placeholder: 'Street address in Asaba',
          error: Boolean(fieldErrors.address),
          onInput: (v) => { draft.address = v; }
        })
      }));
      grid.appendChild(addrWrap);

      const agentCtrl = renderSearchableSelect({
        value: draft.agentId,
        placeholder: `Select ${agentLabel.toLowerCase()}`,
        error: Boolean(fieldErrors.agentId),
        options: agents.map((a) => ({ value: a.id, label: `${a.name} — ${a.zone}` })),
        onChange: (v) => { draft.agentId = v; }
      });
      const agentWrap = document.createElement('div');
      agentWrap.className = 'sm:col-span-2';
      agentWrap.appendChild(renderFormField({
        label: `Assigned ${agentLabel.toLowerCase()}`,
        required: true,
        error: fieldErrors.agentId,
        control: agentCtrl.element
      }));
      grid.appendChild(agentWrap);

      stepBody.appendChild(grid);
    } else if (currentStep === 1) {
      const grid = document.createElement('div');
      grid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-4';

      grid.appendChild(renderFormField({
        label: 'ID type',
        control: renderSelect({
          value: draft.idType,
          options: ID_TYPE_OPTIONS,
          onChange: (v) => { draft.idType = v; }
        })
      }));

      grid.appendChild(renderFormField({
        label: 'ID number',
        control: renderInput({
          value: draft.idNumber,
          placeholder: 'Document number',
          onInput: (v) => { draft.idNumber = v; }
        })
      }));

      grid.appendChild(renderFormField({
        label: 'BVN / NIN',
        hint: '11-digit verification number (optional)',
        error: fieldErrors.bvnNin,
        control: renderInput({
          value: draft.bvnNin,
          placeholder: '11 digits',
          error: Boolean(fieldErrors.bvnNin),
          onInput: (v) => { draft.bvnNin = v; }
        })
      }));

      grid.appendChild(renderFormField({
        label: 'Passport photo',
        control: renderFileInput({
          label: 'Upload passport photo',
          previewUrl: draft.photoUrl,
          onChange: (_file, dataUrl) => { draft.photoUrl = dataUrl || ''; }
        })
      }));

      grid.appendChild(renderFormField({
        label: 'Next of kin full name',
        required: true,
        error: fieldErrors.kinName,
        control: renderInput({
          value: draft.kinName,
          placeholder: 'Full name',
          error: Boolean(fieldErrors.kinName),
          onInput: (v) => { draft.kinName = v; }
        })
      }));

      grid.appendChild(renderFormField({
        label: 'Next of kin phone',
        required: true,
        error: fieldErrors.kinPhone,
        control: renderInput({
          type: 'tel',
          value: draft.kinPhone,
          placeholder: '0803 123 4567',
          error: Boolean(fieldErrors.kinPhone),
          onInput: (v) => { draft.kinPhone = v; }
        })
      }));

      grid.appendChild(renderFormField({
        label: 'Relationship',
        control: renderSelect({
          value: draft.kinRelationship,
          options: KIN_RELATIONSHIP_OPTIONS,
          onChange: (v) => { draft.kinRelationship = v; }
        })
      }));

      stepBody.appendChild(grid);
    } else {
      const wrap = document.createElement('div');
      wrap.className = 'space-y-4';

      const selectedAgent = agents.find((a) => a.id === draft.agentId);
      wrap.appendChild(renderKvList({
        items: [
          { label: 'Full name', value: draft.name },
          { label: 'Phone', value: formatPhone(draft.phone) },
          { label: 'Address', value: draft.address },
          { label: `Assigned ${agentLabel.toLowerCase()}`, value: selectedAgent?.name || '—' },
          { label: 'ID', value: draft.idNumber ? `${draft.idType} (${draft.idNumber})` : draft.idType },
          { label: 'BVN / NIN', value: draft.bvnNin || '—' },
          { label: 'Next of kin', value: `${draft.kinName} (${draft.kinRelationship}) · ${formatPhone(draft.kinPhone)}` }
        ]
      }));

      if (canAssignBooklet && unusedBooklets.length > 0) {
        const bookletBox = document.createElement('div');
        bookletBox.className = 'border border-border rounded-[var(--radius)] p-4 space-y-3 bg-surface-muted';

        bookletBox.appendChild(renderSwitch({
          label: `Assign initial ${bookletLabel.toLowerCase()} now`,
          hint: 'Assign the next unused pre-printed booklet during onboarding.',
          checked: draft.assignBookletNow,
          onChange: (checked) => {
            draft.assignBookletNow = checked;
            render();
          }
        }));

        if (draft.assignBookletNow) {
          if (!bookletPlanCtrl) {
            bookletPlanCtrl = await createBookletPlanForm({
              unusedBooklets,
              agentId: draft.agentId,
              settingsMap
            });
          }
          const planWrap = document.createElement('div');
          planWrap.className = 'pt-2 border-t border-border space-y-2';
          planWrap.appendChild(bookletPlanCtrl.element);
          if (fieldErrors.booklet) {
            const err = document.createElement('p');
            err.className = 'field-error';
            err.textContent = fieldErrors.booklet;
            planWrap.appendChild(err);
          }
          bookletBox.appendChild(planWrap);
        }

        wrap.appendChild(bookletBox);
      }

      stepBody.appendChild(wrap);
    }

    // Footer buttons
    footer.innerHTML = '';
    const leftAction = currentStep === 0
      ? renderButton({
          label: 'Cancel',
          variant: 'secondary',
          size: 'sm',
          onClick: () => { window.location.href = '/admin/customers/index.html'; }
        })
      : renderButton({
          label: 'Back',
          variant: 'secondary',
          size: 'sm',
          onClick: () => {
            currentStep -= 1;
            render();
          }
        });

    const rightWrap = document.createElement('div');
    rightWrap.className = 'flex flex-wrap items-center gap-2';

    if (currentStep < 2) {
      rightWrap.appendChild(renderButton({
        label: 'Continue',
        variant: 'primary',
        size: 'sm',
        onClick: async () => {
          const ok = await validateStep(currentStep);
          if (ok) {
            currentStep += 1;
          }
          render();
        }
      }));
    } else {
      if (canAssignBooklet && !draft.assignBookletNow) {
        rightWrap.appendChild(renderButton({
          label: `Create & add ${bookletLabel.toLowerCase()}`,
          variant: 'secondary',
          size: 'sm',
          onClick: () => submitCustomer({ redirectToAddBooklet: true })
        }));
      }
      rightWrap.appendChild(renderButton({
        label: 'Create customer',
        variant: 'primary',
        size: 'sm',
        onClick: () => submitCustomer({ redirectToAddBooklet: false })
      }));
    }

    footer.append(leftAction, rightWrap);
  }

  render();
}

export const initPage = initNewCustomer;
if (!window.__MW_ADMIN_ROUTER__) initNewCustomer();
