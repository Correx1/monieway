import { initAdminShell } from './shell.js';
import {
  createDataTable,
  openDrawer,
  openModal,
  renderButton,
  renderFormField,
  renderInput,
  renderKvList,
  renderSearchableSelect,
  renderSelect,
  renderStatCard,
  renderTextarea
} from '../components/index.js';
import { escapeHtml, formatBookletId, formatDate, formatDateTime, formatRelativeTime } from '../core/format.js';
import { can } from '../core/rbac.js';
import { toast } from '../core/ui.js';
import {
  agentsService,
  authService,
  bookletsService,
  customersService,
  notificationsService
} from '../services/index.js';

const ISSUE_TYPE_LABELS = {
  shortfall: 'Shortfall',
  booklet: 'Booklet / QR',
  collection: 'Collection',
  withdrawal: 'Withdrawal',
  customer: 'Customer inquiry',
  other: 'Other'
};

const STATUS_LABELS = {
  open: 'Open',
  in_progress: 'In progress',
  resolved: 'Resolved'
};

const PRIORITY_LABELS = {
  high: 'High',
  medium: 'Medium',
  low: 'Low'
};

const TYPE_BADGE_CLASS = {
  shortfall: 'mw-badge-danger',
  booklet: 'mw-badge-violet',
  collection: 'mw-badge-info',
  withdrawal: 'mw-badge-warning',
  customer: 'mw-badge-neutral',
  other: 'mw-badge-neutral'
};

const PRIORITY_BADGE_CLASS = {
  high: 'mw-badge-danger',
  medium: 'mw-badge-warning',
  low: 'mw-badge-info'
};

const STATUS_BADGE_CLASS = {
  open: 'mw-badge-info',
  in_progress: 'mw-badge-warning',
  resolved: 'mw-badge-success'
};

function makeBadge(label, badgeClass, withDot = true) {
  const span = document.createElement('span');
  span.className = `mw-badge ${badgeClass}`;
  if (withDot) {
    const dot = document.createElement('span');
    dot.className = 'mw-badge-dot';
    span.appendChild(dot);
  }
  span.appendChild(document.createTextNode(label));
  return span;
}

