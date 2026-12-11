import { formatDate, formatMoney } from '../core/format.js';
import { renderButton } from './button.js';
import { renderDropdownMenu } from './dropdown-menu.js';
import { renderEmptyState, renderErrorState, renderSkeleton } from './empty-state.js';
import { renderIcon } from './icon.js';
import { showToast } from './toast.js';

const BADGE_COLUMN_KEYS = new Set([
  'status',
  'depositStatus',
  'priority',
  'syncState',
  'locked',
  'type',
  'origin'
]);

const SUCCESS_BADGE_VALUES = new Set([
  'active',
  'matched',
  'settled',
  'paid',
  'approved',
  'disbursed',
  'resolved',
  'posted',
  'synced',
  'matured',
  'open'
]);

const DANGER_BADGE_VALUES = new Set([
  'shortfall',
  'declined',
  'rejected',
  'inactive',
  'high',
  'reversed',
  'failed',
  'closed',
  'locked'
]);

const WARNING_BADGE_VALUES = new Set([
  'pending',
  'submitted',
  'pending adjustment',
  'pending-adjustment',
  'in progress',
  'in_progress',
  'medium',
  'early',
  'adjusted',
  'queued',
  'offline',
  'suspended'
]);

const INFO_BADGE_VALUES = new Set([
  'excess',
  'surplus',
  'unused',
  'low',
  'verification',
  'screening',
  'committee review',
  'committee_review',
  'edit',
  'reversal',
  'admin',
  'agent',
  'customer'
]);

const NEUTRAL_BADGE_VALUES = new Set(['withdrawn', 'other']);

function renderSemanticBadge(rawValue) {
  const text = String(rawValue || '').trim();
  const lower = text.toLowerCase();
  const isKnown = SUCCESS_BADGE_VALUES.has(lower) ||
    DANGER_BADGE_VALUES.has(lower) ||
    WARNING_BADGE_VALUES.has(lower) ||
    INFO_BADGE_VALUES.has(lower) ||
    NEUTRAL_BADGE_VALUES.has(lower);
  if (!isKnown) return null;

  let display = text;
  if (lower === 'matched') display = 'Settled';
  else if (lower === 'excess') display = 'Surplus';
  else if (text === lower) display = text.charAt(0).toUpperCase() + text.slice(1).replace(/[_-]/g, ' ');

  const tone = SUCCESS_BADGE_VALUES.has(lower)
    ? 'mw-badge-success'
    : DANGER_BADGE_VALUES.has(lower)
      ? 'mw-badge-danger'
      : WARNING_BADGE_VALUES.has(lower)
        ? 'mw-badge-warning'
        : INFO_BADGE_VALUES.has(lower)
          ? 'mw-badge-info'
          : 'mw-badge-neutral';

  const span = document.createElement('span');
  span.className = `mw-badge ${tone}`;
  const dot = document.createElement('span');
  dot.className = 'mw-badge-dot';
  span.append(dot, document.createTextNode(display));
  return span;
}

