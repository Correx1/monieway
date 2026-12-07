/**
 * Render a key-value list using the .kv design class.
 * @param {{ items: Array<{ label: string, value: string | number | Node, numeric?: boolean }> }} opts
 */
export function renderKvList({ items = [] } = {}) {
  const list = document.createElement('dl');
  list.className = 'divide-y divide-border';

  for (const item of items) {
    const row = document.createElement('div');
    row.className = 'kv';

    const dt = document.createElement('dt');
    dt.className = 'kv-label';
    dt.textContent = item.label || '';

    const dd = document.createElement('dd');
    dd.className = `kv-value ${item.numeric ? 'text-right tabular-nums' : 'text-right'}`.trim();
    if (item.value instanceof Node) {
      dd.appendChild(item.value);
    } else {
      dd.textContent = item.value ?? '—';
    }

    row.appendChild(dt);
    row.appendChild(dd);
    list.appendChild(row);
  }

  return list;
}