function getInitials(name = '') {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '—';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

async function initIssuesPage() {
  let table = null;
  let lookups = { customers: [], booklets: [], agents: [], staff: [] };
  const summaryHost = document.createElement('div');

  async function loadSummary() {
    try {
      const res = await notificationsService.listIssues({ pageSize: Infinity });
      const items = res.items || [];
      const openCount = items.filter((r) => r.status === 'open').length;
      const inProgressCount = items.filter((r) => r.status === 'in_progress').length;
      const highPriorityCount = items.filter((r) => r.status !== 'resolved' && r.priority === 'high').length;
      const resolvedCount = items.filter((r) => r.status === 'resolved').length;

      const grid = document.createElement('div');
      grid.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4';
      grid.append(
        renderStatCard({ label: 'Open issues', value: String(openCount), subtext: 'Awaiting review', icon: 'alert-circle' }),
        renderStatCard({ label: 'In progress', value: String(inProgressCount), subtext: 'Actively being investigated', icon: 'sliders-horizontal' }),
        renderStatCard({ label: 'High priority', value: String(highPriorityCount), subtext: 'Unresolved urgent items', icon: 'alert-triangle' }),
        renderStatCard({ label: 'Resolved', value: String(resolvedCount), subtext: 'Closed operational issues', icon: 'check-circle-2' })
      );
      summaryHost.replaceChildren(grid);
    } catch {
      summaryHost.innerHTML = '';
    }
  }

  function reloadAll() {
    loadSummary();
    table?.reload();
  }

  const newIssueBtn = renderButton({
    label: 'Log issue',
    variant: 'primary',
    size: 'sm',
    icon: 'plus',
    attrs: { 'data-can': 'issues.manage' },
    onClick: () => openCreateIssueModal()
  });

  const shell = await initAdminShell({
    pageId: 'issues',
    title: 'Issues',
    subtitle: 'Operational issue tracker raised by agents, customers or supervisors',
    breadcrumb: [{ label: 'Admin', href: '/admin/dashboard.html' }, { label: 'Issues' }],
    permission: 'issues.view',
    primaryAction: newIssueBtn
  });

  if (!shell) return;

  const [cusRes, bklRes, agtRes, staffRes] = await Promise.all([
    customersService.list({ pageSize: 200 }).catch(() => ({ items: [] })),
    bookletsService.list({ pageSize: 300 }).catch(() => ({ items: [] })),
    agentsService.list({ pageSize: Infinity }).catch(() => ({ items: [] })),
    authService.listStaff({ pageSize: Infinity }).catch(() => ({ items: [] }))
  ]);

  lookups = {
    customers: cusRes.items || [],
    booklets: bklRes.items || [],
    agents: agtRes.items || [],
    staff: staffRes.items || []
  };

  function openCreateIssueModal() {
    const titleInput = renderInput({ placeholder: 'Concise issue summary' });
    const typeSelect = renderSelect({
      value: 'other',
      options: Object.entries(ISSUE_TYPE_LABELS).map(([value, label]) => ({ value, label }))
    });
    const prioritySelect = renderSelect({
      value: 'medium',
      options: Object.entries(PRIORITY_LABELS).map(([value, label]) => ({ value, label }))
    });
    const customerSelect = renderSearchableSelect({
      placeholder: 'Optional customer...',
      options: lookups.customers.map((c) => ({ value: c.id, label: `${c.name} (${c.phone})` }))
    });
    const bookletSelect = renderSearchableSelect({
      placeholder: 'Optional booklet...',
      options: lookups.booklets.map((b) => ({
        value: b.id,
        label: `${formatBookletId(b.id)}${b.customerName ? ` · ${b.customerName}` : ''}`
      }))
    });
    const agentSelect = renderSelect({
      placeholder: 'Optional agent',
      options: lookups.agents.map((a) => ({ value: a.id, label: a.name }))
    });
    const assigneeSelect = renderSelect({
      value: shell.session.userId,
      placeholder: 'Unassigned',
      options: lookups.staff.map((u) => ({ value: u.id, label: u.name }))
    });
    const noteInput = renderTextarea({
      rows: 3,
      placeholder: 'Describe what happened and any immediate steps taken...'
    });

    const form = document.createElement('form');
    form.className = 'space-y-3';
    form.appendChild(renderFormField({ label: 'Title', required: true, control: titleInput }));

    const row2 = document.createElement('div');
    row2.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
    row2.appendChild(renderFormField({ label: 'Type', control: typeSelect }));
    row2.appendChild(renderFormField({ label: 'Priority', control: prioritySelect }));
    form.appendChild(row2);

    const row3 = document.createElement('div');
    row3.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
    row3.appendChild(renderFormField({ label: 'Related customer', control: customerSelect.element }));
    row3.appendChild(renderFormField({ label: 'Related booklet', control: bookletSelect.element }));
    form.appendChild(row3);

    const row4 = document.createElement('div');
    row4.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
    row4.appendChild(renderFormField({ label: 'Related agent', control: agentSelect }));
    row4.appendChild(renderFormField({ label: 'Assignee', control: assigneeSelect }));
    form.appendChild(row4);

    form.appendChild(renderFormField({ label: 'Initial note', required: true, control: noteInput }));

    const errEl = document.createElement('p');
    errEl.className = 'field-error hidden';
    form.appendChild(errEl);

    const modal = openModal({
      title: 'Log operational issue',
      size: 'md',
      content: form,
      footer: [
        renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
        renderButton({
          label: 'Create issue',
          variant: 'primary',
          size: 'sm',
          onClick: async () => {
            errEl.classList.add('hidden');
            if (!titleInput.value.trim() || !noteInput.value.trim()) {
              errEl.textContent = 'Title and initial note are required.';
              errEl.classList.remove('hidden');
              return;
            }
            try {
              await notificationsService.createIssue({
                title: titleInput.value.trim(),
                type: typeSelect.value,
                priority: prioritySelect.value,
                relatedCustomerId: customerSelect.getValue() || null,
                relatedBookletId: bookletSelect.getValue() || null,
                relatedAgentId: agentSelect.value || null,
                assigneeId: assigneeSelect.value || null,
                message: noteInput.value.trim()
              });
              modal.close();
              toast.success('Issue created');
              reloadAll();
            } catch (err) {
              errEl.textContent = err?.message || 'Unable to create issue.';
              errEl.classList.remove('hidden');
            }
          }
        })
      ]
    });
  }

  async function openIssueDrawer(row) {
    const canManage = can('issues.manage', shell.session);
    const body = document.createElement('div');
    body.className = 'space-y-5';

    const drawer = openDrawer({
      title: row.title,
      subtitle: `${ISSUE_TYPE_LABELS[row.type] || row.type} · ${row.id}`,
      width: 'md',
      content: body
    });

    async function renderDetail() {
      const issue = await notificationsService.getIssueById(row.id);
      body.innerHTML = '';

      // Related links
      const relatedItems = [];
      if (issue.relatedCustomerId) {
        const a = document.createElement('a');
        a.href = `/admin/customers/detail.html?id=${encodeURIComponent(issue.relatedCustomerId)}`;
        a.className = 'text-accent hover:underline';
        a.textContent = issue.relatedCustomerName || issue.relatedCustomerId;
        relatedItems.push({ label: 'Customer', value: a });
      }
      if (issue.relatedBookletId) {
        const a = document.createElement('a');
        a.href = `/admin/booklets/detail.html?id=${encodeURIComponent(issue.relatedBookletId)}`;
        a.className = 'text-accent hover:underline tabular-nums';
        a.textContent = formatBookletId(issue.relatedBookletId);
        relatedItems.push({ label: 'Booklet', value: a });
      }
      if (issue.relatedAgentId) {
        const a = document.createElement('a');
        a.href = `/admin/agents/detail.html?id=${encodeURIComponent(issue.relatedAgentId)}`;
        a.className = 'text-accent hover:underline';
        a.textContent = issue.relatedAgentName || issue.relatedAgentId;
        relatedItems.push({ label: 'Agent', value: a });
      }

      const metaCard = document.createElement('div');
      metaCard.className = 'border border-border rounded-xl bg-surface px-4 py-1';
      metaCard.appendChild(renderKvList({
        items: [
          {
            label: 'Status',
            value: makeBadge(STATUS_LABELS[issue.status] || issue.status, STATUS_BADGE_CLASS[issue.status] || 'mw-badge-neutral', true)
          },
          {
            label: 'Type',
            value: makeBadge(ISSUE_TYPE_LABELS[issue.type] || issue.type || 'Other', TYPE_BADGE_CLASS[issue.type] || 'mw-badge-neutral', false)
          },
          {
            label: 'Priority',
            value: makeBadge(PRIORITY_LABELS[issue.priority] || issue.priority || '—', PRIORITY_BADGE_CLASS[issue.priority] || 'mw-badge-neutral', true)
          },
          { label: 'Assignee', value: issue.assigneeName || 'Unassigned' },
          { label: 'Created', value: formatDateTime(issue.createdAt) },
          ...relatedItems
        ]
      }));
      body.appendChild(metaCard);

      if (issue.message) {
        const desc = document.createElement('div');
        desc.className = 'p-3.5 border border-border rounded-xl bg-surface-muted text-[13px] text-text leading-relaxed';
        desc.textContent = issue.message;
        body.appendChild(desc);
      }

      if (canManage) {
        const ctrlBox = document.createElement('div');
        ctrlBox.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border';

        const statusSelect = renderSelect({
          value: issue.status,
          options: Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label })),
          onChange: async (val) => {
            await notificationsService.updateIssue(issue.id, { status: val });
            toast.success(`Issue marked ${STATUS_LABELS[val] || val}`);
            reloadAll();
            renderDetail();
          }
        });
        ctrlBox.appendChild(renderFormField({ label: 'Update status', control: statusSelect }));

        const assigneeSelect = renderSelect({
          value: issue.assigneeId || '',
          placeholder: 'Unassigned',
          options: lookups.staff.map((u) => ({ value: u.id, label: u.name })),
          onChange: async (val) => {
            await notificationsService.updateIssue(issue.id, { assigneeId: val || null });
            toast.success('Assignee updated');
            reloadAll();
            renderDetail();
          }
        });
        ctrlBox.appendChild(renderFormField({ label: 'Assignee', control: assigneeSelect }));

        body.appendChild(ctrlBox);
      }

      // Notes timeline
      const timelineWrap = document.createElement('div');
      timelineWrap.className = 'space-y-3 pt-2 border-t border-border';
      timelineWrap.innerHTML = `<div class="text-[13px] font-medium text-text">Notes timeline (${issue.notes.length})</div>`;

      if (issue.notes.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'text-[13px] text-text-muted';
        empty.textContent = 'No notes recorded yet.';
        timelineWrap.appendChild(empty);
      } else {
        const list = document.createElement('div');
        list.className = 'space-y-2.5';
        for (const note of issue.notes) {
          const item = document.createElement('div');
          item.className = 'border border-border rounded-xl p-3.5 space-y-1.5 bg-surface';
          item.innerHTML = `
            <div class="flex items-center justify-between gap-2 text-[12px] text-text-muted">
              <span class="font-medium text-text">${escapeHtml(note.actorName || 'Staff')}</span>
              <span title="${escapeHtml(formatDateTime(note.createdAt))}">${escapeHtml(formatRelativeTime(note.createdAt))}</span>
            </div>
            <p class="text-[13px] text-text whitespace-pre-wrap">${escapeHtml(note.text)}</p>
          `;
          list.appendChild(item);
        }
        timelineWrap.appendChild(list);
      }

      if (canManage) {
        const addNoteForm = document.createElement('form');
        addNoteForm.className = 'space-y-2 pt-2';
        const noteTa = renderTextarea({ rows: 2, placeholder: 'Add resolution update or follow-up note...' });
        const addBtn = renderButton({ label: 'Add note', variant: 'primary', size: 'sm', type: 'submit' });
        addNoteForm.append(noteTa, addBtn);
        addNoteForm.addEventListener('submit', async (e) => {
          e.preventDefault();
          const txt = noteTa.value.trim();
          if (!txt) return;
          addBtn.disabled = true;
          try {
            await notificationsService.addIssueNote(issue.id, txt);
            toast.success('Note added');
            renderDetail();
            reloadAll();
          } catch (err) {
            toast.error(err?.message || 'Unable to add note.');
            addBtn.disabled = false;
          }
        });
        timelineWrap.appendChild(addNoteForm);
      }

      body.appendChild(timelineWrap);
    }

    await renderDetail();
    return drawer;
  }

  table = createDataTable({
    searchPlaceholder: 'Search title, customer, booklet, agent...',
    exportFilename: 'monieway-issues.csv',
    can: (perm) => can(perm, shell.session),
    filters: [
      {
        key: 'status',
        label: 'Status',
        options: Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))
      },
      {
        key: 'type',
        label: 'Type',
        options: Object.entries(ISSUE_TYPE_LABELS).map(([value, label]) => ({ value, label }))
      },
      {
        key: 'assigneeId',
        label: 'Assignee',
        options: lookups.staff.map((u) => ({ value: u.id, label: u.name }))
      }
    ],
    columns: [
      {
        key: 'title',
        label: 'Issue',
        sortable: true,
        render: (val, r) => {
          const parts = [
            r.relatedCustomerName,
            r.relatedBookletId ? formatBookletId(r.relatedBookletId) : null,
            r.relatedAgentName
          ].filter(Boolean);
          const wrap = document.createElement('div');
          wrap.className = 'min-w-[220px] max-w-[380px] space-y-0.5';

          const titleEl = document.createElement('div');
          titleEl.className = 'font-medium text-text leading-snug';
          titleEl.textContent = val || '—';
          wrap.appendChild(titleEl);

          if (parts.length > 0) {
            const metaEl = document.createElement('div');
            metaEl.className = 'text-[12px] text-text-muted truncate';
            metaEl.textContent = parts.join(' · ');
            wrap.appendChild(metaEl);
          }
          return wrap;
        }
      },
      {
        key: 'type',
        label: 'Type',
        sortable: true,
        render: (v) => makeBadge(ISSUE_TYPE_LABELS[v] || v || 'Other', TYPE_BADGE_CLASS[v] || 'mw-badge-neutral', false)
      },
      {
        key: 'assigneeName',
        label: 'Assignee',
        sortable: true,
        render: (v) => {
          const name = v || 'Unassigned';
          const wrap = document.createElement('div');
          wrap.className = 'flex items-center gap-2 whitespace-nowrap';
          const chip = document.createElement('span');
          chip.className = 'w-6 h-6 rounded-full border border-border bg-surface-muted text-[10px] font-semibold text-text-muted inline-flex items-center justify-center shrink-0';
          chip.textContent = getInitials(name);
          const text = document.createElement('span');
          text.textContent = name;
          wrap.append(chip, text);
          return wrap;
        }
      },
      {
        key: 'priority',
        label: 'Priority',
        sortable: true,
        render: (v) => makeBadge(PRIORITY_LABELS[v] || v || '—', PRIORITY_BADGE_CLASS[v] || 'mw-badge-neutral', true)
      },
      {
        key: 'status',
        label: 'Status',
        sortable: true,
        render: (v) => makeBadge(STATUS_LABELS[v] || v || '—', STATUS_BADGE_CLASS[v] || 'mw-badge-neutral', true)
      },
      { key: 'createdAt', label: 'Logged', type: 'date', sortable: true, render: (v) => formatDate(v) }
    ],
    rowActions: [
      { label: 'View & update', onClick: (row) => openIssueDrawer(row) },
      {
        label: 'Mark resolved',
        permission: 'issues.manage',
        hidden: (row) => row.status === 'resolved',
        onClick: async (row) => {
          await notificationsService.updateIssue(row.id, { status: 'resolved' });
          toast.success('Issue resolved');
          reloadAll();
        }
      }
    ],
    onRowClick: (row) => openIssueDrawer(row),
    fetchData: (params) => notificationsService.listIssues(params)
  });

  await loadSummary();
  shell.contentEl.append(summaryHost, table.element);
}

export const initPage = initIssuesPage;
if (!window.__MW_ADMIN_ROUTER__) initIssuesPage();
