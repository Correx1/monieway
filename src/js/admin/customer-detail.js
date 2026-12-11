import { initAdminShell } from './shell.js';
import {
  confirmDialog,
  createDataTable,
  openDrawer,
  renderButton,
  renderDropdownMenu,
  renderEmptyState,
  renderErrorState,
  renderFormField,
  renderIcon,
  renderInput,
  renderKvList,
  renderSelect,
  renderSkeleton,
  renderStatCard,
  renderTabs,
  renderTextarea
} from '../components/index.js';
import { escapeHtml, formatBookletId, formatDate, formatDateTime, formatMoney, formatPhone } from '../core/format.js';
import { can } from '../core/rbac.js';
import { toast } from '../core/ui.js';
import {
  agentsService,
  auditService,
  bookletsService,
  collectionsService,
  customersService,
  settingsService,
  withdrawalsService
} from '../services/index.js';
import {
  ID_TYPE_OPTIONS,
  KIN_RELATIONSHIP_OPTIONS,
  isValidNigerianPhone,
  normalizeNigerianPhone,
  openAddBookletModal,
  openReassignAgentModal
} from './customer-modals.js';

const BOOKLET_STATUS_LABELS = {
  active: 'Active',
  matured: 'Matured',
  withdrawn: 'Withdrawn',
  closed: 'Closed',
  unused: 'Unused'
};

const BOOKLET_STATUS_BADGES = {
  active: 'mw-badge-success',
  matured: 'mw-badge-info',
  withdrawn: 'mw-badge-neutral',
  closed: 'mw-badge-neutral',
  unused: 'mw-badge-warning'
};

function getInitials(name = '') {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CU';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function makeBadge(label, toneClass = 'mw-badge-neutral') {
  const span = document.createElement('span');
  span.className = `mw-badge ${toneClass}`;
  const dot = document.createElement('span');
  dot.className = 'mw-badge-dot';
  span.append(dot, document.createTextNode(label));
  return span;
}

function renderCustomerAvatar({ name = '', photoUrl = '' } = {}, { size = 'md' } = {}) {
  const dim = size === 'lg' ? 'w-16 h-16 text-[18px]' : 'w-14 h-14 text-[16px]';
  const makeFallback = () => {
    const circle = document.createElement('div');
    circle.className = `${dim} rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700 font-semibold flex items-center justify-center shrink-0 select-none`;
    circle.textContent = getInitials(name);
    circle.setAttribute('aria-hidden', 'true');
    return circle;
  };
  if (photoUrl) {
    const img = document.createElement('img');
    img.src = photoUrl;
    img.alt = name || 'Customer';
    img.className = `${dim} rounded-full object-cover border border-border bg-surface-muted shrink-0`;
    img.addEventListener('error', () => img.replaceWith(makeFallback()));
    return img;
  }
  return makeFallback();
}

