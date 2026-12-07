import QRCode from 'qrcode';
import { renderButton } from './button.js';

/**
 * Render a QR code block inside a restrained bordered card.
 * @param {{
 *   value: string,
 *   label?: string,
 *   sublabel?: string,
 *   size?: number,
 *   showDownload?: boolean
 * }} opts
 */
export function renderQrBlock({
  value = '',
  label = '',
  sublabel = '',
  size = 160,
  showDownload = false
} = {}) {
  const card = document.createElement('div');
  card.className = 'inline-flex flex-col items-center gap-2 p-4 bg-surface border border-border rounded-[var(--radius)]';

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  canvas.className = 'block border border-border rounded-[var(--radius)] bg-surface';
  card.appendChild(canvas);

  if (value) {
    QRCode.toCanvas(canvas, String(value), {
      width: size,
      margin: 2,
      color: {
        dark: '#171717',
        light: '#FFFFFF'
      }
    }).catch((err) => {
      console.error('[qr] failed to generate QR:', err);
    });
  }

  if (label) {
    const title = document.createElement('div');
    title.className = 'text-[13px] font-semibold text-text tabular-nums';
    title.textContent = label;
    card.appendChild(title);
  }

  if (sublabel) {
    const sub = document.createElement('div');
    sub.className = 'text-[12px] text-text-muted text-center';
    sub.textContent = sublabel;
    card.appendChild(sub);
  }

  if (showDownload && value) {
    const dlBtn = renderButton({
      label: 'Download PNG',
      variant: 'secondary',
      size: 'sm',
      icon: 'download',
      onClick: () => {
        const link = document.createElement('a');
        link.href = canvas.toDataURL('image/png');
        link.download = `${String(label || value).replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
        link.click();
      }
    });
    card.appendChild(dlBtn);
  }

  return card;
}
