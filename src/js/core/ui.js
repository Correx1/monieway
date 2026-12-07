import { renderIcon } from '../components/icon.js';
import { showToast } from '../components/toast.js';
import { openModal } from '../components/modal.js';
import { openDrawer } from '../components/drawer.js';
import { confirmDialog } from '../components/confirm-dialog.js';

export { renderIcon, openModal, openDrawer, confirmDialog };

/**
 * Show a semantic toast notification (`toast(msg)` defaults to success).
 */
export function toast(message, opts = {}) {
  return showToast({ message, variant: 'success', ...opts });
}

toast.success = function toastSuccess(message, opts = {}) {
  return showToast({ message, variant: 'success', ...opts });
};

toast.error = function toastError(message, opts = {}) {
  return showToast({ message, variant: 'error', ...opts });
};

toast.warning = function toastWarning(message, opts = {}) {
  return showToast({ message, variant: 'warning', ...opts });
};

toast.info = function toastInfo(message, opts = {}) {
  return showToast({ message, variant: 'info', ...opts });
};

/**
 * Replace an element's children cleanly.
 */
export function setContent(container, nodeOrHtml) {
  if (!container) return;
  if (typeof nodeOrHtml === 'string') {
    container.innerHTML = nodeOrHtml;
  } else {
    container.replaceChildren(nodeOrHtml);
  }
}
