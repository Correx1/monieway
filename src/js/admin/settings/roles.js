import {
  confirmDialog,
  openModal,
  renderButton,
  renderFormField,
  renderInput,
  renderTextarea
} from '../../components/index.js';
import { escapeHtml } from '../../core/format.js';
import { can, hasPermission, PERMISSION_CATALOGUE } from '../../core/rbac.js';
import { getPreviewRole, setPreviewRole } from '../../core/session.js';
import { toast } from '../../core/ui.js';
import { agentsService, authService } from '../../services/index.js';

const PORTAL_SECTIONS = [
  {
    id: 'admin',
    title: 'Admin Portal Modules',
    description: 'Back-office visibility, approvals, financial statements and central settings.',
    filter: (g) => g.module !== 'agent_app' && g.module !== 'customer_portal'
  },
  {
    id: 'agent_app',
    title: 'Agent App Features',
    description: 'Mobile PWA actions: customer onboarding, edit/reverse requests, own earnings, peer visibility.',
    filter: (g) => g.module === 'agent_app'
  },
  {
    id: 'customer_portal',
    title: 'Customer Portal Features',
    description: 'Self-service actions: view projected interest, request withdrawals, apply for Grants.',
    filter: (g) => g.module === 'customer_portal'
  }
];

function summarizeRoleCapabilities(role, permissions) {
  if (role.locked || permissions.includes('*')) {
    return 'Full unrestricted access across every Admin Portal module, Agent PWA feature, Customer Portal feature, approvals, Grants, roles and system reset.';
  }
  const set = new Set(permissions);
  const check = (key) => hasPermission(Array.from(set), key);

  const adminModules = PERMISSION_CATALOGUE
    .filter((g) => g.module !== 'agent_app' && g.module !== 'customer_portal')
    .filter((g) => g.permissions.some((p) => check(p.key)))
    .map((g) => g.label);

  const agentCaps = [];
  if (check('agent_app.onboard')) agentCaps.push('onboard customers');
  if (check('agent_app.adjust.request')) agentCaps.push('request edits/reversals');
  if (check('agent_app.earnings.view')) agentCaps.push('view own earnings');
  if (check('agent_app.others_totals.view')) agentCaps.push("view other agents' totals");
  else if (check('agent_app.access')) agentCaps.push("cannot see other agents' totals");

  const customerCaps = [];
  if (check('customer_portal.interest.view')) customerCaps.push('view interest');
  if (check('customer_portal.withdrawal.request')) customerCaps.push('request withdrawals');
  if (check('customer_portal.grant.apply')) customerCaps.push('apply for Grants');

  const parts = [];
  if (adminModules.length > 0) {
    parts.push(`Admin modules: ${adminModules.join(', ')}.`);
  }
  if (check('agent_app.access') || agentCaps.length > 0) {
    parts.push(`Agent App: ${agentCaps.join(', ') || 'basic collection access'}.`);
  }
  if (check('customer_portal.access') || customerCaps.length > 0) {
    parts.push(`Customer Portal: ${customerCaps.join(', ') || 'view balances only'}.`);
  }
  if (parts.length === 0) {
    return 'No permissions currently granted to this role.';
  }
  return parts.join(' ');
}

function createToggleSwitch({ checked = false, disabled = false, ariaLabel = '', onChange } = {}) {
  let state = Boolean(checked);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'switch-track';
  button.setAttribute('role', 'switch');
  button.setAttribute('aria-checked', String(state));
  if (ariaLabel) button.setAttribute('aria-label', ariaLabel);
  button.disabled = Boolean(disabled);

  const thumb = document.createElement('span');
  thumb.className = 'switch-thumb';
  button.appendChild(thumb);

  const setChecked = (next) => {
    state = Boolean(next);
    button.setAttribute('aria-checked', String(state));
  };

  const toggle = () => {
    if (disabled) return;
    setChecked(!state);
    if (typeof onChange === 'function') onChange(state);
  };

  button.addEventListener('click', (e) => {
    e.stopPropagation();
    toggle();
  });

  return {
    button,
    getChecked: () => state,
    setChecked,
    toggle
  };
}

