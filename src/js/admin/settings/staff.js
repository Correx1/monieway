import {
  confirmDialog,
  createDataTable,
  openDrawer,
  openModal,
  renderButton,
  renderFormField,
  renderIcon,
  renderInput,
  renderKvList,
  renderSelect,
  renderSkeleton,
  renderStatCard,
  renderTextarea
} from '../../components/index.js';
import { escapeHtml, formatDateTime, formatPhone, formatRelativeTime } from '../../core/format.js';
import { can } from '../../core/rbac.js';
import { toast } from '../../core/ui.js';
import { auditService, authService } from '../../services/index.js';
import { renderSettingsHeader } from './shared.js';

const STATUS_LABELS = {
  active: 'Active',
  suspended: 'Suspended',
  inactive: 'Inactive'
};

const STATUS_BADGE_CLASSES = {
  active: 'mw-badge-success',
  suspended: 'mw-badge-warning',
  inactive: 'mw-badge-danger'
};

const DEPARTMENT_OPTIONS = [
  { value: '', label: '— Select department —' },
  { value: 'Executive', label: 'Executive' },
  { value: 'Field Operations', label: 'Field Operations' },
  { value: 'Finance & Accounts', label: 'Finance & Accounts' },
  { value: 'Customer Support', label: 'Customer Support' },
  { value: 'Compliance & Audit', label: 'Compliance & Audit' },
  { value: 'Administration', label: 'Administration' }
];

const STAFF_EDIT_PERMS = [
  'settings.staff.manage',
  'settings.staff.create',
  'settings.staff.edit',
  'settings.staff.password.reset',
  'settings.staff.suspend',
  'settings.staff.sessions.revoke',
  'settings.staff.deactivate',
  'settings.staff.delete'
];

