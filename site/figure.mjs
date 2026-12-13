const number = (value) => (value === null ? '—' : value.toLocaleString('en-US'));
const date = (iso) =>
  new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
const range = (week) => date(week.from) + ' – ' + date(week.to);
const rows = (report) =>
  report.before.points
    .map((point, i) => {
      const next = report.after.points[i];
      return `<tr><th scope="row">${date(point.date)}</th><td>${number(point.value)}</td><th scope="row">${date(next.date)}</th><td>${next.value === null ? 'Missing' : number(next.value)}</td></tr>`;
    })
    .join('');

function plot(report) {
  const max = report.metric === 'npm.downloads' ? 400 : report.delta === null ? 30 : 50;
  const line = (points, x, side) =>
    points
      .map(({ date: day, value }, i) => {
        const height = (140 * (value ?? 0)) / max;
        return `<rect x="${x + i * 30}" y="${186 - height}" width="20" height="${height || 4}" rx="2" class="${value === null ? 'gap' : side}"><title>${date(day)} · ${value ?? 'missing'}</title></rect>`;
      })
      .join('');
  return `<svg class="plot" viewBox="0 0 510 223" role="img" aria-label="${report.metric} per day. ${report.delta === null ? 'Incomplete second week.' : 'Seven days on either side.'} Daily figures are listed below.">
  ${[0, 0.5, 1].map((t) => `<path d="M37 ${186 - t * 140}H510" stroke="#d7ded9" stroke-dasharray="${t ? '4 4' : 'none'}"/><text x="29" y="${191 - t * 140}" text-anchor="end">${max * t}</text>`).join('')}
  <path d="M273 33V186" stroke="#b54b1e" stroke-dasharray="4 4"/><circle cx="273" cy="33" r="4" fill="#b54b1e" />
  <text x="273" y="17" text-anchor="middle" class="release">${date(report.date)} · Release</text>
  ${line(report.before.points, 46, 'previous')}${line(report.after.points, 300, 'recent')}
  <text x="146" y="213" text-anchor="middle">${range(report.before)}</text>
  <text x="400" y="213" text-anchor="middle">${range(report.after)}</text>
  </svg>`;
}

function panel(report, index) {
  const complete = report.delta !== null;
  const change = complete ? '＋' + (100 * report.relative).toFixed(1) + '%' : 'Withheld';
  return `<div class="panel" id="series-${index}" data-series="${index}">
    <h3 class="fallback">${report.name}</h3>
    <div class="ledgers"><div><span>Before</span><strong>${number(report.before.value)}</strong></div><div><span>After</span><strong>${number(report.after.value)}</strong></div><div class="delta"><span>Change</span><strong>${change}</strong></div></div>
    ${plot(report)}
    <div class="caption"><span>${complete ? '14 of 14 days observed' : '3 missing days · GitHub views'}</span><details>
      <summary>Daily data</summary>
      <table><caption>${report.projectId} · ${report.metric} · 2026 UTC</caption>
        <thead><tr><th colspan="2">Before</th><th colspan="2">After</th></tr></thead>
        <tbody>${rows(report)}</tbody>
      </table>
    </details></div>
  </div>`;
}
export function chart(reports) {
  return `<figure id="example" class="sheet">
    <figcaption><span><i></i>Release review</span><small>Synthetic data</small></figcaption>
    <div class="switch" role="group" aria-label="Example series" hidden>${reports.map(({ name }, i) => `<button type="button" aria-controls="series-${i}" aria-pressed="${!i}">${name}</button>`).join('')}</div>
    <div aria-live="polite">${reports.map(panel).join('')}</div>
  </figure>`;
}
