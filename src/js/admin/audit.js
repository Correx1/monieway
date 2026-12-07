import { initAdminShell } from './shell.js';
import {
  createDataTable,
  openDrawer,
  renderButton,
  renderDateInput,
  renderFormField,
  renderKvList,
  renderSelect
} from '../components/index.js';
import { escapeHtml, formatDateTime } from '../core/format.js';
import { can } from '../core/rbac.js';
import { auditService } from '../services/index.js';

function formatJsonValue(val) {
  if (val === undefined) return '— (not present)';
  if (val === null) return 'null';
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

function summarizeDiff(before, after) {
  if (!before && after) return 'Created record';
  if (before && !after) return 'Deleted record';
  if (!before && !after) return 'Action recorded';

  const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)]));
  const changed = keys.filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
  if (changed.length === 0) return 'No field changes';
  if (changed.length <= 2) return `Changed: ${changed.join(', ')}`;
  return `${changed.length} fields changed`;
}

async function initAuditPage() {
  const shell = await initAdminShell({
    pageId: 'audit',
    title: 'Audit log',
    subtitle: 'Read-only immutable record of system actions and configuration changes',
    breadcrumb: [{ label: 'Admin', href: '/admin/dashboard.html' }, { label: 'Audit log' }],
    permission: 'audit.view'
  });

  if (!shell) return;

  const opts = await auditService.getFilterOptions();
  const dateFilter = { fromDate: '', toDate: '', actorId: '', action: '', entity: '' };

  let table = null;

  // Date range & dynamic actor/action/entity filter bar
  const filterCard = document.createElement('div');
  filterCard.className = 'card p-4 flex flex-wrap items-end gap-3';

  const actorSelect = renderSelect({
    value: '',
    placeholder: 'All actors',
    options: opts.actors.map((a) => ({ value: a.id, label: a.name })),
    onChange: (val) => {
      dateFilter.actorId = val;
      table?.reload();
    }
  });
  const actorWrap = renderFormField({ label: 'Actor', control: actorSelect });
  actorWrap.classList.add('w-full', 'sm:w-44');

  const entitySelect = renderSelect({
    value: '',
    placeholder: 'All entities',
    options: opts.entities.map((e) => ({ value: e, label: e })),
    onChange: (val) => {
      dateFilter.entity = val;
      table?.reload();
    }
  });
  const entityWrap = renderFormField({ label: 'Entity', control: entitySelect });
  entityWrap.classList.add('w-full', 'sm:w-44');

  const actionSelect = renderSelect({
    value: '',
    placeholder: 'All actions',
    options: opts.actions.map((a) => ({ value: a, label: a })),
    onChange: (val) => {
      dateFilter.action = val;
      table?.reload();
    }
  });
  const actionWrap = renderFormField({ label: 'Action', control: actionSelect });
  actionWrap.classList.add('w-full', 'sm:w-48');

  const fromInput = renderDateInput({
    value: '',
    onChange: (val) => {
      dateFilter.fromDate = val;
      table?.reload();
    }
  });
  const fromWrap = renderFormField({ label: 'From date', control: fromInput });
  fromWrap.classList.add('w-full', 'sm:w-40');

  const toInput = renderDateInput({
    value: '',
    onChange: (val) => {
      dateFilter.toDate = val;
      table?.reload();
    }
  });
  const toWrap = renderFormField({ label: 'To date', control: toInput });
  toWrap.classList.add('w-full', 'sm:w-40');

  const clearBtn = renderButton({
    label: 'Reset filters',
    variant: 'ghost',
    size: 'sm',
    onClick: () => {
      dateFilter.fromDate = '';
      dateFilter.toDate = '';
      dateFilter.actorId = '';
      dateFilter.action = '';
      dateFilter.entity = '';
      actorSelect.value = '';
      entitySelect.value = '';
      actionSelect.value = '';
      fromInput.value = '';
      toInput.value = '';
      table?.reload();
    }
  });

  filterCard.append(actorWrap, entityWrap, actionWrap, fromWrap, toWrap, clearBtn);
  shell.contentEl.appendChild(filterCard);

  function openDiffDrawer(entry) {
    const body = document.createElement('div');
    body.className = 'space-y-5';

    const metaCard = document.createElement('div');
    metaCard.className = 'border border-border rounded-xl bg-surface px-4 py-1';
    metaCard.appendChild(renderKvList({
      items: [
        { label: 'Audit ID', value: entry.id },
        { label: 'Timestamp', value: formatDateTime(entry.timestamp) },
        { label: 'Actor', value: `${entry.actorName} (${entry.actorId})` },
        { label: 'Action', value: entry.action },
        { label: 'Entity', value: entry.entity },
        { label: 'Entity ID', value: entry.entityId || '—' }
      ]
    }));
    body.appendChild(metaCard);

    const beforeObj = entry.before && typeof entry.before === 'object' ? entry.before : null;
    const afterObj = entry.after && typeof entry.after === 'object' ? entry.after : null;

    const diffTitle = document.createElement('div');
    diffTitle.className = 'text-[13px] font-medium text-text';
    diffTitle.textContent = 'Before / after comparison';
    body.appendChild(diffTitle);

    if (beforeObj || afterObj) {
      const keys = Array.from(new Set([
        ...(beforeObj ? Object.keys(beforeObj) : []),
        ...(afterObj ? Object.keys(afterObj) : [])
      ]));

      const tableWrap = document.createElement('div');
      tableWrap.className = 'border border-border rounded-xl overflow-x-auto';
      tableWrap.innerHTML = `
        <table class="table">
          <thead>
            <tr>
              <th>Field</th>
              <th>Before</th>
              <th>After</th>
              <th>Change</th>
            </tr>
          </thead>
          <tbody></tbody>
        </table>
      `;
      const tbody = tableWrap.querySelector('tbody');

      for (const k of keys) {
        const bVal = beforeObj ? beforeObj[k] : undefined;
        const aVal = afterObj ? afterObj[k] : undefined;
        const bJson = JSON.stringify(bVal);
        const aJson = JSON.stringify(aVal);
        const changed = bJson !== aJson;

        let statusText = 'Unchanged';
        let badgeHtml = '<span class="mw-badge mw-badge-neutral">Unchanged</span>';
        if (bVal === undefined && aVal !== undefined) {
          statusText = 'Added';
          badgeHtml = '<span class="mw-badge mw-badge-success"><span class="mw-badge-dot"></span>Added</span>';
        } else if (bVal !== undefined && aVal === undefined) {
          statusText = 'Removed';
          badgeHtml = '<span class="mw-badge mw-badge-danger"><span class="mw-badge-dot"></span>Removed</span>';
        } else if (changed) {
          statusText = 'Changed';
          badgeHtml = '<span class="mw-badge mw-badge-warning"><span class="mw-badge-dot"></span>Changed</span>';
        }

        const tr = document.createElement('tr');
        if (changed) tr.className = 'bg-surface-muted/40';
        tr.innerHTML = `
          <td class="font-medium">${escapeHtml(k)}</td>
          <td class="text-text-muted break-all max-w-[180px]">${escapeHtml(formatJsonValue(bVal))}</td>
          <td class="text-text break-all max-w-[180px]">${escapeHtml(formatJsonValue(aVal))}</td>
          <td>${badgeHtml}</td>
        `;
        tbody.appendChild(tr);
      }

      body.appendChild(tableWrap);
    } else {
      const box = document.createElement('div');
      box.className = 'border border-border rounded-xl p-3.5 text-[13px] text-text-muted';
      box.textContent = `Before: ${formatJsonValue(entry.before)} · After: ${formatJsonValue(entry.after)}`;
      body.appendChild(box);
    }

    openDrawer({
      title: entry.action,
      subtitle: `${entry.entity}${entry.entityId ? ` · ${entry.entityId}` : ''}`,
      width: 'lg',
      content: body
    });
  }

  table = createDataTable({
    searchPlaceholder: 'Search actor, action, entity or ID...',
    exportFilename: 'monieway-audit-log.csv',
    can: (perm) => can(perm, shell.session),
    initialSort: { sortBy: 'timestamp', sortDir: 'desc' },
    columns: [
      { key: 'timestamp', label: 'Time', sortable: true, render: (v) => formatDateTime(v) },
      { key: 'actorName', label: 'Who', sortable: true },
      { key: 'action', label: 'What', sortable: true },
      { key: 'entity', label: 'Entity', sortable: true },
      { key: 'entityId', label: 'Entity ID', sortable: true, render: (v) => v || '—' },
      {
        key: 'summary',
        label: 'Before / after',
        render: (_v, row) => summarizeDiff(row.before, row.after),
        exportValue: (_v, row) => summarizeDiff(row.before, row.after)
      }
    ],
    rowActions: [
      { label: 'Inspect diff', onClick: (row) => openDiffDrawer(row) }
    ],
    onRowClick: (row) => openDiffDrawer(row),
    fetchData: (params) => auditService.list({
      ...params,
      filters: {
        ...(params.filters || {}),
        ...(dateFilter.actorId ? { actorId: dateFilter.actorId } : {}),
        ...(dateFilter.entity ? { entity: dateFilter.entity } : {}),
        ...(dateFilter.action ? { action: dateFilter.action } : {}),
        ...(dateFilter.fromDate ? { fromDate: dateFilter.fromDate } : {}),
        ...(dateFilter.toDate ? { toDate: dateFilter.toDate } : {})
      }
    })
  });

  shell.contentEl.appendChild(table.element);
}

export const initPage = initAuditPage;
if (!window.__MW_ADMIN_ROUTER__) initAuditPage();
