import Chart from 'chart.js/auto';

function resolveThemeTokens() {
  const styles = getComputedStyle(document.documentElement);
  const read = (name, fallback) => styles.getPropertyValue(name).trim() || fallback;
  return {
    accent: read('--accent', '#14532D'),
    text: read('--text', '#171717'),
    muted: read('--text-muted', '#6B7280'),
    border: read('--border', '#E5E5E5'),
    borderStrong: read('--border-strong', '#D4D4D4'),
    surfaceMuted: read('--surface-muted', '#F5F5F4')
  };
}

/**
 * Render a Chart.js chart strictly constrained to the accent + neutral gray palette.
 * Returns { element, chart, destroy }.
 * @param {{
 *   type?: 'line'|'bar'|'doughnut',
 *   data: { labels: string[], datasets: Array<object> },
 *   options?: object,
 *   height?: number
 * }} opts
 */
export function renderChart({
  type = 'line',
  data = { labels: [], datasets: [] },
  options = {},
  height = 240
} = {}) {
  const tokens = resolveThemeTokens();
  const palette = [tokens.accent, '#737373', '#A3A3A3', '#D4D4D4'];

  const container = document.createElement('div');
  container.className = 'relative w-full';
  container.style.height = `${height}px`;

  const canvas = document.createElement('canvas');
  container.appendChild(canvas);

  const datasets = (data.datasets || []).map((ds, index) => {
    const color = palette[index % palette.length];
    if (type === 'doughnut') {
      return {
        borderColor: '#FFFFFF',
        borderWidth: 2,
        backgroundColor: palette,
        ...ds
      };
    }
    if (type === 'bar') {
      return {
        backgroundColor: color,
        borderColor: color,
        borderRadius: 2,
        maxBarThickness: 28,
        ...ds
      };
    }
    return {
      borderColor: color,
      backgroundColor: index === 0 ? 'rgba(20, 83, 45, 0.08)' : 'transparent',
      borderWidth: 2,
      pointRadius: 2,
      pointHoverRadius: 4,
      tension: 0.25,
      fill: false,
      ...ds
    };
  });

  const mergedOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: datasets.length > 1 || type === 'doughnut',
        labels: {
          color: tokens.text,
          boxWidth: 10,
          boxHeight: 10,
          font: { size: 12 }
        }
      },
      tooltip: {
        backgroundColor: tokens.text,
        titleColor: '#FFFFFF',
        bodyColor: '#FFFFFF',
        cornerRadius: 4,
        padding: 8
      },
      ...(options.plugins || {})
    },
    ...(type !== 'doughnut' ? {
      scales: {
        x: {
          grid: { display: false },
          border: { color: tokens.border },
          ticks: { color: tokens.muted, font: { size: 11 } },
          ...(options.scales?.x || {})
        },
        y: {
          grid: { color: tokens.border },
          border: { display: false },
          ticks: { color: tokens.muted, font: { size: 11 } },
          ...(options.scales?.y || {})
        }
      }
    } : {}),
    ...options
  };

  const chart = new Chart(canvas.getContext('2d'), {
    type,
    data: {
      labels: data.labels || [],
      datasets
    },
    options: mergedOptions
  });

  return {
    element: container,
    chart,
    destroy: () => chart.destroy()
  };
}