function getInitials(name = '') {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getAvatarToneClass(roleId = '') {
  if (roleId === 'super_admin') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (roleId === 'manager') return 'bg-sky-50 text-sky-700 border-sky-200';
  if (roleId === 'accountant') return 'bg-amber-50 text-amber-700 border-amber-200';
  return 'bg-surface-muted text-text-muted border-border';
}

function renderStaffAvatar({ name = '', avatarUrl = '', roleId = '' } = {}, { size = 'sm' } = {}) {
  const dimClass = size === 'lg' ? 'w-16 h-16 text-[18px]' : 'w-9 h-9 text-[12px]';

  const makeInitialsNode = () => {
    const circle = document.createElement('div');
    circle.className = `${dimClass} rounded-full border font-semibold flex items-center justify-center shrink-0 select-none ${getAvatarToneClass(roleId)}`;
    circle.textContent = getInitials(name);
    circle.setAttribute('aria-hidden', 'true');
    return circle;
  };

  if (avatarUrl) {
    const img = document.createElement('img');
    img.src = avatarUrl;
    img.alt = name ? `${name} profile photo` : 'Staff profile photo';
    img.className = `${dimClass} rounded-full object-cover border border-border bg-surface-muted shrink-0`;
    img.addEventListener('error', () => {
      img.replaceWith(makeInitialsNode());
    });
    return img;
  }

  return makeInitialsNode();
}

function makeStatusBadge(status = 'active') {
  const span = document.createElement('span');
  span.className = `mw-badge ${STATUS_BADGE_CLASSES[status] || 'mw-badge-neutral'}`;
  const dot = document.createElement('span');
  dot.className = 'mw-badge-dot';
  span.append(dot, document.createTextNode(STATUS_LABELS[status] || status));
  return span;
}

export async function renderStaffSettings({ session }) {
  const canCreate = can(['settings.staff.create', 'settings.staff.manage'], session);
  const canAnyEdit = can(STAFF_EDIT_PERMS, session);
  const roles = (await authService.listRoles())
    .filter((r) => r.id !== 'agent' && r.id !== 'customer');

  const card = document.createElement('section');
  card.className = 'card space-y-5';

  const header = renderSettingsHeader({
    title: 'Staff users',
    description: 'Manage Admin Portal staff profiles, photos, assigned roles, password resets and access control.',
    meta: null,
    canEdit: canAnyEdit
  });
  card.appendChild(header.element);

  const statsGrid = document.createElement('div');
  statsGrid.className = 'grid grid-cols-2 xl:grid-cols-4 gap-3';
  card.appendChild(statsGrid);

  let table = null;

  async function refreshStats() {
    try {
      const res = await authService.listStaff({ page: 1, pageSize: 500 });
      const list = res?.items || [];
      const total = list.length;
      const activeCount = list.filter((u) => (u.status || 'active') === 'active').length;
      const suspendedCount = list.filter((u) => u.status === 'suspended').length;
      const inactiveCount = list.filter((u) => u.status === 'inactive').length;

      statsGrid.replaceChildren(
        renderStatCard({
          label: 'Total staff',
          value: total,
          subtext: 'Admin portal accounts',
          icon: 'users'
        }),
        renderStatCard({
          label: 'Active',
          value: activeCount,
          subtext: 'Currently enabled',
          icon: 'check-circle-2'
        }),
        renderStatCard({
          label: 'Suspended',
          value: suspendedCount,
          subtext: 'Temporarily paused',
          icon: 'alert-triangle'
        }),
        renderStatCard({
          label: 'Inactive',
          value: inactiveCount,
          subtext: 'Deactivated accounts',
          icon: 'x-circle'
        })
      );
    } catch {
      // Keep previous stats if refresh fails
    }
  }

  function reloadStaff() {
    refreshStats();
    table?.reload();
  }

  if (canCreate) {
    const topActionRow = document.createElement('div');
    topActionRow.className = 'flex justify-end';
    topActionRow.appendChild(renderButton({
      label: 'Add staff user',
      variant: 'primary',
      size: 'sm',
      icon: 'plus',
      onClick: () => openStaffModal()
    }));
    card.appendChild(topActionRow);
  }

  function openStaffModal(staff = null) {
    const isEdit = Boolean(staff);
    let draftAvatarUrl = staff?.avatarUrl || '';

    const nameIn = renderInput({
      value: staff?.name || '',
      placeholder: 'Full name',
      onInput: () => {
        if (!draftAvatarUrl) syncAvatarPreview();
      }
    });
    const emailIn = renderInput({
      type: 'email',
      value: staff?.email || '',
      placeholder: 'name@monieway.ng',
      disabled: isEdit,
      readonly: isEdit
    });
    const phoneIn = renderInput({ type: 'tel', value: staff?.phone || '', placeholder: '0803 000 0000' });
    const roleSel = renderSelect({
      value: staff?.roleId || roles[1]?.id || roles[0]?.id || '',
      options: roles.map((r) => ({ value: r.id, label: r.name }))
    });
    const pwIn = renderInput({ type: 'password', value: 'demo1234', placeholder: 'Minimum 6 characters' });

    const jobTitleIn = renderInput({ value: staff?.jobTitle || '', placeholder: 'e.g. Operations Manager' });
    const deptOptions = [...DEPARTMENT_OPTIONS];
    if (staff?.department && !deptOptions.some((o) => o.value === staff.department)) {
      deptOptions.push({ value: staff.department, label: staff.department });
    }
    const departmentSel = renderSelect({
      value: staff?.department || '',
      options: deptOptions
    });
    const branchIn = renderInput({ value: staff?.branch || '', placeholder: 'e.g. Asaba HQ — Nnebisi Road' });
    const staffCodeIn = renderInput({ value: staff?.staffCode || '', placeholder: 'e.g. MW-STF-004' });
    const addressIn = renderInput({ value: staff?.address || '', placeholder: 'Street / estate, city' });
    const emergencyIn = renderInput({ value: staff?.emergencyContact || '', placeholder: 'Name · Phone' });
    const notesIn = renderTextarea({ value: staff?.notes || '', rows: 2, placeholder: 'Optional HR or access notes...' });

    const form = document.createElement('form');
    form.className = 'space-y-4';

    // Profile photo (DP) picker
    const photoRow = document.createElement('div');
    photoRow.className = 'flex items-center gap-4 p-3 rounded-xl border border-border bg-surface-muted/40';

    const avatarHost = document.createElement('div');
    avatarHost.className = 'shrink-0';

    const photoMeta = document.createElement('div');
    photoMeta.className = 'min-w-0 flex-1 space-y-1.5';

    const photoTitle = document.createElement('div');
    photoTitle.className = 'text-[13px] font-medium text-text';
    photoTitle.textContent = 'Profile photo (DP)';

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/png,image/jpeg,image/webp';
    fileInput.className = 'hidden';

    const photoActions = document.createElement('div');
    photoActions.className = 'flex flex-wrap items-center gap-2';

    const uploadBtn = renderButton({
      label: draftAvatarUrl ? 'Change photo' : 'Upload photo',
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
        draftAvatarUrl = '';
        fileInput.value = '';
        syncAvatarPreview();
      }
    });

    const photoHint = document.createElement('p');
    photoHint.className = 'text-[11px] text-text-muted';
    photoHint.textContent = 'PNG, JPG or WebP · Max 500 KB';

    function syncAvatarPreview() {
      avatarHost.replaceChildren(renderStaffAvatar({
        name: nameIn.value.trim() || staff?.name || '',
        avatarUrl: draftAvatarUrl,
        roleId: roleSel.value || staff?.roleId || ''
      }, { size: 'lg' }));
      const labelSpan = uploadBtn.querySelector('span');
      if (labelSpan) {
        labelSpan.textContent = draftAvatarUrl ? 'Change photo' : 'Upload photo';
      }
      removeBtn.classList.toggle('hidden', !draftAvatarUrl);
    }

    roleSel.addEventListener('change', () => {
      if (!draftAvatarUrl) syncAvatarPreview();
    });

    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        toast.error('Please select a PNG, JPG or WebP image.');
        fileInput.value = '';
        return;
      }
      if (file.size > 500 * 1024) {
        toast.error('Profile photo must be 500 KB or smaller.');
        fileInput.value = '';
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        draftAvatarUrl = String(reader.result || '');
        syncAvatarPreview();
      };
      reader.readAsDataURL(file);
    });

    photoActions.append(uploadBtn, removeBtn);
    photoMeta.append(photoTitle, photoActions, photoHint);
    photoRow.append(fileInput, avatarHost, photoMeta);
    syncAvatarPreview();
    form.appendChild(photoRow);

    // Account & role section
    const accountSec = document.createElement('div');
    accountSec.className = 'space-y-2.5';
    accountSec.innerHTML = '<div class="text-[12px] font-semibold uppercase tracking-wide text-text-muted">Account & role</div>';
    const accountGrid = document.createElement('div');
    accountGrid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
    accountGrid.append(
      renderFormField({ label: 'Full name', required: true, control: nameIn }),
      renderFormField({
        label: 'Email address',
        required: !isEdit,
        hint: isEdit ? 'Email address is permanent and cannot be edited.' : '',
        control: emailIn
      }),
      renderFormField({ label: 'Phone number', control: phoneIn }),
      renderFormField({ label: 'Assigned role', required: true, control: roleSel })
    );
    if (!isEdit) {
      const pwWrap = renderFormField({
        label: 'Initial password',
        required: true,
        hint: 'Minimum 6 characters (default demo1234)',
        control: pwIn
      });
      pwWrap.classList.add('sm:col-span-2');
      accountGrid.appendChild(pwWrap);
    }
    accountSec.appendChild(accountGrid);
    form.appendChild(accountSec);

    // Work details section
    const workSec = document.createElement('div');
    workSec.className = 'space-y-2.5 pt-2 border-t border-border';
    workSec.innerHTML = '<div class="text-[12px] font-semibold uppercase tracking-wide text-text-muted">Work details</div>';
    const workGrid = document.createElement('div');
    workGrid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
    workGrid.append(
      renderFormField({ label: 'Job title', control: jobTitleIn }),
      renderFormField({ label: 'Department', control: departmentSel }),
      renderFormField({ label: 'Branch / office', control: branchIn }),
      renderFormField({
        label: 'Staff code',
        hint: isEdit ? '' : 'Auto-generated if left blank',
        control: staffCodeIn
      })
    );
    workSec.appendChild(workGrid);
    form.appendChild(workSec);

    // Contact & notes section
    const contactSec = document.createElement('div');
    contactSec.className = 'space-y-2.5 pt-2 border-t border-border';
    contactSec.innerHTML = '<div class="text-[12px] font-semibold uppercase tracking-wide text-text-muted">Contact & notes</div>';
    const contactGrid = document.createElement('div');
    contactGrid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
    contactGrid.append(
      renderFormField({ label: 'Residential address', control: addressIn }),
      renderFormField({ label: 'Emergency contact', control: emergencyIn })
    );
    contactSec.append(
      contactGrid,
      renderFormField({ label: 'Internal notes', control: notesIn })
    );
    form.appendChild(contactSec);

    const errEl = document.createElement('p');
    errEl.className = 'field-error hidden';
    form.appendChild(errEl);

    const modal = openModal({
      title: isEdit ? `Edit ${staff.name}` : 'Add staff user',
      size: 'lg',
      content: form,
      footer: [
        renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
        renderButton({
          label: isEdit ? 'Save changes' : 'Create staff user',
          variant: 'primary',
          size: 'sm',
          onClick: async () => {
            errEl.classList.add('hidden');
            const payload = {
              name: nameIn.value.trim(),
              phone: phoneIn.value.trim(),
              roleId: roleSel.value,
              avatarUrl: draftAvatarUrl,
              jobTitle: jobTitleIn.value.trim(),
              department: departmentSel.value,
              branch: branchIn.value.trim(),
              staffCode: staffCodeIn.value.trim(),
              address: addressIn.value.trim(),
              emergencyContact: emergencyIn.value.trim(),
              notes: notesIn.value.trim()
            };
            try {
              if (isEdit) {
                await authService.updateStaff(staff.id, payload);
                toast.success('Staff profile updated');
              } else {
                await authService.createStaff({
                  ...payload,
                  email: emailIn.value.trim(),
                  password: pwIn.value
                });
                toast.success('Staff account created');
              }
              modal.close();
              reloadStaff();
            } catch (err) {
              errEl.textContent = err?.message || 'Unable to save staff account.';
              errEl.classList.remove('hidden');
            }
          }
        })
      ]
    });
  }

  function openResetPasswordModal(staff) {
    const pwIn = renderInput({ type: 'password', value: 'demo1234', placeholder: 'At least 6 characters' });
    const form = document.createElement('form');
    form.className = 'space-y-3';
    form.appendChild(renderFormField({
      label: `New password for ${staff.name}`,
      required: true,
      hint: 'Default demo password is demo1234',
      control: pwIn
    }));

    const errEl = document.createElement('p');
    errEl.className = 'field-error hidden';
    form.appendChild(errEl);

    const modal = openModal({
      title: 'Reset staff password',
      size: 'sm',
      content: form,
      footer: [
        renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
        renderButton({
          label: 'Reset password',
          variant: 'primary',
          size: 'sm',
          onClick: async () => {
            errEl.classList.add('hidden');
            try {
              await authService.resetStaffPassword(staff.id, pwIn.value);
              modal.close();
              toast.success('Password reset and audit logged');
            } catch (err) {
              errEl.textContent = err?.message || 'Unable to reset password.';
              errEl.classList.remove('hidden');
            }
          }
        })
      ]
    });
  }

  function openSuspendModal(staff) {
    const reasonIn = renderTextarea({
      rows: 2,
      placeholder: 'Optional reason for suspending access (logged to audit trail)...'
    });
    const form = document.createElement('form');
    form.className = 'space-y-3';
    form.appendChild(renderFormField({
      label: `Suspend ${staff.name}`,
      hint: 'Active sessions will be revoked immediately until suspension is lifted.',
      control: reasonIn
    }));

    const errEl = document.createElement('p');
    errEl.className = 'field-error hidden';
    form.appendChild(errEl);

    const modal = openModal({
      title: `Suspend ${staff.name}?`,
      size: 'sm',
      content: form,
      footer: [
        renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
        renderButton({
          label: 'Suspend staff',
          variant: 'danger',
          size: 'sm',
          icon: 'alert-triangle',
          onClick: async () => {
            errEl.classList.add('hidden');
            try {
              await authService.setStaffStatus(staff.id, 'suspended', reasonIn.value);
              modal.close();
              toast.warning(`${staff.name} suspended`);
              reloadStaff();
            } catch (err) {
              errEl.textContent = err?.message || 'Unable to suspend staff.';
              errEl.classList.remove('hidden');
            }
          }
        })
      ]
    });
  }

  async function openStaffDetailDrawer(staff) {
    const body = document.createElement('div');
    body.className = 'space-y-5';

    let drawer = null;

    // Profile banner with large avatar preview & quick actions
    const banner = document.createElement('div');
    banner.className = 'border border-border rounded-xl bg-surface-muted/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4';

    const profileLeft = document.createElement('div');
    profileLeft.className = 'flex items-center gap-3.5 min-w-0';
    profileLeft.appendChild(renderStaffAvatar(staff, { size: 'lg' }));

    const profileText = document.createElement('div');
    profileText.className = 'min-w-0 space-y-1';

    const nameRow = document.createElement('div');
    nameRow.className = 'flex items-center gap-2 flex-wrap';
    const fullNameEl = document.createElement('div');
    fullNameEl.className = 'text-[15px] font-semibold text-text truncate';
    fullNameEl.textContent = staff.name || '—';
    nameRow.appendChild(fullNameEl);
    if (staff.id === session.userId) {
      const you = document.createElement('span');
      you.className = 'mw-badge mw-badge-info';
      you.textContent = 'You';
      nameRow.appendChild(you);
    }

    const roleSubtitle = document.createElement('div');
    roleSubtitle.className = 'text-[12px] text-text-muted truncate';
    roleSubtitle.textContent = [staff.jobTitle, staff.department].filter(Boolean).join(' · ') || staff.email || '—';

    const badgeRow = document.createElement('div');
    badgeRow.className = 'flex items-center gap-2 flex-wrap pt-0.5';
    const rolePill = document.createElement('span');
    rolePill.className = 'mw-badge mw-badge-neutral';
    rolePill.textContent = staff.roleName || staff.roleId;
    badgeRow.append(rolePill, makeStatusBadge(staff.status || 'active'));

    profileText.append(nameRow, roleSubtitle, badgeRow);
    profileLeft.appendChild(profileText);
    banner.appendChild(profileLeft);

    const quickActions = document.createElement('div');
    quickActions.className = 'flex flex-wrap items-center gap-2 shrink-0';
    if (can(['settings.staff.edit', 'settings.staff.manage'], session)) {
      quickActions.appendChild(renderButton({
        label: 'Edit profile',
        variant: 'secondary',
        size: 'sm',
        icon: 'pencil',
        onClick: () => {
          drawer?.close();
          openStaffModal(staff);
        }
      }));
    }
    if (can(['settings.staff.password.reset', 'settings.staff.manage'], session)) {
      quickActions.appendChild(renderButton({
        label: 'Reset password',
        variant: 'secondary',
        size: 'sm',
        icon: 'lock',
        onClick: () => {
          drawer?.close();
          openResetPasswordModal(staff);
        }
      }));
    }
    if (quickActions.childElementCount > 0) {
      banner.appendChild(quickActions);
    }
    body.appendChild(banner);

    // Account & work details card
    const accountCard = document.createElement('div');
    accountCard.className = 'border border-border rounded-xl bg-surface px-4 py-3 space-y-2';
    const accountHeading = document.createElement('div');
    accountHeading.className = 'text-[12px] font-semibold uppercase tracking-wide text-text-muted flex items-center gap-1.5';
    accountHeading.append(renderIcon('user', { size: 13 }), document.createTextNode('Account & work details'));
    accountCard.appendChild(accountHeading);
    accountCard.appendChild(renderKvList({
      items: [
        { label: 'Staff code', value: staff.staffCode || staff.id },
        { label: 'Email (locked)', value: staff.email || '—' },
        { label: 'Phone', value: formatPhone(staff.phone) },
        { label: 'Role', value: staff.roleName || staff.roleId },
        { label: 'Job title', value: staff.jobTitle || '—' },
        { label: 'Department', value: staff.department || '—' },
        { label: 'Branch / office', value: staff.branch || '—' },
        { label: 'Last login', value: staff.lastLoginAt ? formatDateTime(staff.lastLoginAt) : 'Never' },
        { label: 'Joined', value: staff.createdAt || '—' }
      ]
    }));
    body.appendChild(accountCard);

    // Contact & notes card
    const contactCard = document.createElement('div');
    contactCard.className = 'border border-border rounded-xl bg-surface px-4 py-3 space-y-2';
    const contactHeading = document.createElement('div');
    contactHeading.className = 'text-[12px] font-semibold uppercase tracking-wide text-text-muted flex items-center gap-1.5';
    contactHeading.append(renderIcon('file-text', { size: 13 }), document.createTextNode('Contact & notes'));
    const contactItems = [
      { label: 'Residential address', value: staff.address || '—' },
      { label: 'Emergency contact', value: staff.emergencyContact || '—' },
      { label: 'Internal notes', value: staff.notes || '—' }
    ];
    if (staff.statusReason) {
      contactItems.push({ label: 'Status reason', value: staff.statusReason });
    }
    contactCard.append(contactHeading, renderKvList({ items: contactItems }));
    body.appendChild(contactCard);

    const activitySec = document.createElement('div');
    activitySec.className = 'space-y-2.5';
    activitySec.innerHTML = '<div class="text-[13px] font-medium text-text">Recent activity</div>';

    const activityHost = document.createElement('div');
    activityHost.replaceChildren(renderSkeleton({ variant: 'lines', rows: 4 }));
    activitySec.appendChild(activityHost);
    body.appendChild(activitySec);

    drawer = openDrawer({
      title: staff.name,
      subtitle: `${staff.roleName || staff.roleId}${staff.email ? ` · ${staff.email}` : ''}`,
      width: 'md',
      content: body
    });

    try {
      const res = await auditService.list({ filters: { actorId: staff.id }, pageSize: 8 });
      const items = res.items || [];
      if (items.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'border border-border rounded-xl p-4 text-[13px] text-text-muted text-center';
        empty.textContent = 'No recent activity logged for this staff account.';
        activityHost.replaceChildren(empty);
      } else {
        const list = document.createElement('div');
        list.className = 'border border-border rounded-xl divide-y divide-border overflow-hidden';
        for (const entry of items) {
          const row = document.createElement('div');
          row.className = 'px-3.5 py-2.5 flex items-center justify-between gap-3 text-[13px]';
          row.innerHTML = `
            <div class="min-w-0">
              <div class="font-medium text-text truncate">${escapeHtml(entry.action)}</div>
              <div class="text-[12px] text-text-muted truncate">${escapeHtml(entry.entity || '')}${entry.entityId ? ` · ${escapeHtml(entry.entityId)}` : ''}</div>
            </div>
            <span class="text-[12px] text-text-muted whitespace-nowrap shrink-0">${escapeHtml(formatRelativeTime(entry.timestamp))}</span>
          `;
          list.appendChild(row);
        }
        activityHost.replaceChildren(list);
      }
    } catch {
      activityHost.innerHTML = '<div class="text-[13px] text-danger">Unable to load activity log.</div>';
    }
  }

  table = createDataTable({
    searchPlaceholder: 'Search staff name, email, code or department...',
    exportFilename: 'monieway-staff.csv',
    can: (perm) => can(perm, session),
    filters: [
      {
        key: 'status',
        label: 'Status',
        options: [
          { value: 'active', label: 'Active' },
          { value: 'suspended', label: 'Suspended' },
          { value: 'inactive', label: 'Inactive' }
        ]
      },
      {
        key: 'roleId',
        label: 'Role',
        options: roles.map((r) => ({ value: r.id, label: r.name }))
      }
    ],
    columns: [
      {
        key: 'name',
        label: 'Staff member',
        sortable: true,
        render: (v, row) => {
          const rowBox = document.createElement('div');
          rowBox.className = 'flex items-center gap-3 min-w-0';
          rowBox.appendChild(renderStaffAvatar(row, { size: 'sm' }));

          const textBox = document.createElement('div');
          textBox.className = 'min-w-0';

          const top = document.createElement('div');
          top.className = 'flex items-center gap-1.5 flex-wrap';
          const nameEl = document.createElement('span');
          nameEl.className = 'font-medium text-text truncate';
          nameEl.textContent = v || '—';
          top.appendChild(nameEl);

          if (row.id === session.userId) {
            const you = document.createElement('span');
            you.className = 'mw-badge mw-badge-info';
            you.textContent = 'You';
            top.appendChild(you);
          }

          if (row.staffCode) {
            const codeEl = document.createElement('span');
            codeEl.className = 'text-[11px] font-mono text-text-muted';
            codeEl.textContent = row.staffCode;
            top.appendChild(codeEl);
          }

          textBox.appendChild(top);

          const meta = [row.jobTitle, row.email].filter(Boolean).join(' · ');
          if (meta) {
            const sub = document.createElement('div');
            sub.className = 'text-[12px] text-text-muted truncate';
            sub.textContent = meta;
            textBox.appendChild(sub);
          }

          rowBox.appendChild(textBox);
          return rowBox;
        }
      },
      {
        key: 'roleName',
        label: 'Role',
        sortable: true,
        render: (v, row) => {
          const box = document.createElement('div');
          box.className = 'min-w-0';
          const main = document.createElement('div');
          main.className = 'font-medium text-text';
          main.textContent = v || row.roleId || '—';
          box.appendChild(main);
          if (row.department) {
            const sub = document.createElement('div');
            sub.className = 'text-[12px] text-text-muted truncate';
            sub.textContent = row.department;
            box.appendChild(sub);
          }
          return box;
        }
      },
      {
        key: 'status',
        label: 'Status',
        sortable: true,
        render: (v) => STATUS_LABELS[v] || 'Active'
      },
      {
        key: 'lastLoginAt',
        label: 'Last login',
        sortable: true,
        render: (v) => {
          const s = document.createElement('span');
          s.className = 'whitespace-nowrap tabular-nums';
          s.textContent = v ? formatDateTime(v) : 'Never';
          return s;
        }
      }
    ],
    rowActions: [
      {
        label: 'View details & activity',
        icon: 'eye',
        permission: STAFF_EDIT_PERMS.concat('settings.staff.view'),
        onClick: (row) => openStaffDetailDrawer(row)
      },
      {
        label: 'Edit profile & role',
        icon: 'pencil',
        permission: ['settings.staff.edit', 'settings.staff.manage'],
        onClick: (row) => openStaffModal(row)
      },
      {
        label: 'Reset password',
        icon: 'lock',
        permission: ['settings.staff.password.reset', 'settings.staff.manage'],
        onClick: (row) => openResetPasswordModal(row)
      },
      {
        label: 'Force sign out',
        icon: 'log-out',
        permission: ['settings.staff.sessions.revoke', 'settings.staff.manage'],
        hidden: (row) => row.id === session.userId,
        onClick: async (row) => {
          const ok = await confirmDialog({
            title: `Force sign out ${row.name}?`,
            message: 'All active sessions for this staff account will be revoked immediately.',
            confirmLabel: 'Sign out user'
          });
          if (!ok) return;
          const res = await authService.revokeStaffSessions(row.id);
          toast.info(res.revokedCount > 0 ? `Signed out ${row.name} (${res.revokedCount} session revoked)` : `Cleared sessions for ${row.name}`);
        }
      },
      {
        label: 'Suspend',
        icon: 'alert-triangle',
        permission: ['settings.staff.suspend', 'settings.staff.manage'],
        hidden: (row) => row.status !== 'active' || row.id === session.userId,
        onClick: (row) => openSuspendModal(row)
      },
      {
        label: 'Lift suspension',
        icon: 'check-circle-2',
        permission: ['settings.staff.suspend', 'settings.staff.manage'],
        hidden: (row) => row.status !== 'suspended',
        onClick: async (row) => {
          await authService.setStaffStatus(row.id, 'active');
          toast.success(`${row.name} restored to active`);
          reloadStaff();
        }
      },
      {
        label: 'Activate',
        icon: 'check-circle-2',
        permission: ['settings.staff.deactivate', 'settings.staff.manage'],
        hidden: (row) => row.status !== 'inactive',
        onClick: async (row) => {
          await authService.setStaffStatus(row.id, 'active');
          toast.success(`${row.name} activated`);
          reloadStaff();
        }
      },
      {
        label: 'Deactivate',
        icon: 'x-circle',
        danger: true,
        permission: ['settings.staff.deactivate', 'settings.staff.manage'],
        hidden: (row) => row.status === 'inactive' || row.id === session.userId,
        onClick: async (row) => {
          const ok = await confirmDialog({
            title: `Deactivate ${row.name}?`,
            message: 'They will no longer be able to sign in to the Admin Portal.',
            confirmLabel: 'Deactivate',
            danger: true
          });
          if (!ok) return;
          try {
            await authService.setStaffStatus(row.id, 'inactive');
            toast.success(`${row.name} deactivated`);
            reloadStaff();
          } catch (err) {
            toast.error(err?.message || 'Unable to deactivate staff.');
          }
        }
      },
      {
        label: 'Delete staff',
        icon: 'trash-2',
        danger: true,
        permission: ['settings.staff.delete', 'settings.staff.manage'],
        hidden: (row) => row.id === session.userId,
        onClick: async (row) => {
          const ok = await confirmDialog({
            title: `Delete ${row.name}?`,
            message: 'This permanently removes the staff account from MonieWay and logs the deletion.',
            confirmLabel: 'Delete staff',
            danger: true
          });
          if (!ok) return;
          try {
            await authService.deleteStaff(row.id);
            toast.success(`${row.name} deleted`);
            reloadStaff();
          } catch (err) {
            toast.error(err?.message || 'Unable to delete staff.');
          }
        }
      }
    ],
    onRowClick: (row) => openStaffDetailDrawer(row),
    fetchData: async (params) => {
      const res = await authService.listStaff(params);
      if (!params?.sortBy && Array.isArray(res?.items)) {
        res.items = [...res.items].sort((a, b) => {
          const aSelf = a.id === session.userId ? 1 : 0;
          const bSelf = b.id === session.userId ? 1 : 0;
          return aSelf - bSelf;
        });
      }
      return res;
    }
  });

  await refreshStats();
  card.appendChild(table.element);
  return card;
}
