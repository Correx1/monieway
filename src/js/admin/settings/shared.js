import { escapeHtml, formatDateTime } from '../../core/format.js';

/**
 * Render consistent Settings group card header with "Last changed by / when" metadata.
 */
export function renderSettingsHeader({ title, description = '', meta = null, canEdit = true }) {
  const header = document.createElement('div');
  header.className = 'pb-4 border-b border-border space-y-1.5';

  const topRow = document.createElement('div');
  topRow.className = 'flex flex-wrap items-baseline justify-between gap-2';

  const h2 = document.createElement('h2');
  h2.className = 'section-title';
  h2.textContent = title;
  topRow.appendChild(h2);

  const metaEl = document.createElement('span');
  metaEl.className = 'text-[12px] text-text-muted';
  const setMetaText = (m) => {
    if (m?.updatedAt || m?.updatedBy) {
      const who = m.updatedBy || 'System';
      const when = m.updatedAt ? formatDateTime(m.updatedAt) : '—';
      metaEl.textContent = `Last changed by ${who} on ${when}`;
    } else {
      metaEl.textContent = 'Not modified since initial setup';
    }
  };
  setMetaText(meta);
  topRow.appendChild(metaEl);

  header.appendChild(topRow);

  if (description) {
    const desc = document.createElement('p');
    desc.className = 'text-[13px] text-text-muted';
    desc.textContent = description;
    header.appendChild(desc);
  }

  if (!canEdit) {
    const ro = document.createElement('p');
    ro.className = 'text-[12px] text-text-muted pt-1';
    ro.innerHTML = `<span class="font-medium text-text">Read-only access:</span> Your role permits viewing this section but not saving changes.`;
    header.appendChild(ro);
  }

  return {
    element: header,
    updateMeta: setMetaText
  };
}

/**
 * Clean placeholder renderer for settings groups wired in subsequent phases.
 */
export function renderStubSection({ title, description, settingsKey, meta }) {
  const card = document.createElement('section');
  card.className = 'card space-y-4';
  const header = renderSettingsHeader({ title, description, meta, canEdit: true });
  card.appendChild(header.element);

  const note = document.createElement('div');
  note.className = 'border border-border rounded-[var(--radius)] p-4 bg-surface-muted text-[13px] text-text-muted space-y-1';
  note.innerHTML = `
    <div class="font-medium text-text">Active configuration stored in <code class="text-[12px]">${escapeHtml(settingsKey)}</code></div>
    <p>Current rules from this group are live across calculations and operations. The interactive editor for this section will mount directly in this slot.</p>
  `;
  card.appendChild(note);
  return card;
}
