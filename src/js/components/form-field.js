import { renderIcon } from './icon.js';
import { formatMoney, parseMoney } from '../core/format.js';

function nextId(prefix) {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Wrap any form control with label, optional required mark, hint, and error message.
 * @param {{
 *   id?: string,
 *   label?: string,
 *   required?: boolean,
 *   hint?: string,
 *   error?: string,
 *   control: HTMLElement
 * }} opts
 */
export function renderFormField({
  id = '',
  label = '',
  required = false,
  hint = '',
  error = '',
  control
} = {}) {
  const wrapper = document.createElement('div');
  wrapper.className = 'space-y-1';

  const fieldId = id || control?.id || '';
  if (label) {
    const labelEl = document.createElement('label');
    labelEl.className = 'label';
    if (fieldId) labelEl.htmlFor = fieldId;
    labelEl.textContent = required ? `${label} *` : label;
    wrapper.appendChild(labelEl);
  }

  if (control instanceof Node) {
    wrapper.appendChild(control);
  }

  if (error) {
    const errEl = document.createElement('p');
    errEl.className = 'field-error';
    errEl.setAttribute('role', 'alert');
    errEl.textContent = error;
    wrapper.appendChild(errEl);
  } else if (hint) {
    const hintEl = document.createElement('p');
    hintEl.className = 'field-hint';
    hintEl.textContent = hint;
    wrapper.appendChild(hintEl);
  }

  return wrapper;
}

/**
 * Render a standard text/email/number/password/tel input.
 */
export function renderInput({
  id = nextId('input'),
  name = '',
  type = 'text',
  value = '',
  placeholder = '',
  disabled = false,
  readonly = false,
  error = false,
  attrs = {},
  onInput,
  onChange
} = {}) {
  const input = document.createElement('input');
  input.id = id;
  if (name) input.name = name;
  input.type = type;
  input.value = value ?? '';
  if (placeholder) input.placeholder = placeholder;
  input.disabled = Boolean(disabled);
  input.readOnly = Boolean(readonly);
  input.className = `input ${error ? 'input-error' : ''}`.trim();
  if (error) input.setAttribute('aria-invalid', 'true');

  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) input.setAttribute(k, String(v));
  }
  if (typeof onInput === 'function') {
    input.addEventListener('input', (e) => onInput(e.target.value, e));
  }
  if (typeof onChange === 'function') {
    input.addEventListener('change', (e) => onChange(e.target.value, e));
  }
  return input;
}

/**
 * Render a textarea input.
 */
export function renderTextarea({
  id = nextId('textarea'),
  name = '',
  value = '',
  rows = 3,
  placeholder = '',
  disabled = false,
  error = false,
  onInput,
  onChange
} = {}) {
  const textarea = document.createElement('textarea');
  textarea.id = id;
  if (name) textarea.name = name;
  textarea.rows = rows;
  textarea.value = value ?? '';
  if (placeholder) textarea.placeholder = placeholder;
  textarea.disabled = Boolean(disabled);
  textarea.className = `textarea ${error ? 'input-error' : ''}`.trim();
  if (error) textarea.setAttribute('aria-invalid', 'true');

  if (typeof onInput === 'function') {
    textarea.addEventListener('input', (e) => onInput(e.target.value, e));
  }
  if (typeof onChange === 'function') {
    textarea.addEventListener('change', (e) => onChange(e.target.value, e));
  }
  return textarea;
}

/**
 * Render a date input.
 */
export function renderDateInput({
  id = nextId('date'),
  name = '',
  value = '',
  min = '',
  max = '',
  disabled = false,
  error = false,
  onChange
} = {}) {
  const attrs = {};
  if (min) attrs.min = min;
  if (max) attrs.max = max;
  return renderInput({
    id,
    name,
    type: 'date',
    value,
    disabled,
    error,
    attrs,
    onChange
  });
}

/**
 * Render a Naira money input that formats with thousands separators and stores a numeric value.
 * Returns { element, input, getValue, setValue }.
 */
