import { renderIcon } from './icon.js';

/**
 * Render a step progress indicator (4px radius square markers, neutral + accent only).
 * @param {{
 *   steps: Array<{ id?: string, label: string, description?: string }>,
 *   currentIndex?: number,
 *   onStepClick?: (index: number) => void
 * }} opts
 */
export function renderStepper({ steps = [], currentIndex = 0, onStepClick } = {}) {
  const nav = document.createElement('nav');
  nav.setAttribute('aria-label', 'Progress steps');

  const list = document.createElement('ol');
  list.className = 'flex flex-wrap items-center gap-3';

  steps.forEach((step, idx) => {
    const isCompleted = idx < currentIndex;
    const isCurrent = idx === currentIndex;

    const li = document.createElement('li');
    li.className = 'flex items-center gap-2';

    const canClick = typeof onStepClick === 'function' && idx <= currentIndex;
    const inner = document.createElement(canClick ? 'button' : 'div');
    if (canClick) {
      inner.type = 'button';
      inner.className = 'inline-flex items-center gap-2 text-left cursor-pointer';
      inner.addEventListener('click', () => onStepClick(idx));
    } else {
      inner.className = 'inline-flex items-center gap-2';
    }

    if (isCurrent) {
      inner.setAttribute('aria-current', 'step');
    }

    const box = document.createElement('span');
    box.className = [
      'w-6 h-6 rounded-[var(--radius)] border inline-flex items-center justify-center text-[12px] font-medium shrink-0',
      isCurrent
        ? 'bg-accent text-accent-contrast border-accent'
        : isCompleted
          ? 'bg-surface-muted text-text border-border-strong'
          : 'bg-surface text-text-muted border-border'
    ].join(' ');

    if (isCompleted) {
      box.appendChild(renderIcon('check', { size: 13 }));
    } else {
      box.textContent = String(idx + 1);
    }

    const labelWrap = document.createElement('span');
    const title = document.createElement('span');
    title.className = `block text-[13px] ${isCurrent ? 'font-medium text-text' : 'text-text-muted'}`;
    title.textContent = step.label;
    labelWrap.appendChild(title);

    if (step.description) {
      const desc = document.createElement('span');
      desc.className = 'block text-[12px] text-text-muted';
      desc.textContent = step.description;
      labelWrap.appendChild(desc);
    }

    inner.appendChild(box);
    inner.appendChild(labelWrap);
    li.appendChild(inner);

    if (idx < steps.length - 1) {
      const divider = document.createElement('span');
      divider.className = 'w-6 h-px bg-border hidden sm:inline-block';
      divider.setAttribute('aria-hidden', 'true');
      li.appendChild(divider);
    }

    list.appendChild(li);
  });

  nav.appendChild(list);
  return nav;
}
