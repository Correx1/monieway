import { renderButton } from './button.js';

/**
 * Render a restrained empty state (one sentence + optional single action button).
 * @param {{ title?: string, message: string, actionLabel?: string, onAction?: () => void }} opts
 */
export function renderEmptyState({
  title = '',
  message = 'No records found.',
  actionLabel = '',
  onAction
} = {}) {
  const box = document.createElement('div');
  box.className = 'empty space-y-3';

  if (title) {
    const heading = document.createElement('div');
    heading.className = 'text-[14px] font-medium text-text';
    heading.textContent = title;
    box.appendChild(heading);
  }

  const text = document.createElement('p');
  text.className = 'text-[14px] text-text-muted max-w-md mx-auto';
  text.textContent = message;
  box.appendChild(text);

  if (actionLabel && typeof onAction === 'function') {
    const btnWrap = document.createElement('div');
    btnWrap.appendChild(renderButton({
      label: actionLabel,
      variant: 'secondary',
      size: 'sm',
      onClick: onAction
    }));
    box.appendChild(btnWrap);
  }

  return box;
}

/**
 * Render a loading skeleton placeholder.
 * @param {{ variant?: 'table'|'card'|'lines', rows?: number }} opts
 */
export function renderSkeleton({ variant = 'lines', rows = 5 } = {}) {
  const wrap = document.createElement('div');
  wrap.setAttribute('aria-busy', 'true');
  wrap.setAttribute('aria-label', 'Loading');

  if (variant === 'card') {
    wrap.className = 'grid grid-cols-1 sm:grid-cols-3 gap-4';
    for (let i = 0; i < 3; i += 1) {
      const card = document.createElement('div');
      card.className = 'card space-y-3';
      card.innerHTML = `
        <div class="skeleton h-3 w-24"></div>
        <div class="skeleton h-7 w-32"></div>
        <div class="skeleton h-3 w-20"></div>
      `;
      wrap.appendChild(card);
    }
    return wrap;
  }

  if (variant === 'table') {
    wrap.className = 'border border-border rounded-[var(--radius)] bg-surface overflow-hidden';
    const head = document.createElement('div');
    head.className = 'h-[42px] bg-surface-muted border-b border-border px-3 flex items-center gap-4';
    head.innerHTML = `
      <div class="skeleton h-3 w-24"></div>
      <div class="skeleton h-3 w-32"></div>
      <div class="skeleton h-3 w-20 ml-auto"></div>
    `;
    wrap.appendChild(head);

    for (let i = 0; i < rows; i += 1) {
      const row = document.createElement('div');
      row.className = 'h-[42px] border-b last:border-b-0 border-border px-3 flex items-center gap-4';
      row.innerHTML = `
        <div class="skeleton h-3 w-28"></div>
        <div class="skeleton h-3 w-40"></div>
        <div class="skeleton h-3 w-16 ml-auto"></div>
      `;
      wrap.appendChild(row);
    }
    return wrap;
  }

  wrap.className = 'card space-y-2.5';
  for (let i = 0; i < rows; i += 1) {
    const line = document.createElement('div');
    line.className = `skeleton h-3.5 ${i === rows - 1 ? 'w-2/3' : 'w-full'}`;
    wrap.appendChild(line);
  }
  return wrap;
}

/**
 * Render an error state with optional retry button.
 * @param {{ title?: string, message?: string, retryLabel?: string, onRetry?: () => void }} opts
 */
export function renderErrorState({
  title = 'Unable to load data',
  message = 'An error occurred while loading this view.',
  retryLabel = 'Retry',
  onRetry
} = {}) {
  const box = document.createElement('div');
  box.className = 'card border-danger text-center py-8 px-5 space-y-3';
  box.setAttribute('role', 'alert');

  const heading = document.createElement('div');
  heading.className = 'text-[14px] font-medium text-danger';
  heading.textContent = title;
  box.appendChild(heading);

  const text = document.createElement('p');
  text.className = 'text-[13px] text-text-muted max-w-md mx-auto';
  text.textContent = message;
  box.appendChild(text);

  if (typeof onRetry === 'function') {
    const btnWrap = document.createElement('div');
    btnWrap.appendChild(renderButton({
      label: retryLabel,
      variant: 'secondary',
      size: 'sm',
      onClick: onRetry
    }));
    box.appendChild(btnWrap);
  }

  return box;
}