export function renderMoneyInput({
  id = nextId('money'),
  name = '',
  value = null,
  currency = '₦',
  placeholder = '0',
  disabled = false,
  error = false,
  onChange
} = {}) {
  let numericValue = value !== null && value !== undefined && value !== '' ? parseMoney(value) : null;

  const wrapper = document.createElement('div');
  wrapper.className = 'relative flex items-center';

  const prefix = document.createElement('span');
  prefix.className = 'pointer-events-none absolute left-3 text-[13px] text-text-muted select-none';
  prefix.textContent = currency;
  wrapper.appendChild(prefix);

  const input = document.createElement('input');
  input.id = id;
  if (name) input.name = name;
  input.type = 'text';
  input.inputMode = 'numeric';
  input.placeholder = placeholder;
  input.disabled = Boolean(disabled);
  input.className = `input pl-7 text-right tabular-nums ${error ? 'input-error' : ''}`.trim();
  if (error) input.setAttribute('aria-invalid', 'true');

  const formatDisplay = (num) => {
    if (num === null || num === undefined || !Number.isFinite(num)) return '';
    return formatMoney(num, { currency: '', decimals: 0 });
  };

  input.value = formatDisplay(numericValue);

  input.addEventListener('focus', () => {
    input.value = numericValue !== null && Number.isFinite(numericValue) ? String(numericValue) : '';
  });

  input.addEventListener('input', () => {
    const raw = input.value.replace(/[^0-9.]/g, '');
    if (raw !== input.value) input.value = raw;
    numericValue = parseMoney(raw);
    if (typeof onChange === 'function') onChange(numericValue);
  });

  input.addEventListener('blur', () => {
    numericValue = parseMoney(input.value);
    input.value = formatDisplay(numericValue);
    if (typeof onChange === 'function') onChange(numericValue);
  });

  wrapper.appendChild(input);

  const getValue = () => numericValue;
  const setValue = (nextVal) => {
    numericValue = nextVal !== null && nextVal !== undefined && nextVal !== '' ? parseMoney(nextVal) : null;
    input.value = document.activeElement === input
      ? (numericValue !== null ? String(numericValue) : '')
      : formatDisplay(numericValue);
  };

  wrapper.getValue = getValue;
  wrapper.setValue = setValue;

  return { element: wrapper, input, getValue, setValue };
}

/**
 * Render a native select element.
 * @param {{ options: Array<{ value: string|number, label: string, disabled?: boolean }> }} opts
 */
export function renderSelect({
  id = nextId('select'),
  name = '',
  options = [],
  value = '',
  placeholder = '',
  disabled = false,
  error = false,
  onChange
} = {}) {
  const select = document.createElement('select');
  select.id = id;
  if (name) select.name = name;
  select.disabled = Boolean(disabled);
  select.className = `select ${error ? 'input-error' : ''}`.trim();
  if (error) select.setAttribute('aria-invalid', 'true');

  if (placeholder) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = placeholder;
    select.appendChild(opt);
  }

  for (const item of options) {
    const opt = document.createElement('option');
    opt.value = String(item.value);
    opt.textContent = item.label;
    if (item.disabled) opt.disabled = true;
    if (String(item.value) === String(value)) opt.selected = true;
    select.appendChild(opt);
  }

  if (typeof onChange === 'function') {
    select.addEventListener('change', (e) => onChange(e.target.value, e));
  }

  return select;
}

/**
 * Render a keyboard-accessible searchable select combobox.
 * Returns { element, getValue, setValue }.
 */