export async function renderRolesSettings({ session }) {
  const canManage = can('settings.roles.manage', session);
  const isPreviewing = Boolean(getPreviewRole());

  let roles = [];
  let userCounts = new Map();
  let selectedRoleId = '';
  let draftPermissions = new Set();

  async function loadData() {
    const [rolesList, staffRes, agentsRes] = await Promise.all([
      authService.listRoles(),
      authService.listStaff({ pageSize: Infinity }),
      agentsService.list({ pageSize: Infinity })
    ]);
    roles = rolesList || [];
    userCounts = new Map();
    for (const u of (staffRes.items || [])) {
      userCounts.set(u.roleId, (userCounts.get(u.roleId) || 0) + 1);
    }
    for (const a of (agentsRes.items || [])) {
      const rid = a.roleId || 'agent';
      userCounts.set(rid, (userCounts.get(rid) || 0) + 1);
    }
    if (!selectedRoleId || !roles.some((r) => r.id === selectedRoleId)) {
      selectedRoleId = roles[0]?.id || '';
    }
    syncDraftFromSelected();
  }

  function syncDraftFromSelected() {
    const role = roles.find((r) => r.id === selectedRoleId);
    draftPermissions = new Set(role?.permissions || []);
  }

  await loadData();

  const layout = document.createElement('div');
  layout.className = 'grid grid-cols-1 xl:grid-cols-[270px_1fr] gap-6 items-start';

  const leftCol = document.createElement('section');
  leftCol.className = 'card p-3 space-y-3 xl:sticky xl:top-[96px] xl:max-h-[calc(100vh-116px)] xl:overflow-y-auto';

  const rightCol = document.createElement('section');
  rightCol.className = 'card space-y-5';

  layout.append(leftCol, rightCol);

  function openRoleFormModal({ mode, role = null }) {
    const isEdit = mode === 'rename';
    const isDup = mode === 'duplicate';
    const nameIn = renderInput({
      value: isEdit ? role.name : isDup ? `${role.name} Copy` : '',
      placeholder: 'e.g. Regional Supervisor'
    });
    const descIn = renderTextarea({
      rows: 2,
      value: isEdit || isDup ? (role.description || '') : '',
      placeholder: 'Short description of responsibilities'
    });

    const form = document.createElement('form');
    form.className = 'space-y-3';
    form.appendChild(renderFormField({ label: 'Role name', required: true, control: nameIn }));
    if (!isDup) {
      form.appendChild(renderFormField({ label: 'Description', control: descIn }));
    }

    const errEl = document.createElement('p');
    errEl.className = 'field-error hidden';
    form.appendChild(errEl);

    const modalTitle = isEdit ? `Rename "${role.name}"` : isDup ? `Duplicate "${role.name}"` : 'Create role';
    const modal = openModal({
      title: modalTitle,
      size: 'sm',
      content: form,
      footer: [
        renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
        renderButton({
          label: isEdit ? 'Save name' : isDup ? 'Duplicate role' : 'Create role',
          variant: 'primary',
          size: 'sm',
          onClick: async () => {
            errEl.classList.add('hidden');
            const name = nameIn.value.trim();
            if (!name) {
              errEl.textContent = 'Role name is required.';
              errEl.classList.remove('hidden');
              return;
            }
            try {
              if (mode === 'create') {
                const created = await authService.createRole({
                  name,
                  description: descIn.value.trim(),
                  permissions: ['dashboard.view']
                });
                selectedRoleId = created.id;
                toast.success('Role created');
              } else if (mode === 'duplicate') {
                const dup = await authService.duplicateRole(role.id, name);
                selectedRoleId = dup.id;
                toast.success('Role duplicated');
              } else if (mode === 'rename') {
                await authService.updateRole(role.id, { name, description: descIn.value.trim() });
                toast.success('Role updated');
              }
              modal.close();
              await loadData();
              renderLeft();
              renderRight();
            } catch (err) {
              errEl.textContent = err?.message || 'Unable to save role.';
              errEl.classList.remove('hidden');
            }
          }
        })
      ]
    });
  }

  function renderLeft() {
    leftCol.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'flex items-center justify-between gap-2 pb-2 border-b border-border';
    head.innerHTML = '<h2 class="section-title">Roles</h2>';
    if (canManage) {
      head.appendChild(renderButton({
        label: 'New role',
        variant: 'secondary',
        size: 'sm',
        icon: 'plus',
        onClick: () => openRoleFormModal({ mode: 'create' })
      }));
    }
    leftCol.appendChild(head);

    const list = document.createElement('div');
    list.className = 'space-y-1';

    for (const role of roles) {
      const isSelected = role.id === selectedRoleId;
      const assigned = userCounts.get(role.id) || 0;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = [
        'w-full text-left px-3 py-2.5 rounded-lg transition-colors cursor-pointer space-y-0.5',
        isSelected
          ? 'bg-surface-muted'
          : 'hover:bg-surface-muted'
      ].join(' ');
      btn.innerHTML = `
        <div class="flex items-center justify-between gap-2">
          <span class="text-[13px] ${isSelected ? 'font-semibold text-accent' : 'font-medium text-text'} truncate">${escapeHtml(role.name)}</span>
          ${role.locked ? '<span class="text-[11px] text-text-muted">Locked</span>' : ''}
        </div>
        <div class="text-[12px] text-text-muted">${assigned} assigned</div>
      `;
      btn.addEventListener('click', () => {
        selectedRoleId = role.id;
        syncDraftFromSelected();
        renderLeft();
        renderRight();
      });
      list.appendChild(btn);
    }

    leftCol.appendChild(list);
  }

  function renderRight() {
    rightCol.innerHTML = '';
    const role = roles.find((r) => r.id === selectedRoleId);
    if (!role) return;

    const assignedCount = userCounts.get(role.id) || 0;
    const isLocked = Boolean(role.locked);
    const editable = canManage && !isLocked;

    // Role Header & Actions
    const topBar = document.createElement('div');
    topBar.className = 'flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-border';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'space-y-1';
    titleWrap.innerHTML = `
      <div class="flex items-center gap-2">
        <h2 class="section-title">${escapeHtml(role.name)}</h2>
        ${isLocked ? '<span class="px-1.5 py-0.5 text-[11px] border border-border rounded-[var(--radius)] text-text-muted">Locked</span>' : ''}
      </div>
      <p class="text-[13px] text-text-muted">${escapeHtml(role.description || 'Custom role')}</p>
    `;

    const actionRow = document.createElement('div');
    actionRow.className = 'flex flex-wrap items-center gap-2';

    if (canManage && !isPreviewing) {
      actionRow.appendChild(renderButton({
        label: 'Preview as role',
        variant: 'secondary',
        size: 'sm',
        icon: 'eye',
        onClick: () => {
          setPreviewRole(role);
          window.location.href = '/admin/dashboard.html';
        }
      }));
    }

    if (canManage) {
      actionRow.appendChild(renderButton({
        label: 'Duplicate',
        variant: 'secondary',
        size: 'sm',
        onClick: () => openRoleFormModal({ mode: 'duplicate', role })
      }));
    }

    if (editable) {
      actionRow.appendChild(renderButton({
        label: 'Rename',
        variant: 'secondary',
        size: 'sm',
        onClick: () => openRoleFormModal({ mode: 'rename', role })
      }));

      actionRow.appendChild(renderButton({
        label: 'Delete',
        variant: 'danger',
        size: 'sm',
        onClick: async () => {
          if (assignedCount > 0) {
            toast.error(`Cannot delete "${role.name}" while ${assignedCount} user(s) are assigned.`);
            return;
          }
          const ok = await confirmDialog({
            title: `Delete "${role.name}"?`,
            message: 'This custom role will be permanently removed and logged in the audit trail.',
            confirmLabel: 'Delete role',
            danger: true
          });
          if (!ok) return;
          try {
            await authService.deleteRole(role.id);
            selectedRoleId = '';
            toast.success('Role deleted');
            await loadData();
            renderLeft();
            renderRight();
          } catch (err) {
            toast.error(err?.message || 'Unable to delete role.');
          }
        }
      }));
    }

    topBar.append(titleWrap, actionRow);
    rightCol.appendChild(topBar);

    if (isLocked) {
      const lockNote = document.createElement('div');
      lockNote.className = 'border border-border rounded-[var(--radius)] p-3 bg-surface-muted text-[13px] text-text-muted';
      lockNote.textContent = 'Founder (Super Admin) is locked with full wildcard (*) permissions and cannot be edited or deleted.';
      rightCol.appendChild(lockNote);
    }

    // Plain-language capability summary
    const summaryBox = document.createElement('div');
    summaryBox.className = 'border border-border rounded-[var(--radius)] p-3.5 bg-surface-muted space-y-1';
    const summaryHeading = document.createElement('div');
    summaryHeading.className = 'text-[12px] font-medium uppercase tracking-wide text-text-muted';
    summaryHeading.textContent = 'Plain-language capability summary';
    const summaryText = document.createElement('p');
    summaryText.className = 'text-[13px] text-text';
    const refreshSummary = () => {
      summaryText.textContent = summarizeRoleCapabilities(role, Array.from(draftPermissions));
    };
    refreshSummary();
    summaryBox.append(summaryHeading, summaryText);
    rightCol.appendChild(summaryBox);

    // Permission Matrix grouped by portal & module
    const matrixWrap = document.createElement('div');
    matrixWrap.className = 'space-y-6';

    for (const section of PORTAL_SECTIONS) {
      const groups = PERMISSION_CATALOGUE.filter(section.filter);
      if (groups.length === 0) continue;

      const secBlock = document.createElement('div');
      secBlock.className = 'space-y-3';
      secBlock.innerHTML = `
        <div class="pb-1 border-b border-border">
          <div class="text-[13px] font-semibold text-text">${escapeHtml(section.title)}</div>
          <div class="text-[12px] text-text-muted">${escapeHtml(section.description)}</div>
        </div>
      `;

      for (const group of groups) {
        const modCard = document.createElement('div');
        modCard.className = 'border border-border rounded-[var(--radius)] p-3.5 space-y-2.5 bg-surface';

        const modHeader = document.createElement('div');
        modHeader.className = 'flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border';
        const modTitle = document.createElement('span');
        modTitle.className = 'text-[13px] font-medium text-text';
        modTitle.textContent = group.label;

        const permSwitches = [];

        const selectAllRow = document.createElement('div');
        selectAllRow.className = `inline-flex items-center gap-2.5 text-[12px] text-text-muted ${editable ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'}`;
        const selectAllLabel = document.createElement('span');
        selectAllLabel.textContent = 'Enable all';

        const selectAllSwitch = createToggleSwitch({
          checked: false,
          disabled: !editable,
          ariaLabel: `Enable all permissions in ${group.label}`,
          onChange: (checked) => {
            const wildcardMod = `${group.module}.*`;
            draftPermissions.delete(wildcardMod);
            group.permissions.forEach((p, idx) => {
              if (checked) draftPermissions.add(p.key);
              else draftPermissions.delete(p.key);
              permSwitches[idx].setChecked(checked);
            });
            refreshSummary();
          }
        });

        selectAllRow.addEventListener('click', () => {
          if (editable) selectAllSwitch.toggle();
        });
        selectAllRow.append(selectAllLabel, selectAllSwitch.button);

        modHeader.append(modTitle, selectAllRow);
        modCard.appendChild(modHeader);

        const permGrid = document.createElement('div');
        permGrid.className = 'grid grid-cols-1 md:grid-cols-2 gap-2.5';

        const syncSelectAllState = () => {
          const allChecked = permSwitches.length > 0 && permSwitches.every((sw) => sw.getChecked());
          selectAllSwitch.setChecked(allChecked);
        };

        for (const perm of group.permissions) {
          const isGranted = isLocked || hasPermission(Array.from(draftPermissions), perm.key);
          const pRow = document.createElement('div');
          pRow.className = `flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border border-border bg-surface transition-colors ${
            editable ? 'cursor-pointer hover:bg-surface-muted/50' : 'cursor-not-allowed opacity-75'
          }`;

          const textWrap = document.createElement('div');
          textWrap.className = 'min-w-0 leading-snug';
          textWrap.innerHTML = `<span class="block text-[13px] text-text">${escapeHtml(perm.label)}</span><span class="block text-[11px] font-mono text-text-muted truncate">${escapeHtml(perm.key)}</span>`;

          const sw = createToggleSwitch({
            checked: isGranted,
            disabled: !editable,
            ariaLabel: perm.label,
            onChange: (checked) => {
              const wildcardMod = `${group.module}.*`;
              if (draftPermissions.has(wildcardMod)) {
                draftPermissions.delete(wildcardMod);
                group.permissions.forEach((p) => draftPermissions.add(p.key));
              }
              if (checked) draftPermissions.add(perm.key);
              else draftPermissions.delete(perm.key);
              syncSelectAllState();
              refreshSummary();
            }
          });

          pRow.addEventListener('click', () => {
            if (editable) sw.toggle();
          });

          permSwitches.push(sw);
          pRow.append(textWrap, sw.button);
          permGrid.appendChild(pRow);
        }

        syncSelectAllState();
        modCard.appendChild(permGrid);
        secBlock.appendChild(modCard);
      }

      matrixWrap.appendChild(secBlock);
    }

    rightCol.appendChild(matrixWrap);

    if (editable) {
      const saveRow = document.createElement('div');
      saveRow.className = 'pt-4 border-t border-border flex items-center justify-between gap-3';
      saveRow.innerHTML = '<span class="text-[12px] text-text-muted">Changes take effect on next navigation.</span>';
      const saveBtn = renderButton({
        label: 'Save permissions',
        variant: 'primary',
        size: 'sm',
        onClick: async () => {
          saveBtn.disabled = true;
          try {
            await authService.updateRole(role.id, { permissions: Array.from(draftPermissions) });
            await loadData();
            renderLeft();
            renderRight();
            toast.success('Role permissions saved');
          } catch (err) {
            toast.error(err?.message || 'Unable to save permissions.');
            saveBtn.disabled = false;
          }
        }
      });
      saveRow.appendChild(saveBtn);
      rightCol.appendChild(saveRow);
    }
  }

  renderLeft();
  renderRight();
  return layout;
}