async function initCustomerDetail() {
  const params = new URLSearchParams(window.location.search);
  const customerId = params.get('id');
  let isEditing = params.get('edit') === '1';
  let activeTabId = 'overview';

  const shell = await initAdminShell({
    pageId: 'customers',
    title: 'Customer detail',
    breadcrumb: [
      { label: 'Admin', href: '/admin/dashboard.html' },
      { label: 'Customers', href: '/admin/customers/index.html' },
      { label: 'Detail' }
    ],
    permission: 'customers.view'
  });

  if (!shell) return;

  if (!customerId) {
    shell.contentEl.appendChild(renderErrorState({
      title: 'Missing customer ID',
      message: 'Select a customer from the Customers list to inspect their account.',
      retryLabel: 'Back to customers',
      onRetry: () => { window.location.href = '/admin/customers/index.html'; }
    }));
    return;
  }

  const [labels, packages, agentsRes] = await Promise.all([
    settingsService.getGroup('labels'),
    settingsService.getGroup('packages'),
    agentsService.list({ pageSize: Infinity })
  ]);

  const bookletLabel = labels.booklet || 'Booklet';
  const agentLabel = labels.agent || 'Agent';
  const grantLabel = labels.grant || 'Grant';
  const pkgMap = new Map((packages || []).map((p) => [p.id, p.name]));
  const agents = agentsRes.items || [];

  function syncEditQueryParam(editing) {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (editing) url.searchParams.set('edit', '1');
    else url.searchParams.delete('edit');
    window.history.replaceState({}, '', url);
  }

  async function toggleCustomerStatus(customer, nextStatus) {
    const goingInactive = nextStatus === 'inactive';
    const ok = await confirmDialog({
      title: goingInactive ? 'Set customer status to Inactive?' : 'Set customer status to Active?',
      message: goingInactive
        ? `${customer.name}'s savings history and booklets remain intact. They will simply be paused from portal login and new collections until set active again.`
        : `Restore active status for ${customer.name} so they can resume collections and portal access?`,
      confirmLabel: goingInactive ? 'Set inactive' : 'Set active',
      danger: false
    });
    if (!ok) return false;
    try {
      await customersService.setStatus(customer.id, nextStatus);
      toast.success(goingInactive ? 'Customer status set to Inactive' : 'Customer status set to Active');
      await renderCustomerView();
      return true;
    } catch (err) {
      toast.error(err?.message || 'Unable to update customer status.');
      return false;
    }
  }

  function buildInlineEditForm(customer) {
    let draftPhotoUrl = customer.photoUrl || '';

    const card = document.createElement('section');
    card.className = 'card max-w-[920px] p-5 space-y-5';

    const head = document.createElement('div');
    head.className = 'pb-3 border-b border-border flex flex-wrap items-start justify-between gap-3';
    head.innerHTML = `
      <div>
        <h2 class="section-title">Edit customer profile</h2>
        <p class="text-[12px] text-text-muted mt-0.5">Update identity, photo, contact details and next of kin inline</p>
      </div>
    `;
    card.appendChild(head);

    const form = document.createElement('form');
    form.className = 'space-y-5';

    const nameInput = renderInput({
      value: customer.name || '',
      placeholder: 'Full legal name',
      onInput: () => {
        if (!draftPhotoUrl) syncAvatar();
      }
    });
    const phoneInput = renderInput({ type: 'tel', value: customer.phone || '', placeholder: '0803 123 4567' });
    const addressInput = renderTextarea({ value: customer.address || '', rows: 2, placeholder: 'Residential or shop address' });
    const idTypeSelect = renderSelect({ options: ID_TYPE_OPTIONS, value: customer.idType || '', placeholder: 'Select ID type' });
    const idNumInput = renderInput({ value: customer.idNumber || '', placeholder: 'Document number' });
    const bvnInput = renderInput({ value: customer.bvnNin || '', placeholder: '11-digit BVN or NIN' });
    const kinNameInput = renderInput({ value: customer.nextOfKin?.name || '', placeholder: 'Full name' });
    const kinPhoneInput = renderInput({ type: 'tel', value: customer.nextOfKin?.phone || '', placeholder: '0803 123 4567' });
    const kinRelSelect = renderSelect({
      options: KIN_RELATIONSHIP_OPTIONS,
      value: customer.nextOfKin?.relationship || '',
      placeholder: 'Relationship'
    });

    // Photo (DP) picker row
    const photoRow = document.createElement('div');
    photoRow.className = 'flex items-center gap-4 p-3.5 rounded-xl border border-border bg-surface-muted/40';
    const avatarHost = document.createElement('div');
    avatarHost.className = 'shrink-0';

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/png,image/jpeg,image/webp';
    fileInput.className = 'hidden';

    const photoMeta = document.createElement('div');
    photoMeta.className = 'min-w-0 flex-1 space-y-1.5';
    const photoTitle = document.createElement('div');
    photoTitle.className = 'text-[13px] font-medium text-text';
    photoTitle.textContent = 'Customer photo';

    const photoBtns = document.createElement('div');
    photoBtns.className = 'flex flex-wrap items-center gap-2';

    const uploadBtn = renderButton({
      label: draftPhotoUrl ? 'Change photo' : 'Upload photo',
      variant: 'secondary',
      size: 'sm',
      icon: 'upload',
      onClick: () => fileInput.click()
    });

    const removeBtn = renderButton({
      label: 'Remove',
      variant: 'ghost',
      size: 'sm',
      onClick: () => {
        draftPhotoUrl = '';
        fileInput.value = '';
        syncAvatar();
      }
    });

    const photoHint = document.createElement('p');
    photoHint.className = 'text-[11px] text-text-muted';
    photoHint.textContent = 'PNG, JPG or WebP · Max 500 KB';

    function syncAvatar() {
      avatarHost.replaceChildren(renderCustomerAvatar({
        name: nameInput.value.trim() || customer.name,
        photoUrl: draftPhotoUrl
      }, { size: 'lg' }));
      const lbl = uploadBtn.querySelector('span');
      if (lbl) lbl.textContent = draftPhotoUrl ? 'Change photo' : 'Upload photo';
      removeBtn.classList.toggle('hidden', !draftPhotoUrl);
    }

    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        toast.error('Please select a PNG, JPG or WebP image.');
        fileInput.value = '';
        return;
      }
      if (file.size > 500 * 1024) {
        toast.error('Photo must be 500 KB or smaller.');
        fileInput.value = '';
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        draftPhotoUrl = String(reader.result || '');
        syncAvatar();
      };
      reader.readAsDataURL(file);
    });

    photoBtns.append(uploadBtn, removeBtn);
    photoMeta.append(photoTitle, photoBtns, photoHint);
    photoRow.append(fileInput, avatarHost, photoMeta);
    syncAvatar();
    form.appendChild(photoRow);

    // Section 1: Personal details
    const personalSec = document.createElement('div');
    personalSec.className = 'space-y-3';
    personalSec.innerHTML = '<div class="text-[12px] font-semibold uppercase tracking-wide text-text-muted">Personal details</div>';
    const personalGrid = document.createElement('div');
    personalGrid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-4';
    const addrWrap = renderFormField({ label: 'Address', required: true, control: addressInput });
    addrWrap.classList.add('sm:col-span-2');
    personalGrid.append(
      renderFormField({ label: 'Full name', required: true, control: nameInput }),
      renderFormField({ label: 'Phone number', required: true, control: phoneInput }),
      addrWrap
    );
    personalSec.appendChild(personalGrid);
    form.appendChild(personalSec);

    // Section 2: Identity & KYC
    const kycSec = document.createElement('div');
    kycSec.className = 'space-y-3 pt-4 border-t border-border';
    kycSec.innerHTML = '<div class="text-[12px] font-semibold uppercase tracking-wide text-text-muted">Identity &amp; KYC</div>';
    const kycGrid = document.createElement('div');
    kycGrid.className = 'grid grid-cols-1 sm:grid-cols-3 gap-4';
    kycGrid.append(
      renderFormField({ label: 'ID type', control: idTypeSelect }),
      renderFormField({ label: 'ID number', control: idNumInput }),
      renderFormField({ label: 'BVN / NIN', control: bvnInput })
    );
    kycSec.appendChild(kycGrid);
    form.appendChild(kycSec);

    // Section 3: Next of kin
    const kinSec = document.createElement('div');
    kinSec.className = 'space-y-3 pt-4 border-t border-border';
    kinSec.innerHTML = '<div class="text-[12px] font-semibold uppercase tracking-wide text-text-muted">Next of kin</div>';
    const kinGrid = document.createElement('div');
    kinGrid.className = 'grid grid-cols-1 sm:grid-cols-3 gap-4';
    kinGrid.append(
      renderFormField({ label: 'Next of kin name', required: true, control: kinNameInput }),
      renderFormField({ label: 'Kin phone', required: true, control: kinPhoneInput }),
      renderFormField({ label: 'Relationship', control: kinRelSelect })
    );
    kinSec.appendChild(kinGrid);
    form.appendChild(kinSec);

    const errorBanner = document.createElement('p');
    errorBanner.className = 'field-error hidden';
    form.appendChild(errorBanner);

    const footer = document.createElement('div');
    footer.className = 'pt-4 border-t border-border flex items-center justify-end gap-2';
    footer.append(
      renderButton({
        label: 'Cancel',
        variant: 'secondary',
        size: 'sm',
        onClick: () => {
          isEditing = false;
          syncEditQueryParam(false);
          renderCustomerView();
        }
      }),
      renderButton({
        label: 'Save changes',
        variant: 'primary',
        size: 'sm',
        icon: 'check',
        type: 'submit'
      })
    );
    form.appendChild(footer);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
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
        errorBanner.textContent = 'Enter a valid phone number for next of kin.';
        errorBanner.classList.remove('hidden');
        return;
      }

      try {
        await customersService.update(customer.id, {
          name,
          phone,
          address,
          idType: idTypeSelect.value,
          idNumber: idNumInput.value.trim(),
          bvnNin: bvnInput.value.trim(),
          photoUrl: draftPhotoUrl,
          nextOfKin: {
            name: kinName,
            phone: kinPhone,
            relationship: kinRelSelect.value
          }
        });
        toast.success('Customer profile updated');
        isEditing = false;
        syncEditQueryParam(false);
        await renderCustomerView();
      } catch (err) {
        errorBanner.textContent = err?.message || 'Unable to update customer.';
        errorBanner.classList.remove('hidden');
      }
    });

    card.appendChild(form);
    return card;
  }

  async function renderCustomerView() {
    shell.contentEl.replaceChildren(renderSkeleton({ variant: 'card' }));

    let summary;
    let customer;
    try {
      [customer, summary] = await Promise.all([
        customersService.getById(customerId),
        customersService.getSummary(customerId)
      ]);
    } catch (err) {
      shell.contentEl.replaceChildren(renderErrorState({
        title: 'Unable to load customer',
        message: err?.message || 'Customer record could not be loaded.',
        onRetry: renderCustomerView
      }));
      return;
    }

    const titleEl = document.querySelector('h1.page-title');
    if (titleEl) titleEl.textContent = customer.name;
    document.title = `MonieWay — ${customer.name}`;

    // Header actions: clean & uncluttered (+ Add booklet, Edit profile, More ▾)
    const actionsRow = document.createElement('div');
    actionsRow.className = 'flex flex-wrap items-center gap-2';

    if (isEditing && can('customers.edit', shell.session)) {
      actionsRow.appendChild(renderButton({
        label: 'Cancel edit',
        variant: 'secondary',
        size: 'sm',
        icon: 'x',
        onClick: () => {
          isEditing = false;
          syncEditQueryParam(false);
          renderCustomerView();
        }
      }));
    } else {
      actionsRow.appendChild(renderButton({
        label: `Add ${bookletLabel.toLowerCase()}`,
        variant: 'primary',
        size: 'sm',
        icon: 'plus',
        attrs: { 'data-can': 'booklets.assign' },
        onClick: () => openAddBookletModal({
          customer,
          accountId: customer.account?.id,
          onSaved: renderCustomerView
        })
      }));

      actionsRow.appendChild(renderButton({
        label: 'Edit profile',
        variant: 'secondary',
        size: 'sm',
        icon: 'pencil',
        attrs: { 'data-can': 'customers.edit' },
        onClick: () => {
          isEditing = true;
          syncEditQueryParam(true);
          renderCustomerView();
        }
      }));

      const moreItems = [
        {
          label: `Reassign ${agentLabel.toLowerCase()}`,
          icon: 'refresh-cw',
          permission: 'customers.reassign',
          onClick: () => openReassignAgentModal({
            customerIds: [customer.id],
            currentAgentId: customer.agentId,
            customerName: customer.name,
            agents,
            onSaved: renderCustomerView
          })
        },
        {
          label: 'Reset portal PIN',
          icon: 'lock',
          permission: 'customers.pin.reset',
          onClick: async () => {
            const ok = await confirmDialog({
              title: 'Reset customer PIN',
              message: `Reset portal PIN for ${customer.name} back to default (1234)?`,
              confirmLabel: 'Reset PIN'
            });
            if (!ok) return;
            await customersService.resetPin(customer.id, '1234');
            toast.success('Customer PIN reset to 1234');
            renderCustomerView();
          }
        },
        {
          label: customer.status === 'active' ? 'Set inactive' : 'Set active',
          icon: customer.status === 'active' ? 'sliders-horizontal' : 'check-circle-2',
          danger: false,
          permission: 'customers.deactivate',
          onClick: () => toggleCustomerStatus(customer, customer.status === 'active' ? 'inactive' : 'active')
        }
      ];

      if (moreItems.some((item) => !item.permission || can(item.permission, shell.session))) {
        actionsRow.appendChild(renderDropdownMenu({
          triggerLabel: 'More',
          triggerIcon: 'chevron-down',
          triggerIconPosition: 'right',
          triggerVariant: 'secondary',
          triggerSize: 'sm',
          triggerAriaLabel: 'More customer actions',
          items: moreItems,
          can: (perm) => can(perm, shell.session)
        }));
      }
    }

    shell.setPrimaryAction(actionsRow);

    const isActive = customer.status === 'active';

    // 1. Clean Profile Hero Card
    const summaryCard = document.createElement('section');
    summaryCard.className = 'card p-5 flex flex-col md:flex-row md:items-center justify-between gap-4';

    const leftProfile = document.createElement('div');
    leftProfile.className = 'flex items-center gap-4 min-w-0';
    leftProfile.appendChild(renderCustomerAvatar(customer));

    const meta = document.createElement('div');
    meta.className = 'min-w-0 space-y-1';

    const nameRow = document.createElement('div');
    nameRow.className = 'flex items-center gap-2.5 flex-wrap';
    const nameTitle = document.createElement('div');
    nameTitle.className = 'text-[17px] font-semibold text-text truncate';
    nameTitle.textContent = customer.name;
    nameRow.append(
      nameTitle,
      makeBadge(isActive ? 'Active' : 'Inactive', isActive ? 'mw-badge-success' : 'mw-badge-warning')
    );

    const subLine1 = document.createElement('div');
    subLine1.className = 'text-[13px] text-text-muted truncate';
    subLine1.textContent = `${formatPhone(customer.phone)} · ${customer.address || 'No address'}`;

    const subLine2 = document.createElement('div');
    subLine2.className = 'text-[12px] text-text-muted';
    subLine2.textContent = `ID: ${customer.id} · Joined ${formatDate(customer.createdAt)}`;

    meta.append(nameRow, subLine1, subLine2);
    leftProfile.appendChild(meta);
    summaryCard.appendChild(leftProfile);

    const rightTotals = document.createElement('div');
    rightTotals.className = 'text-left md:text-right shrink-0';
    rightTotals.innerHTML = `
      <div class="text-[12px] text-text-muted">Total balance (${customer.booklets.length} ${escapeHtml(bookletLabel.toLowerCase())}${customer.booklets.length === 1 ? '' : 's'})</div>
      <div class="text-[24px] font-semibold text-text tabular-nums">${escapeHtml(formatMoney(summary.totalBalance))}</div>
    `;
    summaryCard.appendChild(rightTotals);

    // 2. 4-Card KPI Strip
    const activeBookletsCount = customer.booklets.filter((b) => b.status === 'active' || b.status === 'matured').length;
    const kpiGrid = document.createElement('div');
    kpiGrid.className = 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4';
    kpiGrid.append(
      renderStatCard({
        label: 'Total savings',
        value: formatMoney(summary.totalBalance),
        subtext: `Across ${customer.booklets.length} ${bookletLabel.toLowerCase()}${customer.booklets.length === 1 ? '' : 's'}`,
        icon: 'wallet'
      }),
      renderStatCard({
        label: `Active ${bookletLabel.toLowerCase()}s`,
        value: activeBookletsCount,
        subtext: `${customer.booklets.length} total assigned`,
        icon: 'book-open'
      }),
      renderStatCard({
        label: `Assigned ${agentLabel.toLowerCase()}`,
        value: customer.agentName || 'Unassigned',
        subtext: 'Field collector',
        icon: 'user'
      }),
      renderStatCard({
        label: `${grantLabel} eligibility`,
        value: summary.grantEligibility.eligible ? 'Eligible' : 'Not yet',
        subtext: `${summary.grantEligibility.continuousMonths} mo continuous streak`,
        icon: 'award'
      })
    );

    if (isEditing && can('customers.edit', shell.session)) {
      shell.contentEl.replaceChildren(summaryCard, kpiGrid, buildInlineEditForm(customer));
      shell.refreshPermissions();
      return;
    }

    // 3. Tabs
    const tabs = renderTabs({
      activeId: activeTabId,
      can: (perm) => can(perm, shell.session),
      onChange: (nextId) => {
        activeTabId = nextId;
      },
      items: [
        {
          id: 'overview',
          label: 'Overview',
          content: () => {
            const grid = document.createElement('div');
            grid.className = 'grid grid-cols-1 lg:grid-cols-2 gap-5 items-start';

            const profileCard = document.createElement('div');
            profileCard.className = 'card p-5 space-y-3';
            const profileHead = document.createElement('h2');
            profileHead.className = 'section-title flex items-center gap-2 pb-2 border-b border-border';
            profileHead.append(renderIcon('user', { size: 15, className: 'text-text-muted' }), document.createTextNode('Customer profile'));
            profileCard.append(
              profileHead,
              renderKvList({
                items: [
                  { label: 'Customer ID', value: customer.id },
                  { label: 'Account ID', value: customer.account?.id || '—' },
                  { label: 'Phone', value: formatPhone(customer.phone) },
                  { label: 'Address', value: customer.address || '—' },
                  { label: `Assigned ${agentLabel.toLowerCase()}`, value: customer.agentName },
                  { label: 'ID document', value: customer.idNumber ? `${customer.idType} · ${customer.idNumber}` : (customer.idType || '—') },
                  { label: 'BVN / NIN', value: customer.bvnNin || '—' }
                ]
              })
            );

            const rightCol = document.createElement('div');
            rightCol.className = 'space-y-5';

            const kinCard = document.createElement('div');
            kinCard.className = 'card p-5 space-y-3';
            const kinHead = document.createElement('h2');
            kinHead.className = 'section-title flex items-center gap-2 pb-2 border-b border-border';
            kinHead.append(renderIcon('users', { size: 15, className: 'text-text-muted' }), document.createTextNode('Next of kin'));
            kinCard.append(
              kinHead,
              renderKvList({
                items: [
                  { label: 'Name', value: customer.nextOfKin?.name || '—' },
                  { label: 'Phone', value: formatPhone(customer.nextOfKin?.phone) },
                  { label: 'Relationship', value: customer.nextOfKin?.relationship || '—' }
                ]
              })
            );

            const grantCard = document.createElement('div');
            grantCard.className = 'card p-5 space-y-3';
            const grantHead = document.createElement('div');
            grantHead.className = 'flex items-center justify-between gap-2 pb-2 border-b border-border';
            const grantTitle = document.createElement('h2');
            grantTitle.className = 'section-title flex items-center gap-2';
            grantTitle.append(renderIcon('award', { size: 15, className: 'text-text-muted' }), document.createTextNode(`${grantLabel} eligibility`));
            grantHead.append(
              grantTitle,
              makeBadge(summary.grantEligibility.eligible ? 'Eligible' : 'In progress', summary.grantEligibility.eligible ? 'mw-badge-success' : 'mw-badge-neutral')
            );
            grantCard.append(
              grantHead,
              renderKvList({
                items: [
                  { label: 'Eligible', value: summary.grantEligibility.eligible ? 'Yes' : 'No' },
                  { label: 'Best continuous streak', value: `${summary.grantEligibility.continuousMonths} months` },
                  { label: 'Policy note', value: summary.grantEligibility.reasons[0] || '—' }
                ]
              })
            );

            rightCol.append(kinCard, grantCard);
            grid.append(profileCard, rightCol);
            return grid;
          }
        },
        {
          id: 'booklets',
          label: `${bookletLabel}s (${customer.booklets.length})`,
          content: () => {
            if (customer.booklets.length === 0) {
              return renderEmptyState({
                title: `No ${bookletLabel.toLowerCase()}s assigned`,
                message: `Assign a pre-printed ${bookletLabel.toLowerCase()} to start tracking daily savings.`,
                actionLabel: can('booklets.assign', shell.session) ? `Add ${bookletLabel.toLowerCase()}` : '',
                onAction: () => openAddBookletModal({
                  customer,
                  accountId: customer.account?.id,
                  onSaved: renderCustomerView
                })
              });
            }

            const wrap = document.createElement('div');
            wrap.className = 'card p-0 overflow-x-auto';
            const table = document.createElement('table');
            table.className = 'table';
            table.innerHTML = `
              <thead>
                <tr>
                  <th>${escapeHtml(bookletLabel)} ID</th>
                  <th>Package</th>
                  <th>Term</th>
                  <th>Start</th>
                  <th>Maturity</th>
                  <th class="num">Daily</th>
                  <th class="num">Balance</th>
                  <th>Status</th>
                  <th class="text-right">Preview</th>
                </tr>
              </thead>
              <tbody></tbody>
            `;

            const tbody = table.querySelector('tbody');
            for (const b of customer.booklets) {
              const tr = document.createElement('tr');
              tr.innerHTML = `
                <td class="font-medium tabular-nums"><a href="/admin/booklets/detail.html?id=${encodeURIComponent(b.id)}" class="text-accent hover:underline">${escapeHtml(formatBookletId(b.id))}</a></td>
                <td>${escapeHtml(pkgMap.get(b.packageId) || b.packageId)}</td>
                <td>${escapeHtml(String(b.termMonths || '—'))} months</td>
                <td>${escapeHtml(formatDate(b.startDate))}</td>
                <td>${escapeHtml(formatDate(b.maturityDate))}</td>
                <td class="num">${escapeHtml(formatMoney(b.dailyAmount))}</td>
                <td class="num font-medium">${escapeHtml(formatMoney(b.balance))}</td>
                <td></td>
                <td class="text-right"></td>
              `;

              tr.children[7].appendChild(makeBadge(
                BOOKLET_STATUS_LABELS[b.status] || b.status,
                BOOKLET_STATUS_BADGES[b.status] || 'mw-badge-neutral'
              ));

              const previewBtn = renderButton({
                label: 'Interest',
                variant: 'ghost',
                size: 'sm',
                icon: 'bar-chart-2',
                onClick: async () => {
                  const preview = await bookletsService.getInterestPreview(b.id);
                  openDrawer({
                    title: `${bookletLabel} ${formatBookletId(b.id)}`,
                    subtitle: pkgMap.get(b.packageId) || b.packageId,
                    content: renderKvList({
                      items: [
                        { label: 'Principal balance', value: formatMoney(preview.principal), numeric: true },
                        { label: 'Configured rate', value: `${preview.ratePercent}%`, numeric: true },
                        { label: 'Matured', value: preview.isMatured ? 'Yes' : `No (${preview.daysRemaining} days left)` },
                        { label: 'Earned interest', value: formatMoney(preview.interestEarned), numeric: true },
                        { label: 'Forfeited if withdrawn today', value: formatMoney(preview.interestForfeited), numeric: true },
                        { label: 'Payable today', value: formatMoney(preview.payable), numeric: true }
                      ]
                    })
                  });
                }
              });
              tr.lastElementChild.appendChild(previewBtn);
              tbody.appendChild(tr);
            }

            wrap.appendChild(table);
            return wrap;
          }
        },
        {
          id: 'transactions',
          label: 'Transactions',
          content: () => createDataTable({
            pageSize: 10,
            searchPlaceholder: `Search ${bookletLabel.toLowerCase()} ID or date...`,
            filters: [
              {
                key: 'status',
                label: 'Status',
                options: [
                  { value: 'posted', label: 'Posted' },
                  { value: 'pending-adjustment', label: 'Pending adjustment' },
                  { value: 'reversed', label: 'Reversed' }
                ]
              }
            ],
            columns: [
              { key: 'date', label: 'Date', type: 'date', sortable: true },
              { key: 'bookletId', label: `${bookletLabel} ID`, render: (v) => formatBookletId(v) },
              { key: 'agentName', label: agentLabel },
              { key: 'amount', label: 'Amount', type: 'money', sortable: true },
              { key: 'status', label: 'Status', sortable: true },
              { key: 'syncState', label: 'Sync' }
            ],
            exportFilename: `customer-${customer.id}-transactions.csv`,
            emptyMessage: 'No collection entries recorded for this customer yet.',
            fetchData: (q) => collectionsService.list({
              ...q,
              filters: { ...(q.filters || {}), customerId: customer.id }
            })
          }).element
        },
        {
          id: 'withdrawals',
          label: `Withdrawals (${summary.withdrawals.length})`,
          content: () => createDataTable({
            pageSize: 10,
            searchable: false,
            columns: [
              { key: 'createdAt', label: 'Requested', type: 'date', sortable: true },
              { key: 'bookletId', label: `${bookletLabel} ID`, render: (v) => formatBookletId(v) },
              { key: 'type', label: 'Type' },
              { key: 'principal', label: 'Principal', type: 'money' },
              { key: 'interestEarned', label: 'Interest', type: 'money' },
              { key: 'interestForfeited', label: 'Forfeited', type: 'money' },
              { key: 'payable', label: 'Payable', type: 'money' },
              { key: 'status', label: 'Status' }
            ],
            exportFilename: `customer-${customer.id}-withdrawals.csv`,
            emptyMessage: 'No withdrawal requests for this customer.',
            fetchData: (q) => withdrawalsService.list({
              ...q,
              filters: { ...(q.filters || {}), customerId: customer.id }
            })
          }).element
        },
        {
          id: 'documents',
          label: 'Documents',
          content: () => {
            const grid = document.createElement('div');
            grid.className = 'grid grid-cols-1 lg:grid-cols-2 gap-5 items-start';

            const kycCard = document.createElement('div');
            kycCard.className = 'card p-5 space-y-3';
            kycCard.innerHTML = '<h2 class="section-title pb-2 border-b border-border">Identity details</h2>';
            kycCard.appendChild(renderKvList({
              items: [
                { label: 'ID type', value: customer.idType || '—' },
                { label: 'ID number', value: customer.idNumber || '—' },
                { label: 'BVN / NIN', value: customer.bvnNin || '—' }
              ]
            }));

            const photoCard = document.createElement('div');
            photoCard.className = 'card p-5 space-y-3';
            photoCard.innerHTML = '<h2 class="section-title pb-2 border-b border-border">Passport photograph</h2>';
            if (customer.photoUrl) {
              const img = document.createElement('img');
              img.src = customer.photoUrl;
              img.alt = `${customer.name} passport photo`;
              img.className = 'w-32 h-32 object-cover rounded-xl border border-border';
              photoCard.appendChild(img);
            } else {
              photoCard.appendChild(renderEmptyState({
                message: 'No passport photograph uploaded yet.'
              }));
            }

            grid.append(kycCard, photoCard);
            return grid;
          }
        },
        {
          id: 'activity',
          label: 'Activity',
          content: () => createDataTable({
            pageSize: 10,
            searchable: false,
            exportable: false,
            columns: [
              { key: 'timestamp', label: 'When', render: (v) => formatDateTime(v), sortable: true },
              { key: 'actorName', label: 'Actor' },
              { key: 'action', label: 'Action' },
              { key: 'entity', label: 'Entity' },
              { key: 'entityId', label: 'Record ID' }
            ],
            emptyMessage: 'No activity entries recorded for this customer yet.',
            fetchData: (q) => auditService.listByCustomer(customer.id, q)
          }).element
        }
      ]
    });

    shell.contentEl.replaceChildren(summaryCard, kpiGrid, tabs);
    shell.refreshPermissions();
  }

  await renderCustomerView();

  if (params.get('action') === 'add-booklet' && can('booklets.assign', shell.session)) {
    const customer = await customersService.getById(customerId);
    openAddBookletModal({
      customer,
      accountId: customer.account?.id,
      onSaved: renderCustomerView
    });
  }
}

export const initPage = initCustomerDetail;
if (!window.__MW_ADMIN_ROUTER__) initCustomerDetail();