export function renderSearchableSelect({
  id = nextId('search-select'),
  name = '',
  options = [],
  value = '',
  placeholder = 'Select an option',
  searchPlaceholder = 'Search...',
  disabled = false,
  error = false,
  onChange
} = {}) {
  let currentValue = value !== undefined && value !== null ? String(value) : '';
  let isOpen = false;
  let activeIndex = -1;
  let filtered = [...options];

  const container = document.createElement('div');
  container.className = 'relative';

  const hidden = document.createElement('input');
  hidden.type = 'hidden';
  if (name) hidden.name = name;
  hidden.value = currentValue;
  container.appendChild(hidden);

  const trigger = document.createElement('button');
  trigger.id = id;
  trigger.type = 'button';
  trigger.disabled = Boolean(disabled);
  trigger.className = `select flex items-center justify-between gap-2 text-left ${error ? 'input-error' : ''}`.trim();
  trigger.setAttribute('role', 'combobox');
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');

  const triggerText = document.createElement('span');
  triggerText.className = 'truncate';
  trigger.appendChild(triggerText);
  trigger.appendChild(renderIcon('chevron-down', { size: 14, className: 'text-text-muted' }));
  container.appendChild(trigger);

  const panel = document.createElement('div');
  panel.className = 'popover hidden absolute left-0 right-0 mt-1 z-30 p-2 space-y-1';

  const searchInput = document.createElement('input');
  searchInput.type = 'text';
  searchInput.className = 'input h-8 text-[13px]';
  searchInput.placeholder = searchPlaceholder;
  searchInput.setAttribute('aria-label', 'Filter options');
  panel.appendChild(searchInput);

  const listbox = document.createElement('ul');
  listbox.className = 'max-h-48 overflow-y-auto divide-y divide-border';
  listbox.setAttribute('role', 'listbox');
  panel.appendChild(listbox);

  container.appendChild(panel);

  const updateTriggerText = () => {
    const match = options.find((opt) => String(opt.value) === currentValue);
    if (match) {
      triggerText.textContent = match.label;
      triggerText.className = 'truncate text-text';
    } else {
      triggerText.textContent = placeholder;
      triggerText.className = 'truncate text-text-muted';
    }
  };

  const closePanel = ({ restoreFocus = false } = {}) => {
    if (!isOpen) return;
    isOpen = false;
    panel.classList.add('hidden');
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger.focus();
  };

  const selectOption = (opt) => {
    currentValue = String(opt.value);
    hidden.value = currentValue;
    updateTriggerText();
    closePanel({ restoreFocus: true });
    if (typeof onChange === 'function') onChange(currentValue, opt);
  };

  const renderList = () => {
    const query = searchInput.value.trim().toLowerCase();
    filtered = options.filter((opt) => opt.label.toLowerCase().includes(query));
    listbox.innerHTML = '';

    if (filtered.length === 0) {
      const emptyLi = document.createElement('li');
      emptyLi.className = 'px-2 py-2 text-[13px] text-text-muted text-center';
      emptyLi.textContent = 'No matching options';
      listbox.appendChild(emptyLi);
      activeIndex = -1;
      return;
    }

    if (activeIndex >= filtered.length) activeIndex = 0;

    filtered.forEach((opt, idx) => {
      const li = document.createElement('li');
      li.setAttribute('role', 'option');
      const isSelected = String(opt.value) === currentValue;
      li.setAttribute('aria-selected', String(isSelected));
      li.className = [
        'px-2.5 py-2 text-[13px] cursor-pointer flex items-center justify-between gap-2 rounded-[var(--radius)]',
        idx === activeIndex ? 'bg-surface-muted' : 'hover:bg-surface-muted',
        isSelected ? 'font-medium text-accent' : 'text-text'
      ].join(' ');

      const labelSpan = document.createElement('span');
      labelSpan.className = 'truncate';
      labelSpan.textContent = opt.label;
      li.appendChild(labelSpan);

      if (isSelected) {
        li.appendChild(renderIcon('check', { size: 14, className: 'text-accent' }));
      }

      li.addEventListener('click', () => selectOption(opt));
      listbox.appendChild(li);
    });
  };

  const openPanel = () => {
    if (disabled || isOpen) return;
    isOpen = true;
    searchInput.value = '';
    activeIndex = Math.max(0, options.findIndex((opt) => String(opt.value) === currentValue));
    renderList();
    panel.classList.remove('hidden');
    trigger.setAttribute('aria-expanded', 'true');
    searchInput.focus();
  };

  trigger.addEventListener('click', () => {
    if (isOpen) closePanel();
    else openPanel();
  });

  trigger.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openPanel();
    }
  });

  searchInput.addEventListener('input', () => {
    activeIndex = 0;
    renderList();
  });

  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closePanel({ restoreFocus: true });
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filtered.length > 0) {
        activeIndex = (activeIndex + 1) % filtered.length;
        renderList();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filtered.length > 0) {
        activeIndex = (activeIndex - 1 + filtered.length) % filtered.length;
        renderList();
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (activeIndex >= 0 && filtered[activeIndex]) {
        selectOption(filtered[activeIndex]);
      }
    }
  });

  document.addEventListener('click', (e) => {
    if (isOpen && !container.contains(e.target)) {
      closePanel();
    }
  });

  updateTriggerText();

  const getValue = () => currentValue;
  const setValue = (nextVal) => {
    currentValue = nextVal !== undefined && nextVal !== null ? String(nextVal) : '';
    hidden.value = currentValue;
    updateTriggerText();
  };

  container.getValue = getValue;
  container.setValue = setValue;

  return { element: container, getValue, setValue };
}

/**
 * Render a checkbox control with label and optional hint.
 */