function escapeCsvCell(value) {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Create a server-style DataTable with search, filters, sorting, pagination,
 * permission-aware row & bulk actions, right-aligned tabular money columns,
 * sticky header, empty/loading/error states, and CSV export.
 *
 * @param {{
 *   columns: Array<{
 *     key: string,
 *     label: string,
 *     sortable?: boolean,
 *     align?: 'left'|'right',
 *     type?: 'text'|'money'|'number'|'date',
 *     render?: (value: any, row: object) => string | Node,
 *     exportValue?: (value: any, row: object) => string | number
 *   }>,
 *   fetchData: (params: { page: number, pageSize: number, search: string, sortBy: string, sortDir: 'asc'|'desc', filters: Record<string, any> }) => Promise<{ items: Array<object>, total: number, page: number, pageSize: number }>,
 *   rowKey?: string,
 *   pageSize?: number,
 *   searchable?: boolean,
 *   searchPlaceholder?: string,
 *   filters?: Array<{ key: string, label: string, options: Array<{ value: string, label: string }> }>,
 *   initialFilters?: Record<string, any>,
 *   initialSort?: { sortBy?: string, sortDir?: 'asc'|'desc' },
 *   selectable?: boolean,
 *   bulkActions?: Array<{ label: string, danger?: boolean, permission?: string, onClick: (selectedIds: string[], selectedRows: object[]) => void }>,
 *   rowActions?: Array<{ label: string, danger?: boolean, permission?: string, hidden?: (row: object) => boolean, onClick: (row: object) => void }>,
 *   onRowClick?: (row: object) => void,
 *   can?: (permission: string) => boolean,
 *   exportable?: boolean,
 *   exportFilename?: string,
 *   emptyTitle?: string,
 *   emptyMessage?: string,
 *   emptyActionLabel?: string,
 *   onEmptyAction?: () => void
 * }} config
 */
export function createDataTable(config) {
  const {
    columns = [],
    fetchData,
    rowKey = 'id',
    pageSize: initialPageSize = 10,
    searchable = true,
    searchPlaceholder = 'Search...',
    filters: filterDefs = [],
    initialFilters = {},
    initialSort = {},
    selectable = false,
    bulkActions = [],
    rowActions = [],
    onRowClick = null,
    can = null,
    exportable = true,
    exportFilename = 'export.csv',
    emptyTitle = '',
    emptyMessage = 'No records match your criteria.',
    emptyActionLabel = '',
    onEmptyAction = null
  } = config;

  const state = {
    page: 1,
    pageSize: initialPageSize,
    search: '',
    sortBy: initialSort.sortBy || '',
    sortDir: initialSort.sortDir || 'asc',
    filters: { ...initialFilters },
    items: [],
    total: 0,
    loading: false,
    error: null,
    selectedIds: new Set()
  };

  let searchTimer = null;
  let requestSeq = 0;

  const root = document.createElement('div');
  root.className = 'space-y-3';

  // Toolbar: search + filters + export
  const toolbar = document.createElement('div');
  toolbar.className = 'flex flex-wrap items-center justify-between gap-2';

  const leftTools = document.createElement('div');
  leftTools.className = 'flex flex-wrap items-center gap-2 flex-1 min-w-[220px]';

  if (searchable) {
    const searchWrap = document.createElement('div');
    searchWrap.className = 'relative w-full sm:w-64';
    const icon = renderIcon('search', { size: 15, className: 'text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none' });
    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.className = 'input pl-8';
    searchInput.placeholder = searchPlaceholder;
    searchInput.setAttribute('aria-label', searchPlaceholder);
    searchInput.addEventListener('input', () => {
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.search = searchInput.value.trim();
        state.page = 1;
        load();
      }, 220);
    });
    searchWrap.appendChild(icon);
    searchWrap.appendChild(searchInput);
    leftTools.appendChild(searchWrap);
  }

  const filterSelects = new Map();
  for (const f of filterDefs) {
    const sel = document.createElement('select');
    sel.className = 'select w-auto min-w-[140px]';
    sel.setAttribute('aria-label', f.label);

    const allOpt = document.createElement('option');
    allOpt.value = '';
    allOpt.textContent = `${f.label}: All`;
    sel.appendChild(allOpt);

    for (const opt of f.options || []) {
      const o = document.createElement('option');
      o.value = String(opt.value);
      o.textContent = opt.label;
      if (String(state.filters[f.key] ?? '') === String(opt.value)) {
        o.selected = true;
      }
      sel.appendChild(o);
    }

    sel.addEventListener('change', () => {
      if (sel.value === '') {
        delete state.filters[f.key];
      } else {
        state.filters[f.key] = sel.value;
      }
      state.page = 1;
      load();
    });

    filterSelects.set(f.key, sel);
    leftTools.appendChild(sel);
  }

  toolbar.appendChild(leftTools);

  const rightTools = document.createElement('div');
  rightTools.className = 'flex items-center gap-2';

  if (exportable) {
    const csvBtn = renderButton({
      label: 'Export CSV',
      variant: 'secondary',
      size: 'sm',
      icon: 'download',
      onClick: exportCurrentCsv
    });
    rightTools.appendChild(csvBtn);
  }

  toolbar.appendChild(rightTools);
  root.appendChild(toolbar);

  // Bulk action bar (shown when rows selected)
  const bulkBar = document.createElement('div');
  bulkBar.className = 'hidden items-center justify-between gap-3 px-3 py-2 bg-surface-muted border border-border rounded-[var(--radius)]';
  root.appendChild(bulkBar);

  // Table / State container
  const bodyHost = document.createElement('div');
  root.appendChild(bodyHost);

  // Pagination footer
  const footer = document.createElement('div');
  footer.className = 'flex flex-wrap items-center justify-between gap-2 text-[13px] text-text-muted';
  root.appendChild(footer);

  function getPermittedBulkActions() {
    return bulkActions.filter((action) => {
      if (!action.permission || typeof can !== 'function') return true;
      return can(action.permission);
    });
  }

  function renderBulkBar() {
    const count = state.selectedIds.size;
    const actions = getPermittedBulkActions();
    if (!selectable || count === 0 || actions.length === 0) {
      bulkBar.classList.add('hidden');
      bulkBar.classList.remove('flex');
      return;
    }

    bulkBar.classList.remove('hidden');
    bulkBar.classList.add('flex');
    bulkBar.innerHTML = '';

    const countEl = document.createElement('span');
    countEl.className = 'text-[13px] font-medium text-text';
    countEl.textContent = `${count} selected`;
    bulkBar.appendChild(countEl);

    const btnGroup = document.createElement('div');
    btnGroup.className = 'flex items-center gap-2';

    for (const action of actions) {
      btnGroup.appendChild(renderButton({
        label: action.label,
        variant: action.danger ? 'danger' : 'secondary',
        size: 'sm',
        onClick: () => {
          const ids = Array.from(state.selectedIds);
          const rows = state.items.filter((row) => state.selectedIds.has(String(row[rowKey])));
          action.onClick(ids, rows);
        }
      }));
    }

    btnGroup.appendChild(renderButton({
      label: 'Clear',
      variant: 'ghost',
      size: 'sm',
      onClick: clearSelection
    }));

    bulkBar.appendChild(btnGroup);
  }

  function exportCurrentCsv() {
    const header = columns.map((col) => escapeCsvCell(col.label)).join(',');
    const lines = state.items.map((row) => columns.map((col) => {
      const raw = row[col.key];
      const val = typeof col.exportValue === 'function'
        ? col.exportValue(raw, row)
        : col.type === 'date'
          ? formatDate(raw)
          : raw;
      return escapeCsvCell(val);
    }).join(','));

    const csv = [header, ...lines].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = exportFilename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 500);
    showToast({ message: 'CSV exported', variant: 'success' });
  }

  function formatCellValue(col, row) {
    const raw = row[col.key];
    let out;
    if (typeof col.render === 'function') {
      out = col.render(raw, row);
    } else if (col.type === 'money') {
      out = formatMoney(raw);
    } else if (col.type === 'date') {
      out = formatDate(raw);
    } else if (raw === null || raw === undefined || raw === '') {
      return '—';
    } else {
      out = String(raw);
    }

    if (typeof out === 'string' && BADGE_COLUMN_KEYS.has(col.key) && out !== '—') {
      const badge = renderSemanticBadge(out);
      if (badge) return badge;
    }

    return out;
  }

  function renderTable() {
    bodyHost.innerHTML = '';

    if (state.loading) {
      bodyHost.appendChild(renderSkeleton({ variant: 'table', rows: Math.min(state.pageSize, 6) }));
      footer.innerHTML = '';
      return;
    }

    if (state.error) {
      bodyHost.appendChild(renderErrorState({
        title: 'Unable to load records',
        message: state.error,
        onRetry: load
      }));
      footer.innerHTML = '';
      return;
    }

    if (!state.items || state.items.length === 0) {
      bodyHost.appendChild(renderEmptyState({
        title: emptyTitle,
        message: emptyMessage,
        actionLabel: emptyActionLabel,
        onAction: onEmptyAction
      }));
      renderFooter();
      return;
    }

    const wrap = document.createElement('div');
    wrap.className = 'border border-border rounded-xl bg-surface overflow-x-auto max-h-[540px] overflow-y-auto';

    const table = document.createElement('table');
    table.className = 'table';

    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');

    if (selectable) {
      const thCheck = document.createElement('th');
      thCheck.className = 'w-10';
      const allCheckbox = document.createElement('input');
      allCheckbox.type = 'checkbox';
      allCheckbox.className = 'h-4 w-4 accent-[var(--accent)] cursor-pointer';
      allCheckbox.setAttribute('aria-label', 'Select all rows');
      const allSelected = state.items.length > 0 && state.items.every((r) => state.selectedIds.has(String(r[rowKey])));
      allCheckbox.checked = allSelected;
      allCheckbox.addEventListener('change', () => {
        for (const r of state.items) {
          const id = String(r[rowKey]);
          if (allCheckbox.checked) state.selectedIds.add(id);
          else state.selectedIds.delete(id);
        }
        renderTable();
        renderBulkBar();
      });
      thCheck.appendChild(allCheckbox);
      headRow.appendChild(thCheck);
    }

    for (const col of columns) {
      const th = document.createElement('th');
      const isNumeric = col.align === 'right' || col.type === 'money' || col.type === 'number';
      if (isNumeric) th.classList.add('num');

      if (col.sortable) {
        const sortBtn = document.createElement('button');
        sortBtn.type = 'button';
        sortBtn.className = `inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.05em] text-current hover:opacity-80 cursor-pointer ${isNumeric ? 'ml-auto' : ''}`;
        const labelSpan = document.createElement('span');
        labelSpan.textContent = col.label;
        sortBtn.appendChild(labelSpan);

        const iconName = state.sortBy === col.key
          ? (state.sortDir === 'asc' ? 'arrow-up' : 'arrow-down')
          : 'arrow-up-down';
        sortBtn.appendChild(renderIcon(iconName, { size: 13 }));

        sortBtn.addEventListener('click', () => {
          if (state.sortBy === col.key) {
            state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
          } else {
            state.sortBy = col.key;
            state.sortDir = 'asc';
          }
          state.page = 1;
          load();
        });
        th.appendChild(sortBtn);
      } else {
        th.textContent = col.label;
      }

      headRow.appendChild(th);
    }

    const canSeeAction = (act) => !act.permission || typeof can !== 'function' || can(act.permission);
    const permittedRowActions = rowActions.filter(canSeeAction);
    const getVisibleRowItems = (row) => permittedRowActions.filter((act) => !(typeof act.hidden === 'function' && act.hidden(row)));
    const hasRowActions = permittedRowActions.length > 0 && state.items.some((row) => getVisibleRowItems(row).length > 0);
    if (hasRowActions) {
      const thAct = document.createElement('th');
      thAct.className = 'w-[1%] whitespace-nowrap text-right';
      thAct.textContent = 'Actions';
      headRow.appendChild(thAct);
    }

    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');

    for (const row of state.items) {
      const tr = document.createElement('tr');
      const id = String(row[rowKey]);
      if (typeof onRowClick === 'function') {
        tr.classList.add('cursor-pointer');
        tr.addEventListener('click', () => onRowClick(row));
      }

      if (selectable) {
        const tdCheck = document.createElement('td');
        tdCheck.addEventListener('click', (e) => e.stopPropagation());
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.className = 'h-4 w-4 accent-[var(--accent)] cursor-pointer';
        cb.setAttribute('aria-label', `Select row ${id}`);
        cb.checked = state.selectedIds.has(id);
        cb.addEventListener('change', () => {
          if (cb.checked) state.selectedIds.add(id);
          else state.selectedIds.delete(id);
          renderBulkBar();
        });
        tdCheck.appendChild(cb);
        tr.appendChild(tdCheck);
      }

      for (const col of columns) {
        const td = document.createElement('td');
        const isNumeric = col.align === 'right' || col.type === 'money' || col.type === 'number';
        if (isNumeric) td.classList.add('num');
        if (col.type === 'money') td.classList.add('font-semibold');
        if (col.type === 'date') td.classList.add('whitespace-nowrap', 'tabular-nums');

        const rendered = formatCellValue(col, row);
        if (rendered instanceof Node) {
          td.appendChild(rendered);
        } else {
          td.textContent = rendered;
        }
        tr.appendChild(td);
      }

      if (hasRowActions) {
        const tdAct = document.createElement('td');
        tdAct.className = 'text-right whitespace-nowrap';
        tdAct.addEventListener('click', (e) => e.stopPropagation());

        const itemsForRow = getVisibleRowItems(row).map((act) => ({
          label: act.label,
          icon: act.icon,
          danger: act.danger,
          disabled: typeof act.disabled === 'function' ? act.disabled(row) : Boolean(act.disabled),
          permission: act.permission,
          onClick: () => act.onClick(row)
        }));

        if (itemsForRow.length === 1) {
          const single = itemsForRow[0];
          tdAct.appendChild(renderButton({
            label: single.label,
            icon: single.icon || '',
            variant: single.danger ? 'danger' : 'secondary',
            size: 'sm',
            disabled: single.disabled,
            className: 'whitespace-nowrap',
            onClick: () => single.onClick()
          }));
        } else if (itemsForRow.length > 1) {
          tdAct.appendChild(renderDropdownMenu({
            triggerLabel: 'Action',
            triggerIcon: 'chevron-down',
            triggerIconPosition: 'right',
            triggerVariant: 'secondary',
            triggerSize: 'sm',
            triggerAriaLabel: 'Row actions',
            items: itemsForRow,
            can
          }));
        } else {
          const empty = document.createElement('span');
          empty.className = 'text-text-muted text-[12px]';
          empty.textContent = '—';
          tdAct.appendChild(empty);
        }

        tr.appendChild(tdAct);
      }

      tbody.appendChild(tr);
    }

    table.appendChild(tbody);
    wrap.appendChild(table);
    bodyHost.appendChild(wrap);
    renderFooter();
  }

  function renderFooter() {
    footer.innerHTML = '';
    const total = state.total || 0;
    const totalPages = Math.max(1, Math.ceil(total / state.pageSize));
    const start = total === 0 ? 0 : (state.page - 1) * state.pageSize + 1;
    const end = Math.min(total, state.page * state.pageSize);

    const info = document.createElement('span');
    info.className = 'tabular-nums';
    info.textContent = total === 0 ? '0 results' : `Showing ${start}–${end} of ${total}`;
    footer.appendChild(info);

    const pager = document.createElement('div');
    pager.className = 'flex items-center gap-2';

    const prevBtn = renderButton({
      label: 'Previous',
      variant: 'secondary',
      size: 'sm',
      disabled: state.page <= 1 || state.loading,
      onClick: () => {
        if (state.page > 1) {
          state.page -= 1;
          load();
        }
      }
    });

    const pageLabel = document.createElement('span');
    pageLabel.className = 'text-[13px] text-text tabular-nums px-1';
    pageLabel.textContent = `Page ${state.page} of ${totalPages}`;

    const nextBtn = renderButton({
      label: 'Next',
      variant: 'secondary',
      size: 'sm',
      disabled: state.page >= totalPages || state.loading,
      onClick: () => {
        if (state.page < totalPages) {
          state.page += 1;
          load();
        }
      }
    });

    pager.appendChild(prevBtn);
    pager.appendChild(pageLabel);
    pager.appendChild(nextBtn);
    footer.appendChild(pager);
  }

  async function load() {
    const seq = ++requestSeq;
    state.loading = true;
    state.error = null;
    renderTable();

    try {
      const result = await fetchData({
        page: state.page,
        pageSize: state.pageSize,
        search: state.search,
        sortBy: state.sortBy,
        sortDir: state.sortDir,
        filters: { ...state.filters }
      });

      if (seq !== requestSeq) return;
      state.items = result?.items || [];
      state.total = Number(result?.total ?? state.items.length);
      state.page = Number(result?.page ?? state.page);
      state.pageSize = Number(result?.pageSize ?? state.pageSize);
      state.loading = false;
      renderTable();
      renderBulkBar();
    } catch (err) {
      if (seq !== requestSeq) return;
      state.loading = false;
      state.error = err?.message || 'Unable to load records.';
      renderTable();
    }
  }

  function clearSelection() {
    state.selectedIds.clear();
    renderBulkBar();
    renderTable();
  }

  function setFilters(nextFilters = {}) {
    state.filters = { ...nextFilters };
    for (const [key, sel] of filterSelects.entries()) {
      sel.value = state.filters[key] !== undefined ? String(state.filters[key]) : '';
    }
    state.page = 1;
    load();
  }

  load();

  return {
    element: root,
    reload: load,
    getSelected: () => Array.from(state.selectedIds),
    clearSelection,
    setFilters
  };
}
