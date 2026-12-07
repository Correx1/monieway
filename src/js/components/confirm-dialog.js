import { openModal } from './modal.js';
import { renderButton } from './button.js';

/**
 * Open a confirmation modal and resolve true if confirmed, false if cancelled.
 * @param {{
 *   title: string,
 *   message: string,
 *   confirmLabel?: string,
 *   cancelLabel?: string,
 *   danger?: boolean
 * }} opts
 * @returns {Promise<boolean>}
 */
export function confirmDialog({
  title = 'Confirm action',
  message = '',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false
} = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const settle = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    const body = document.createElement('p');
    body.className = 'text-[14px] text-text leading-relaxed';
    body.textContent = message;

    const cancelBtn = renderButton({
      label: cancelLabel,
      variant: 'secondary',
      onClick: () => {
        settle(false);
        modal.close();
      }
    });

    const confirmBtn = renderButton({
      label: confirmLabel,
      variant: danger ? 'danger' : 'primary',
      onClick: () => {
        settle(true);
        modal.close();
      }
    });

    const modal = openModal({
      title,
      size: 'sm',
      content: body,
      footer: [cancelBtn, confirmBtn],
      onClose: () => settle(false)
    });
  });
}