export function renderCheckbox({
  id = nextId('checkbox'),
  name = '',
  label = '',
  checked = false,
  disabled = false,
  hint = '',
  onChange
} = {}) {
  const wrapper = document.createElement('label');
  wrapper.htmlFor = id;
  wrapper.className = `inline-flex items-start gap-2.5 ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`;

  const input = document.createElement('input');
  input.id = id;
  if (name) input.name = name;
  input.type = 'checkbox';
  input.checked = Boolean(checked);
  input.disabled = Boolean(disabled);
  input.className = 'mt-0.5 h-4 w-4 rounded-[var(--radius)] border border-border accent-[var(--accent)] cursor-pointer';

  if (typeof onChange === 'function') {
    input.addEventListener('change', (e) => onChange(e.target.checked, e));
  }

  wrapper.appendChild(input);

  const textWrap = document.createElement('span');
  textWrap.className = 'space-y-0.5';
  const titleSpan = document.createElement('span');
  titleSpan.className = 'block text-[14px] text-text leading-snug';
  titleSpan.textContent = label;
  textWrap.appendChild(titleSpan);

  if (hint) {
    const hintSpan = document.createElement('span');
    hintSpan.className = 'block text-[12px] text-text-muted';
    hintSpan.textContent = hint;
    textWrap.appendChild(hintSpan);
  }

  wrapper.appendChild(textWrap);
  return wrapper;
}

/**
 * Render a radio button group.
 */
export function renderRadioGroup({
  name = nextId('radio'),
  label = '',
  options = [],
  value = '',
  disabled = false,
  error = '',
  inline = false,
  onChange
} = {}) {
  const fieldset = document.createElement('fieldset');
  fieldset.className = 'space-y-2';
  fieldset.disabled = Boolean(disabled);

  if (label) {
    const legend = document.createElement('legend');
    legend.className = 'label';
    legend.textContent = label;
    fieldset.appendChild(legend);
  }

  const group = document.createElement('div');
  group.className = inline ? 'flex flex-wrap gap-4' : 'space-y-2';

  for (const opt of options) {
    const optId = nextId('radio-opt');
    const row = document.createElement('label');
    row.htmlFor = optId;
    row.className = `inline-flex items-center gap-2 text-[14px] text-text ${disabled || opt.disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`;

    const input = document.createElement('input');
    input.id = optId;
    input.type = 'radio';
    input.name = name;
    input.value = String(opt.value);
    input.checked = String(opt.value) === String(value);
    input.disabled = Boolean(disabled || opt.disabled);
    input.className = 'h-4 w-4 accent-[var(--accent)] cursor-pointer';

    if (typeof onChange === 'function') {
      input.addEventListener('change', () => {
        if (input.checked) onChange(opt.value, opt);
      });
    }

    const span = document.createElement('span');
    span.textContent = opt.label;
    row.appendChild(input);
    row.appendChild(span);
    group.appendChild(row);
  }

  fieldset.appendChild(group);

  if (error) {
    const errEl = document.createElement('p');
    errEl.className = 'field-error';
    errEl.setAttribute('role', 'alert');
    errEl.textContent = error;
    fieldset.appendChild(errEl);
  }

  return fieldset;
}

/**
 * Render a keyboard-accessible boolean switch (4px radius, no pills).
 */
export function renderSwitch({
  id = nextId('switch'),
  name = '',
  label = '',
  checked = false,
  disabled = false,
  hint = '',
  onChange
} = {}) {
  let state = Boolean(checked);

  const row = document.createElement('div');
  row.className = 'flex items-start justify-between gap-3';

  const textWrap = document.createElement('div');
  textWrap.className = 'space-y-0.5';

  if (label) {
    const labelEl = document.createElement('label');
    labelEl.htmlFor = id;
    labelEl.className = `block text-[14px] font-medium text-text ${disabled ? 'opacity-50' : 'cursor-pointer'}`;
    labelEl.textContent = label;
    textWrap.appendChild(labelEl);
  }
  if (hint) {
    const hintEl = document.createElement('p');
    hintEl.className = 'text-[12px] text-text-muted';
    hintEl.textContent = hint;
    textWrap.appendChild(hintEl);
  }
  row.appendChild(textWrap);

  const btn = document.createElement('button');
  btn.id = id;
  if (name) btn.name = name;
  btn.type = 'button';
  btn.role = 'switch';
  btn.disabled = Boolean(disabled);
  btn.className = 'switch-track mt-0.5';
  btn.setAttribute('aria-checked', String(state));

  const thumb = document.createElement('span');
  thumb.className = 'switch-thumb';
  btn.appendChild(thumb);

  btn.addEventListener('click', () => {
    if (disabled) return;
    state = !state;
    btn.setAttribute('aria-checked', String(state));
    if (typeof onChange === 'function') onChange(state);
  });

  row.appendChild(btn);
  row.getValue = () => state;
  row.setValue = (nextState) => {
    state = Boolean(nextState);
    btn.setAttribute('aria-checked', String(state));
  };

  return row;
}

