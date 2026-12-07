import {
  renderButton,
  renderFileInput,
  renderFormField,
  renderInput
} from '../../components/index.js';
import { darkenHex, renderBrandMark } from '../../core/branding.js';
import { can } from '../../core/rbac.js';
import { toast } from '../../core/ui.js';
import { settingsService } from '../../services/index.js';
import { renderSettingsHeader } from './shared.js';

const ACCENT_PRESETS = [
  { label: 'Forest Green', hex: '#14532D' },
  { label: 'Navy Slate', hex: '#1E3A5F' },
  { label: 'Deep Teal', hex: '#134E4A' },
  { label: 'Charcoal', hex: '#18181B' }
];

export async function renderBrandingSettings({ session }) {
  const canEdit = can('settings.branding.edit', session);
  const group = await settingsService.getGroupWithMeta('branding');
  const val = group.value;

  const draft = {
    companyName: val.companyName,
    logoUrl: val.logoUrl || '',
    accentColor: val.accentColor,
    accentContrast: val.accentContrast || '#FFFFFF',
    receiptFooter: val.receiptFooter || ''
  };

  const card = document.createElement('section');
  card.className = 'card space-y-5';

  const header = renderSettingsHeader({
    title: 'Branding',
    description: 'Company display mark, uploaded logo and single accent colour applied across Admin, Agent and Customer apps.',
    meta: group,
    canEdit
  });
  card.appendChild(header.element);

  const grid = document.createElement('div');
  grid.className = 'grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-6 items-start';

  // Left: Form controls
  const form = document.createElement('form');
  form.className = 'space-y-4';

  const brandNameInput = renderInput({
    value: draft.companyName,
    disabled: !canEdit,
    onInput: (v) => {
      draft.companyName = v;
      updatePreview();
    }
  });

  const fileControl = renderFileInput({
    accept: 'image/png,image/jpeg,image/webp,image/svg+xml',
    label: 'Upload logo',
    helper: 'PNG, JPG or SVG up to 500 KB',
    previewUrl: draft.logoUrl,
    disabled: !canEdit,
    onChange: (file, dataUrl) => {
      if (file && file.size > 500 * 1024) {
        toast.error('Logo image must be 500 KB or smaller.');
        return;
      }
      draft.logoUrl = dataUrl || '';
      updatePreview();
    }
  });

  // Single accent colour picker (native color + hex text + swatches)
  const colorControlWrap = document.createElement('div');
  colorControlWrap.className = 'space-y-2';

  const colorInputRow = document.createElement('div');
  colorInputRow.className = 'flex items-center gap-2';

  const colorPicker = document.createElement('input');
  colorPicker.type = 'color';
  colorPicker.setAttribute('aria-label', 'Accent colour picker');
  colorPicker.value = /^#[0-9a-fA-F]{6}$/.test(draft.accentColor) ? draft.accentColor : '#14532D';
  colorPicker.disabled = !canEdit;
  colorPicker.className = 'h-9 w-12 p-0.5 border border-border rounded-[var(--radius)] bg-surface cursor-pointer shrink-0';

  const hexInput = renderInput({
    value: draft.accentColor,
    placeholder: '#14532D',
    disabled: !canEdit,
    attrs: { 'aria-label': 'Accent hex colour' }
  });
  hexInput.classList.add('max-w-[140px]', 'font-mono', 'text-[13px]');

  colorPicker.addEventListener('input', () => {
    draft.accentColor = colorPicker.value.toUpperCase();
    hexInput.value = draft.accentColor;
    updatePreview();
  });

  hexInput.addEventListener('input', () => {
    const clean = hexInput.value.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(clean)) {
      draft.accentColor = clean.toUpperCase();
      colorPicker.value = draft.accentColor;
      updatePreview();
    }
  });

  colorInputRow.append(colorPicker, hexInput);
  colorControlWrap.appendChild(colorInputRow);

  if (canEdit) {
    const presetsRow = document.createElement('div');
    presetsRow.className = 'flex flex-wrap gap-2';
    for (const preset of ACCENT_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'inline-flex items-center gap-1.5 px-2 py-1 text-[12px] border border-border rounded-[var(--radius)] hover:bg-surface-muted cursor-pointer';
      btn.innerHTML = `<span class="w-3 h-3 rounded-[var(--radius)] border border-border inline-block" style="background:${preset.hex}"></span><span>${preset.label}</span>`;
      btn.addEventListener('click', () => {
        draft.accentColor = preset.hex;
        colorPicker.value = preset.hex;
        hexInput.value = preset.hex;
        updatePreview();
      });
      presetsRow.appendChild(btn);
    }
    colorControlWrap.appendChild(presetsRow);
  }

  form.appendChild(renderFormField({ label: 'Brand display name', required: true, control: brandNameInput }));
  form.appendChild(renderFormField({ label: 'Company logo', control: fileControl }));
  form.appendChild(renderFormField({ label: 'Accent colour (one colour across all surfaces)', required: true, control: colorControlWrap }));

  const errBox = document.createElement('p');
  errBox.className = 'field-error hidden';
  form.appendChild(errBox);

  if (canEdit) {
    const actions = document.createElement('div');
    actions.className = 'pt-2 border-t border-border flex justify-end';
    const saveBtn = renderButton({
      label: 'Save branding',
      variant: 'primary',
      size: 'sm',
      type: 'submit'
    });
    actions.appendChild(saveBtn);
    form.appendChild(actions);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errBox.classList.add('hidden');
      const hex = hexInput.value.trim().toUpperCase();
      if (!draft.companyName.trim() || !/^#[0-9A-F]{6}$/.test(hex)) {
        errBox.textContent = 'Brand name and a valid 6-digit hex colour (e.g. #14532D) are required.';
        errBox.classList.remove('hidden');
        return;
      }

      saveBtn.disabled = true;
      try {
        await settingsService.updateGroup('branding', {
          ...val,
          companyName: draft.companyName.trim(),
          logoUrl: draft.logoUrl,
          accentColor: hex,
          accentHover: darkenHex(hex),
          accentContrast: draft.accentContrast
        });
        const refreshed = await settingsService.getGroupWithMeta('branding');
        header.updateMeta(refreshed);
        toast.success('Branding saved and applied');
      } catch (err) {
        errBox.textContent = err?.message || 'Unable to save branding.';
        errBox.classList.remove('hidden');
      } finally {
        saveBtn.disabled = false;
      }
    });
  }

  // Right: Live preview panel
  const previewCard = document.createElement('div');
  previewCard.className = 'border border-border rounded-[var(--radius)] p-4 bg-bg space-y-4';

  function updatePreview() {
    const hex = /^#[0-9a-fA-F]{6}$/.test(draft.accentColor) ? draft.accentColor : '#14532D';
    previewCard.style.setProperty('--accent', hex);
    previewCard.style.setProperty('--accent-hover', darkenHex(hex));

    previewCard.innerHTML = '';
    const title = document.createElement('div');
    title.className = 'text-[11px] font-medium uppercase tracking-wide text-text-muted';
    title.textContent = 'Live preview';

    const brandHost = document.createElement('div');
    brandHost.className = 'p-3 bg-surface border border-border rounded-[var(--radius)]';
    brandHost.appendChild(renderBrandMark({
      companyName: draft.companyName || 'Brand',
      logoUrl: draft.logoUrl
    }));

    const navMock = document.createElement('div');
    navMock.className = 'p-2 bg-surface border border-border rounded-[var(--radius)] space-y-1 text-[13px]';
    navMock.innerHTML = `
      <div class="px-2.5 py-1.5 rounded-[var(--radius)] border-l-2 border-accent bg-surface-muted text-accent font-medium">Active menu item</div>
      <div class="px-2.5 py-1.5 rounded-[var(--radius)] text-text-muted">Inactive menu item</div>
    `;

    const controlsMock = document.createElement('div');
    controlsMock.className = 'p-3 bg-surface border border-border rounded-[var(--radius)] space-y-3';
    const sampleBtn = renderButton({ label: 'Primary action', variant: 'primary', size: 'sm' });
    const progress = document.createElement('div');
    progress.className = 'space-y-1';
    progress.innerHTML = `
      <div class="flex justify-between text-[12px] text-text-muted"><span>Daily target</span><span class="tabular-nums text-text">72%</span></div>
      <div class="progress-track"><div class="progress-fill" style="width:72%"></div></div>
    `;
    controlsMock.append(sampleBtn, progress);

    previewCard.append(title, brandHost, navMock, controlsMock);
  }

  updatePreview();
  grid.append(form, previewCard);
  card.appendChild(grid);
  return card;
}