/**
 * Render a file/photo input with image thumbnail preview and clear control.
 */
export function renderFileInput({
  id = nextId('file'),
  name = '',
  accept = 'image/*',
  label = 'Choose file',
  helper = 'PNG or JPG up to 2MB',
  previewUrl = '',
  disabled = false,
  error = false,
  onChange
} = {}) {
  let currentFile = null;
  let currentPreview = previewUrl || '';

  const wrapper = document.createElement('div');
  wrapper.className = `border rounded-[var(--radius)] p-3 bg-surface space-y-2 ${error ? 'border-danger' : 'border-border'}`;

  const input = document.createElement('input');
  input.id = id;
  if (name) input.name = name;
  input.type = 'file';
  input.accept = accept;
  input.disabled = Boolean(disabled);
  input.className = 'sr-only';

  const topRow = document.createElement('div');
  topRow.className = 'flex items-center justify-between gap-3';

  const triggerLabel = document.createElement('label');
  triggerLabel.htmlFor = id;
  triggerLabel.className = `btn btn-secondary btn-sm ${disabled ? 'opacity-50 pointer-events-none' : ''}`.trim();
  triggerLabel.appendChild(renderIcon('upload', { size: 14 }));
  const btnText = document.createElement('span');
  btnText.textContent = label;
  triggerLabel.appendChild(btnText);

  const meta = document.createElement('span');
  meta.className = 'text-[12px] text-text-muted truncate flex-1';
  meta.textContent = helper;

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'btn btn-ghost btn-sm hidden';
  clearBtn.textContent = 'Remove';

  topRow.appendChild(triggerLabel);
  topRow.appendChild(meta);
  topRow.appendChild(clearBtn);

  const previewBox = document.createElement('div');
  previewBox.className = 'hidden items-center gap-3 pt-2 border-t border-border';

  const img = document.createElement('img');
  img.alt = 'File preview';
  img.className = 'w-14 h-14 object-cover border border-border rounded-[var(--radius)] bg-surface-muted shrink-0';

  const fileDetails = document.createElement('div');
  fileDetails.className = 'text-[12px] text-text-muted truncate';
  previewBox.appendChild(img);
  previewBox.appendChild(fileDetails);

  const syncPreview = () => {
    if (currentPreview) {
      img.src = currentPreview;
      previewBox.classList.remove('hidden');
      previewBox.classList.add('flex');
      clearBtn.classList.remove('hidden');
    } else {
      img.removeAttribute('src');
      previewBox.classList.add('hidden');
      previewBox.classList.remove('flex');
      clearBtn.classList.add('hidden');
    }
  };

  input.addEventListener('change', () => {
    const file = input.files?.[0] || null;
    currentFile = file;
    if (!file) {
      currentPreview = '';
      meta.textContent = helper;
      fileDetails.textContent = '';
      syncPreview();
      if (typeof onChange === 'function') onChange(null, '');
      return;
    }

    const sizeKb = Math.max(1, Math.round(file.size / 1024));
    meta.textContent = file.name;
    fileDetails.textContent = `${file.name} (${sizeKb} KB)`;

    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => {
        currentPreview = String(reader.result || '');
        syncPreview();
        if (typeof onChange === 'function') onChange(file, currentPreview);
      };
      reader.readAsDataURL(file);
    } else {
      currentPreview = '';
      syncPreview();
      if (typeof onChange === 'function') onChange(file, '');
    }
  });

  clearBtn.addEventListener('click', () => {
    input.value = '';
    currentFile = null;
    currentPreview = '';
    meta.textContent = helper;
    fileDetails.textContent = '';
    syncPreview();
    if (typeof onChange === 'function') onChange(null, '');
  });

  if (currentPreview) {
    fileDetails.textContent = 'Existing photo';
    syncPreview();
  }

  wrapper.appendChild(input);
  wrapper.appendChild(topRow);
  wrapper.appendChild(previewBox);
  wrapper.getFile = () => currentFile;

  return wrapper;
}
