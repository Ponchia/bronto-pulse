const content = document.querySelector('#content');
const state = {
  view: 'portfolio',
  project: null,
  savedReview: null,
  // An explicit resource focus belongs to this URL/view, not the saved catalog.
  focusResource: null,
  focusGroup: null,
  data: null,
  health: null,
  projectIndex: [],
  loading: 0,
};
const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, children = []) => {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else node.setAttribute(key, value);
  }
  for (const child of children)
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  return node;
};
function fmt(v, unit) {
  if (v === null || v === undefined) return '—';
  if (unit === 'ratio') return (v * 100).toFixed(1) + '%';
  if (unit === 'ms') return v >= 1000 ? (v / 1000).toFixed(2) + ' s' : Math.round(v) + ' ms';
  if (unit === 'score' || unit === 'position') return v.toFixed(2);
  return new Intl.NumberFormat('en', { maximumFractionDigits: 0 }).format(v);
}
function status(label) {
  const known = [
    'complete',
    'partial',
    'unavailable',
    'healthy',
    'stale',
    'failed',
    'credentials_missing',
    'never_collected',
    'running',
    'disabled',
    'lagging',
    'interrupted',
  ];
  return el('span', {
    class: 'status ' + (known.includes(label) ? label : 'unavailable'),
    text: label.replaceAll('_', ' '),
  });
}
function query() {
  return new URLSearchParams({ from: $('from').value, to: $('to').value }).toString();
}
function briefingPath(projectId = null) {
  return (projectId ? '/projects/' + encodeURIComponent(projectId) : '') + '/brief?' + query();
}
async function api(path) {
  const response = await fetch('/api/v1' + path, { credentials: 'same-origin' });
  if (response.status === 401) {
    location.assign('/login');
    throw Error('Session expired');
  }
  let data;
  try {
    data = await response.json();
  } catch {
    // A proxy error page is not JSON; a parser message would not help the reader.
    throw Error(
      `The server returned an unreadable answer (${response.status}). Nothing was changed.`,
    );
  }
  if (!response.ok) throw Error(data.error?.message ?? 'Request failed.');
  return data;
}
function period(days) {
  const end = new Date();
  end.setUTCDate(end.getUTCDate() - 1);
  $('to').value = end.toISOString().slice(0, 10);
  end.setUTCDate(end.getUTCDate() - days + 1);
  $('from').value = end.toISOString().slice(0, 10);
}
/** Navigation and period controls describe the view that is loading, for sight and for assistive technology. */
function syncControls() {
  document.querySelectorAll('[data-view]').forEach((b) => {
    const active = b.dataset.view === (state.view === 'saved-review' ? 'portfolio' : state.view);
    b.classList.toggle('active', active);
    if (active) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  const saved = state.view === 'saved-review';
  for (const id of ['from', 'to', 'apply']) $(id).disabled = saved;
  document.querySelectorAll('[data-days]').forEach((b) => {
    b.disabled = saved;
  });
  $('download').textContent = saved ? 'Export saved review ↓' : 'Export report ↓';
  const end = new Date();
  end.setUTCDate(end.getUTCDate() - 1);
  const to = end.toISOString().slice(0, 10);
  document.querySelectorAll('[data-days]').forEach((b) => {
    const start = new Date(end);
    start.setUTCDate(start.getUTCDate() - Number(b.dataset.days) + 1);
    // A preset is selected only while the dates are exactly its dates.
    const selected =
      !saved && $('to').value === to && $('from').value === start.toISOString().slice(0, 10);
    b.classList.toggle('selected', selected);
    b.setAttribute('aria-pressed', String(selected));
  });
}
// The report is too long to be a live region: a short status line is announced instead.
const loadStatus = el('p', { id: 'load-status', class: 'visually-hidden', role: 'status' });
content.removeAttribute('aria-live');
content.before(loadStatus);
document.querySelector('.segmented')?.setAttribute('role', 'group');
function message(text) {
  $('message').textContent = text;
  $('message').hidden = !text;
}
function spark(points, window) {
  if (!points.length)
    return el('div', { class: 'chart-empty', text: 'No observations for this period' });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 260 52');
  svg.setAttribute('class', 'sparkline');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Source observations; breaks indicate missing dates');
  const max = Math.max(1, ...points.map((x) => x.value)),
    start = Date.parse(window.from),
    span = Math.max(86400000, Date.parse(window.to) - start);
  let path = '',
    last = null;
  for (const p of points) {
    const time = Date.parse(p.date),
      x = 2 + ((time - start) / span) * 256,
      y = 47 - (p.value / max) * 40;
    path +=
      (last === null || time - last > 86400000 ? ' M' : ' L') + x.toFixed(2) + ' ' + y.toFixed(2);
    last = time;
  }
  const base = document.createElementNS(svg.namespaceURI, 'line');
  for (const [key, value] of Object.entries({
    x1: '0',
    x2: '260',
    y1: '49',
    y2: '49',
    class: 'baseline',
  }))
    base.setAttribute(key, value);
  svg.append(base);
  const line = document.createElementNS(svg.namespaceURI, 'path');
  line.setAttribute('d', path);
  line.setAttribute('class', 'data-line');
  svg.append(line);
  if (points.length === 1) {
    const dot = document.createElementNS(svg.namespaceURI, 'circle');
    dot.setAttribute('cx', String(2 + ((Date.parse(points[0].date) - start) / span) * 256));
    dot.setAttribute('cy', String(47 - (points[0].value / max) * 40));
    dot.setAttribute('r', '3');
    dot.setAttribute('fill', 'currentColor');
    svg.append(dot);
  }

  return svg;
}
const priority = [
  'cloudflare.pageviews',
  'matomo.pageviews',
  'github.views',
  'npm.downloads',
  'gsc.clicks',
  'bing.clicks',
  'sense6.test_started',
  'github.clones',
  'github.stars',
  'github.subscribers',
  'artifacthub.views',
  'artifacthub.stars',
  'pypi.downloads',
  'dockerhub.pulls',
  'dockerhub.stars',
  'npm.version_downloads_7d',
  'gsc.impressions',
  'bing.impressions',
  'sense6.test_completed',
];
function sortedCards(cards) {
  return [...cards].sort(
    (a, b) =>
      (priority.indexOf(a.metric) < 0 ? 100 : priority.indexOf(a.metric)) -
      (priority.indexOf(b.metric) < 0 ? 100 : priority.indexOf(b.metric)),
  );
}
function cardValue(card) {
  return fmt(card.value ?? card.latestValue, card.unit);
}
function cardHint(card) {
  if (card.value === null && card.latestValue !== null) {
    const bucket = card.latestPeriod;
    const date = bucket
      ? bucket.from === bucket.to
        ? bucket.to
        : `${bucket.from} to ${bucket.to}`
      : 'date unavailable';
    return `Latest source bucket ${date} · ${card.timezone} · not a period total`;
  }
  if (card.aggregation === 'latest')
    return card.comparison.absoluteChange !== null
      ? `${card.comparison.absoluteChange >= 0 ? '+' : ''}${fmt(card.comparison.absoluteChange, card.unit)} net change · snapshot ${card.latestPeriod?.to ?? 'unknown'}`
      : `Snapshot ${card.latestPeriod?.to ?? 'unavailable'} · not a period total`;
  if (card.coverage.status === 'unavailable') return 'Not collected or not available';
  const uncertain = card.coverage.qualities.filter((q) => q !== 'observed');
  if (uncertain.length)
    return uncertain.join(' · ').replaceAll('_', ' ') + ' · not an exact-population claim';
  if (card.coverage.status === 'partial')
    return `${card.coverage.observedDays}/${card.coverage.expectedDays} dates observed`;
  if (card.coverage.qualities.includes('sampled')) return 'Provider sampling applies';
  if (card.comparison.absoluteChange !== null)
    return (
      (card.comparison.absoluteChange >= 0 ? '+' : '') +
      fmt(card.comparison.absoluteChange, card.unit) +
      ' vs prior period'
    );
  return `${card.coverage.observedDays} observed dates · ${card.timezone}`;
}
function metric(card, window, mini = false) {
  const node = el('article', { class: mini ? 'mini-metric' : 'metric-card' });
  if (!mini) node.append(el('div', { class: 'resource', text: card.resourceId }));
  node.append(
    el('div', { class: 'metric-label', text: card.label }),
    el('div', { class: 'metric-value', text: cardValue(card) }),
    el('div', { class: 'metric-hint', text: cardHint(card) }),
    spark(card.points, window),
  );
  return node;
}
function stats(items) {
  const strip = el('div', { class: 'summary-strip' });
  for (const [label, value, detail] of items) {
    strip.append(
      el('article', { class: 'summary-stat' }, [
        el('div', { class: 'label', text: label }),
        el('div', { class: 'number', text: String(value) }),
        el('div', { class: 'small muted', text: detail }),
      ]),
    );
  }
  return strip;
}
function table(headings, rows, className = '') {
  const wrapper = el('div', { class: 'table-wrap ' + className }),
    table = el('table'),
    head = el('thead'),
    tr = el('tr');
  for (const h of headings) tr.append(el('th', { scope: 'col', text: h }));
  head.append(tr);
  table.append(head);
  const body = el('tbody');
  for (const cells of rows) {
    const row = el('tr');
    for (const cell of cells) row.append(el('td', {}, [cell]));
    body.append(row);
  }
  table.append(body);
  wrapper.append(table);
  return wrapper;
}
function heading(title, note = '') {
  return el('div', { class: 'section-heading' }, [
    el('h2', { text: title }),
    el('span', { class: 'muted', text: note }),
  ]);
}
function empty(text) {
  return el('div', { class: 'empty', text });
}
const reviewCheckSurface = {
  pulse_health: { view: 'health', label: 'Open source health' },
  pulse_plan: { view: 'plan', label: 'Inspect collection plan' },
  pulse_report: { view: 'portfolio', label: 'Inspect source report' },
};
/** One inspectable next step from an actual published lead; never executes it. */
function checkAction(check, projectId) {
  const destination = Object.hasOwn(reviewCheckSurface, check.surface)
    ? reviewCheckSurface[check.surface]
    : null;
  if (!destination || (check.surface === 'pulse_report' && !projectId)) return null;
  const scoped = /^[a-z][a-z0-9_-]{0,63}$/.test(check.resourceId ?? '');
  // A plan that lacks an unambiguous source could show unrelated jobs while
  // looking like an exact next check. Keep the check text, but offer no link.
  if (check.surface === 'pulse_plan' && !scoped) return null;
  const label = scoped
    ? destination.label
    : check.surface === 'pulse_health'
      ? 'Open collection health'
      : 'Open project report';
  const button = el('button', {
    type: 'button',
    class: 'text-button',
    text: label,
  });
  button.addEventListener('click', () => {
    const requested = check.window;
    if (
      requested &&
      /^\d{4}-\d{2}-\d{2}$/.test(requested.from) &&
      /^\d{4}-\d{2}-\d{2}$/.test(requested.to)
    ) {
      $('from').value = requested.from;
      $('to').value = requested.to;
    }
    state.savedReview = null;
    state.view = destination.view;
    state.project = destination.view === 'portfolio' ? projectId : null;
    state.focusResource = scoped ? check.resourceId : null;
    state.focusGroup = null;
    void load({ push: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  return button;
}
function focusedNotice() {
  if (!state.focusResource) return;
  const notice = el('div', { class: 'focus-notice', role: 'status' }, [
    el('span', {
      text:
        'Showing source ' +
        state.focusResource +
        (state.focusGroup ? ' / ' + state.focusGroup : '') +
        '. Dates and provider semantics are preserved.',
    }),
  ]);
  const clear = el('button', {
    class: 'text-button',
    type: 'button',
    text: 'Show all sources',
  });
  clear.addEventListener('click', () => {
    state.focusResource = null;
    state.focusGroup = null;
    void load({ push: true });
  });
  notice.append(clear);
  content.append(notice);
}
function renderPortfolio(data) {
  const all = data.reports.flatMap((x) => x.cards),
    sources = new Set(all.filter((x) => x.points.length).map((x) => x.resourceId));
  content.append(
    stats([
      ['Projects', data.reports.length, 'Separate identities, shared context'],
      ['Observed sources', sources.size, 'Provider definitions preserved'],
      [
        'Coverage gaps',
        all.filter((c) => c.coverage.status !== 'complete').length,
        'Unknown is never changed to zero',
      ],
    ]),
  );
  const next = el('button', {
    type: 'button',
    class: 'button secondary',
    text: 'Review what deserves attention',
  });
  next.addEventListener('click', () => selectView('review'));
  content.append(el('div', { class: 'review-entrance' }, [next]));
  content.append(heading('Projects', 'Select a project to inspect its sources'));
  const grid = el('div', { class: 'project-grid' });
  for (const report of data.reports) {
    const node = el('article', { class: 'project-card' });
    const button = el('button', { text: report.project.label });
    button.addEventListener('click', () => selectProject(report.project.id));
    node.append(
      el('div', { class: 'project-head' }, [
        el('h3', {}, [button]),
        el('span', { class: 'arrow', 'aria-hidden': 'true', text: '↗' }),
      ]),
      el('p', { class: 'project-description', text: report.project.description }),
    );
    const cards = sortedCards(report.cards).slice(0, 4),
      list = el('div', { class: 'project-metrics' });
    for (const card of cards) list.append(metric(card, report.window, true));
    node.append(cards.length ? list : empty('Connect a source to begin collecting.'));
    const sourceNames = [...new Set(report.cards.map((x) => x.provider))].join(' · ');
    node.append(
      el('footer', {}, [
        el('span', { text: sourceNames || 'No configured source' }),
        status(report.cards.some((x) => x.coverage.status !== 'complete') ? 'partial' : 'complete'),
      ]),
    );
    grid.append(node);
  }
  content.append(grid);
  content.append(
    el('aside', { class: 'callout' }, [
      el('span', { class: 'glyph', 'aria-hidden': 'true', text: '↳' }),
      el('div', {}, [
        el('strong', { text: 'Interest and downloads are independent signals.' }),
        el('p', {
          text: 'Compare changes around releases, but do not interpret them as a person-level funnel. Pageviews, clones, downloads and unique viewers have different definitions.',
        }),
      ]),
    ]),
  );
}
function sourceComparisonPanel(report) {
  // Only explicit pair selection can initiate a comparison. Project membership
  // alone is not evidence that two resources measure one website.
  const sourceIds = [
    ...new Set(
      report.cards
        .filter((card) =>
          [
            'cloudflare.pageviews',
            'plausible.pageviews',
            'umami.pageviews',
            'matomo.pageviews',
          ].includes(card.metric),
        )
        .map((card) => card.resourceId),
    ),
  ];
  if (sourceIds.length < 2) return null;
  const panel = el('section', { class: 'source-comparison' });
  panel.append(
    heading('Compare website sources', 'A difference is not a corrected visitor count'),
    el('p', {
      class: 'muted small',
      text: 'Select two independent analytics resources. The comparison runs only for complete, observed daily data with matching calendars and scopes.',
    }),
  );
  const options = (select) => {
    for (const id of sourceIds) select.append(el('option', { value: id, text: id }));
  };
  const primary = el('select', { 'aria-label': 'Primary website analytics resource' }),
    secondary = el('select', { 'aria-label': 'Secondary website analytics resource' });
  options(primary);
  options(secondary);
  secondary.value = sourceIds[1];
  const confirm = el('input', { type: 'checkbox' });
  const consent = el('label', { class: 'compare-confirm' }, [
    confirm,
    'I confirm both resources represent the same website and intended pageview scope.',
  ]);
  const submit = el('button', {
    type: 'button',
    class: 'button secondary',
    text: 'Compare source observations',
  });
  submit.disabled = true;
  const result = el('div', { class: 'compare-result', 'aria-live': 'polite' });
  let selectionRevision = 0;
  const reset = () => {
    selectionRevision++;
    confirm.checked = false;
    submit.disabled = true;
    result.replaceChildren();
  };
  primary.addEventListener('change', reset);
  secondary.addEventListener('change', reset);
  confirm.addEventListener('change', () => {
    selectionRevision++;
    submit.disabled = !confirm.checked || primary.value === secondary.value;
    if (!confirm.checked) result.replaceChildren();
  });
  submit.addEventListener('click', async () => {
    if (!confirm.checked || primary.value === secondary.value) return;
    const generation = state.loading;
    const requestedSelection = selectionRevision;
    submit.disabled = true;
    result.replaceChildren(el('p', { class: 'muted', text: 'Checking source compatibility…' }));
    try {
      const q = new URLSearchParams({
        from: report.window.from,
        to: report.window.to,
        primary: primary.value,
        secondary: secondary.value,
        same_site: 'confirmed',
      });
      const data = await api(
        '/projects/' + encodeURIComponent(report.project.id) + '/source-comparison?' + q,
      );
      if (generation !== state.loading || requestedSelection !== selectionRevision) return;
      const intro =
        data.status === 'side_by_side'
          ? 'Side-by-side source observations'
          : 'Not comparable for the selected period';
      result.replaceChildren(el('h3', { text: intro }));
      for (const reason of data.reasons)
        result.append(el('p', { class: 'small muted', text: reason }));
      result.append(
        table(
          ['Source', 'Provider', 'Reported pageviews', 'Calendar', 'Coverage'],
          data.sources.map((source) => [
            source.resourceId,
            source.provider ?? 'Unavailable',
            fmt(source.value, 'pageviews'),
            source.timezone ?? 'Unknown',
            source.observedDays === null
              ? 'Unavailable'
              : String(source.observedDays) + '/' + source.expectedDays + ' observed dates',
          ]),
        ),
      );
      if (data.difference !== null) {
        const signed = data.difference.absolute >= 0 ? '+' : '';
        result.append(
          el('p', {
            class: 'compare-difference',
            text:
              'Secondary minus primary: ' +
              signed +
              fmt(data.difference.absolute, 'pageviews') +
              (data.difference.percentOfPrimary === null
                ? ' · percentage withheld for a small baseline'
                : ' · ' +
                  (data.difference.percentOfPrimary >= 0 ? '+' : '') +
                  (data.difference.percentOfPrimary * 100).toFixed(1) +
                  '% of primary'),
          }),
        );
      }
      result.append(el('p', { class: 'small muted', text: data.limitation }));
    } catch (error) {
      if (generation === state.loading && requestedSelection === selectionRevision)
        result.replaceChildren(
          el('p', {
            class: 'notice',
            text: error instanceof Error ? error.message : 'Source comparison is unavailable.',
          }),
        );
    } finally {
      if (generation === state.loading && requestedSelection === selectionRevision)
        submit.disabled = !confirm.checked || primary.value === secondary.value;
    }
  });
  panel.append(
    el('div', { class: 'compare-controls' }, [primary, secondary, submit]),
    consent,
    result,
  );
  return panel;
}

function websitePolicyPanel(report) {
  if (!Array.isArray(report.websites) || !report.websites.length) return null;
  const panel = el('section', {
    class: 'website-policy-panel',
    'aria-label': 'Website source policy',
  });
  panel.append(
    heading(
      'Website source policy',
      'Owner-declared identity and preferences; source values are never added together',
    ),
  );
  const list = el('div', { class: 'website-policy-list' });
  for (const site of report.websites) {
    const article = el('article', { class: 'website-policy-card' });
    const title = el('div', { class: 'website-policy-title' }, [
      el('h3', { text: site.registration?.label ?? site.hostname + (site.pathPrefix ?? '') }),
      status(
        site.status === 'ready'
          ? 'complete'
          : site.status === 'unavailable'
            ? 'unavailable'
            : 'partial',
      ),
    ]);
    const selection = site.source ?? 'No source selected for this period';
    const value =
      site.status === 'ready' && site.value !== null
        ? fmt(site.value, 'pageviews') + ' provider-defined pageviews'
        : 'No authoritative period total';
    article.append(
      title,
      el('p', { class: 'website-policy-main', text: value }),
      el('p', {
        class: 'small muted',
        text:
          'Preferred source: ' +
          selection +
          (site.effectiveFrom ? ' · policy effective ' + site.effectiveFrom : ''),
      }),
      el('p', { class: 'small muted', text: site.reason }),
    );
    if (site.registration) {
      const registration = site.registration;
      article.append(
        el('p', {
          class: 'small muted',
          text:
            site.hostname +
            (site.pathPrefix ?? '') +
            ' · ' +
            registration.publication +
            ' · indexing ' +
            registration.indexing +
            ' · registered ' +
            registration.effectiveFrom,
        }),
        table(
          ['Coverage', 'Connection status', 'Last checked'],
          ['google', 'bing', 'audience'].map((provider) => {
            const item = registration[provider];
            return [
              {
                google: 'Google Search Console',
                bing: 'Bing Webmaster Tools',
                audience: 'Audience measurement',
              }[provider],
              item.status +
                (item.property ? ' · ' + item.property : '') +
                (item.note ? ' · ' + item.note : ''),
              item.checkedAt ?? 'Not recorded',
            ];
          }),
          'website-connections',
        ),
        el('p', {
          class: 'small muted',
          text:
            'Owner: ' +
            (registration.owner.label ?? registration.owner.status) +
            ' · Data controller: ' +
            (registration.controller.label ?? registration.controller.status),
        }),
      );
      if (registration.excludedRegions?.length)
        article.append(
          el('p', {
            class: 'small muted',
            text: 'Audience measurement excludes: ' + registration.excludedRegions.join(', '),
          }),
        );
      if (registration.redirectTo)
        article.append(
          el('p', { class: 'small muted', text: 'Redirect target: ' + registration.redirectTo }),
        );
    }
    article.append(
      table(
        ['Website analytics resource', 'Reported pageviews', 'Coverage / calendar'],
        site.alternatives.map((item) => [
          (item.provider ?? 'Unknown provider') + ' · ' + item.source,
          item.observedValue === null ? 'Unavailable' : fmt(item.observedValue, 'pageviews'),
          item.coverage + ' · ' + (item.timezone ?? 'Unknown timezone'),
        ]),
        'website-policy-sources',
      ),
    );
    if (site.comparisons?.length) {
      article.append(
        el('p', {
          class: 'website-policy-comparison-label',
          text: 'Compared with the preferred source · descriptive pageview differences only',
        }),
      );
      article.append(
        table(
          ['Alternative source', 'Compatibility', 'Secondary minus preferred'],
          site.comparisons.map((comparison) => {
            const difference = comparison.difference;
            const number =
              comparison.status === 'side_by_side' && difference !== null
                ? (difference.absolute >= 0 ? '+' : '') +
                  fmt(difference.absolute, 'pageviews') +
                  (difference.percentOfPrimary === null
                    ? ' · percentage withheld for a small baseline'
                    : ' · ' +
                      (difference.percentOfPrimary >= 0 ? '+' : '') +
                      (difference.percentOfPrimary * 100).toFixed(1) +
                      '% of preferred')
                : 'No comparable difference';
            return [
              comparison.source,
              el('div', {}, [
                comparison.status.replaceAll('_', ' '),
                ...comparison.reasons.map((reason) =>
                  el('small', { class: 'website-policy-reason', text: reason }),
                ),
              ]),
              number,
            ];
          }),
          'website-policy-comparisons',
        ),
      );
    }
    article.append(el('p', { class: 'small muted website-policy-limit', text: site.limitation }));
    list.append(article);
  }
  panel.append(list);
  return panel;
}

// The investigation API returns at most this many leads; the rest stay counted.
const LEAD_VIEW_LIMIT = 100;
let leadPanels = 0;
function leadItem(finding, id, open, source) {
  const item = el('article', {
    class: 'investigation-item',
    // Named by its own summary and focusable by script, so newly shown leads can be reached.
    'aria-labelledby': id,
    tabindex: '-1',
  });
  item.dataset.lead = finding.id ?? '';
  item.append(
    el('div', { class: 'investigation-meta' }, [
      el('span', { class: 'badge', text: finding.category }),
      el('span', { class: 'small muted', text: finding.evidenceState + ' evidence' }),
    ]),
    el('p', { class: 'investigation-summary', id, text: finding.summary }),
  );
  const checks = el('ol', { class: 'investigation-checks', 'aria-label': 'Next checks' });
  for (const check of finding.nextChecks) {
    const action = source?.saved ? null : checkAction(check, source?.projectId);
    checks.append(
      el('li', {}, [
        el('span', { text: check.text }),
        el('small', { class: 'muted', text: 'Where: ' + check.surface.replaceAll('_', ' ') }),
        ...(action ? [action] : []),
      ]),
    );
  }
  item.append(checks);
  const evidence = el('details', { class: 'investigation-evidence' }, [
    el('summary', { text: 'Source evidence and limits' }),
  ]);
  evidence.open = open;
  for (const ref of finding.evidence) {
    const facts = el('dl', { class: 'investigation-facts' });
    for (const [name, value] of Object.entries(ref.facts)) {
      facts.append(
        el('dt', { text: name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replaceAll('_', ' ') }),
        el('dd', { text: value === null ? 'Unavailable' : String(value) }),
      );
    }
    evidence.append(
      el('p', {
        class: 'small',
        text: `${ref.resourceId} · ${ref.metric ?? 'No unambiguous metric'} · ${ref.window.from} → ${ref.window.to}`,
      }),
      facts,
    );
  }
  for (const limit of finding.limitations)
    evidence.append(el('p', { class: 'small muted', text: limit }));
  if (finding.omittedEvidence)
    evidence.append(
      el('p', {
        class: 'small',
        text: `${finding.omittedEvidence} additional evidence references are in the full report.`,
      }),
    );
  item.append(evidence);
  return item;
}
/**
 * `source` names the project and the dates of the report these leads belong to.
 * Leads the report did not list are requested for exactly that project and those
 * dates, never for dates still being edited in the filter.
 */
function investigationPanel(investigation, source, maximum = 5) {
  if (!investigation || !Array.isArray(investigation.findings)) return null;
  const panel = el('section', {
    class: 'investigation-panel',
    'aria-label': 'What to verify next',
  });
  panel.append(
    heading('What to verify next', 'Evidence barriers first; next checks never run automatically'),
  );
  if (!investigation.findings.length) {
    panel.append(
      empty(
        'No additional investigation lead was established for this period. This is not proof of adoption or absence of interest.',
      ),
    );
    return panel;
  }
  const prefix = 'lead-' + ++leadPanels + '-';
  let findings = investigation.findings;
  let unlisted = investigation.omittedFindings ?? 0;
  let shown = Math.min(maximum, findings.length);
  let requested = false;
  let busy = false;
  const list = el('div', { class: 'investigation-list' });
  const count = el('p', { class: 'small muted investigation-count', role: 'status' });
  const problem = el('p', { class: 'notice investigation-problem', role: 'alert' });
  const more = el('button', { class: 'button secondary investigation-more', type: 'button' });
  const canLoad = () => unlisted > 0 && !requested && Boolean(source) && !source.saved;
  const render = () => {
    const open = new Set(
      [...list.querySelectorAll('details[open]')].map(
        (details) => details.closest('.investigation-item').dataset.lead,
      ),
    );
    list.replaceChildren(
      ...findings
        .slice(0, shown)
        .map((finding, index) => leadItem(finding, prefix + index, open.has(finding.id), source)),
    );
    const total = findings.length + unlisted;
    const reachable = canLoad() ? Math.min(total, LEAD_VIEW_LIMIT) : findings.length;
    more.hidden = shown >= reachable;
    more.textContent =
      reachable < total ? `Show ${reachable} of ${total} leads` : `Show all ${total} leads`;
    count.textContent =
      shown >= total
        ? `Showing all ${total} leads.`
        : more.hidden
          ? // Nothing more can be listed here: say how many remain rather than hide them.
            source?.saved
            ? `Showing ${shown} of ${total} leads. The remaining ${total - shown} were not included in this saved evidence; open current evidence to investigate further.`
            : `Showing ${shown} of ${total} leads. This view lists at most ${LEAD_VIEW_LIMIT}; the remaining ${total - shown} are counted, not listed.`
          : `Showing ${shown} of ${total} leads.`;
  };
  more.addEventListener('click', async () => {
    if (busy) return;
    const before = shown;
    problem.remove();
    if (canLoad()) {
      const generation = state.loading;
      const stale = () => generation !== state.loading || !panel.isConnected;
      busy = true;
      // aria-disabled keeps keyboard focus on the control while it waits.
      more.setAttribute('aria-disabled', 'true');
      more.textContent = 'Loading leads…';
      list.setAttribute('aria-busy', 'true');
      try {
        const data = await api(
          '/projects/' +
            encodeURIComponent(source.projectId) +
            '/investigation?' +
            new URLSearchParams({
              from: source.window.from,
              to: source.window.to,
              limit: String(LEAD_VIEW_LIMIT),
            }),
        );
        if (stale()) return;
        const next = data.investigation;
        // An answer for another project or other dates is not these leads.
        if (
          !Array.isArray(next?.findings) ||
          data.project?.id !== source.projectId ||
          data.window?.from !== source.window.from ||
          data.window?.to !== source.window.to
        )
          throw Error('Unexpected investigation answer.');
        findings = next.findings;
        unlisted = next.omittedFindings ?? 0;
        requested = true;
      } catch {
        if (stale()) return;
        problem.textContent = `The remaining leads could not be loaded. The ${shown} leads shown are unchanged.`;
        more.before(problem);
        // Restore the control's label; the leads already shown stay as they are.
        render();
        return;
      } finally {
        busy = false;
        more.removeAttribute('aria-disabled');
        list.removeAttribute('aria-busy');
      }
    }
    shown = findings.length;
    render();
    // Continue reading at the first lead that was not shown before.
    list.children[Math.min(before, shown - 1)]?.focus();
  });
  render();
  const hidden = findings.length + unlisted > shown;
  panel.append(...(hidden ? [count] : []), list, ...(hidden ? [more] : []));
  panel.append(el('p', { class: 'small muted', text: investigation.limitation }));
  return panel;
}

function resourceGraphPanel(graph) {
  if (!graph || !Array.isArray(graph.resources)) return null;
  const panel = el('details', { class: 'resource-graph-panel' }, [
    el('summary', { text: 'Declared resource relationships' }),
    el('p', { class: 'small muted', text: graph.limitation }),
  ]);
  panel.append(
    table(
      ['Resource', 'Role and declared identity', 'Scope and dates'],
      graph.resources.map((resource) => [
        el('div', {}, [
          el('strong', { text: resource.label ?? resource.id }),
          el('small', { text: resource.id + ' · ' + resource.provider }),
        ]),
        el('div', {}, [
          resource.kind.replaceAll('_', ' '),
          el('small', { text: resource.identity.value ?? 'No public identity declared' }),
          el('small', { text: 'Basis: ' + resource.identity.basis.replaceAll('_', ' ') }),
        ]),
        el(
          'div',
          {},
          resource.bindings.map((binding) =>
            el('small', {
              text: [
                binding.scope?.hostname,
                binding.scope?.pathPrefix,
                (binding.effectiveFrom ?? 'No start bound') +
                  ' → ' +
                  (binding.effectiveTo ?? 'No end bound'),
                binding.shared ? 'Explicitly shared; non-additive' : null,
              ]
                .filter(Boolean)
                .join(' · '),
            }),
          ),
        ),
      ]),
    ),
  );
  return panel;
}

function inspectionPanel(report) {
  const rows = (report.inspections ?? []).filter(
    (row) => !state.focusResource || row.resourceId === state.focusResource,
  );
  const hasSearchSource = report.resources?.resources?.some(
    (resource) =>
      resource.provider === 'gsc' && (!state.focusResource || resource.id === state.focusResource),
  );
  if (!rows.length && !hasSearchSource) return null;
  const panel = el(
    'section',
    { class: 'inspection-panel', 'aria-label': 'Stored URL inspections' },
    [
      heading('Stored URL inspections', 'The indexed view returned for explicitly selected URLs'),
      el('p', {
        class: 'small muted',
        text: 'These are saved Search Console results at the stated inspection times. An observed response is not proof that a URL is indexed. Missing fields remain unknown; this is not a live-page test or an index submission.',
      }),
    ],
  );
  if (!rows.length) {
    panel.append(
      empty(
        'No stored URL inspections for this selection. An owner can run riscontro inspect with an explicit URL list. Opening this view does not start an inspection.',
      ),
    );
    return panel;
  }
  const list = el('div', { class: 'project-records' });
  for (const row of rows.slice(0, 20)) {
    const item = el('article', { class: 'project-record inspection-record' }, [
      el('h3', { text: row.url }),
      el('p', { class: 'small muted', text: row.resourceId + ' · Inspected ' + row.inspectedAt }),
      el('span', { class: 'badge', text: 'Response: ' + row.status }),
      el('p', {
        text:
          row.status === 'observed'
            ? 'Provider verdict: ' + (row.verdict ?? 'Unknown')
            : 'No indexed verdict is available from this inspection.',
      }),
      el('p', { class: 'small', text: 'Coverage: ' + (row.coverageState ?? 'Unknown') }),
    ]);
    if (row.errorCode)
      item.append(el('p', { class: 'small', text: 'Inspection error: ' + row.errorCode }));
    const fields = [
      ['Declared canonical', row.declaredCanonical],
      ['Google canonical', row.googleCanonical],
      ['Last crawl (source)', row.lastCrawlTime],
    ].filter(([, value]) => value !== null && value !== undefined);
    if (fields.length || row.sitemaps?.length) {
      const details = el('details', { class: 'project-record-details' }, [
        el('summary', { text: 'Additional indexed evidence' }),
      ]);
      for (const [label, value] of fields)
        details.append(el('p', { class: 'small', text: label + ': ' + value }));
      for (const sitemap of row.sitemaps ?? [])
        details.append(el('p', { class: 'small', text: 'Sitemap: ' + sitemap }));
      item.append(details);
    }
    list.append(item);
  }
  panel.append(list);
  if (rows.length > 20)
    panel.append(
      el('p', {
        class: 'small muted',
        text:
          'Showing 20 of ' +
          rows.length +
          ' stored inspection records. The report JSON contains the complete returned evidence.',
      }),
    );
  return panel;
}

function savedReviewLink(projectId, reviewId, label) {
  const params = new URLSearchParams({
    view: 'saved-review',
    project: projectId,
    review: reviewId,
  });
  const link = el('a', { href: '/?' + params, text: label });
  link.addEventListener('click', (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    state.view = 'saved-review';
    state.project = projectId;
    state.savedReview = reviewId;
    state.focusResource = null;
    state.focusGroup = null;
    void load({ push: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  return link;
}
function savedEvidenceLink(projectId, reviewId) {
  return el('a', {
    text: 'Download saved evidence',
    href:
      '/api/v1/projects/' +
      encodeURIComponent(projectId) +
      '/reviews/' +
      encodeURIComponent(reviewId),
    download: 'riscontro-review-' + reviewId + '.json',
  });
}
function reviewActionLink(actionUrl) {
  try {
    const url = new URL(actionUrl);
    if (url.protocol !== 'https:' || url.username || url.password) throw Error('Unsafe link');
    return el('a', {
      text: 'Open action link · ' + url.hostname,
      href: url.href,
      target: '_blank',
      rel: 'noopener noreferrer',
      referrerpolicy: 'no-referrer',
    });
  } catch {
    return el('span', { class: 'small muted', text: 'Action link unavailable' });
  }
}
function renderSavedReview(record) {
  const report = record.evidence.report;
  const current = el('button', {
    class: 'button secondary',
    text: 'Open current evidence for these dates',
  });
  current.addEventListener('click', () => selectProject(record.projectId));
  const links = el('div', { class: 'project-record-links' }, [
    savedEvidenceLink(record.projectId, record.id),
  ]);
  if (record.followUpOf)
    links.append(
      savedReviewLink(
        record.projectId,
        record.followUpOf,
        'Open preceding review · ' + record.followUpOf,
      ),
    );
  if (record.actionUrl) links.append(reviewActionLink(record.actionUrl));
  const integrity = el('details', { class: 'project-record-details' }, [
    el('summary', { text: 'Evidence identity' }),
    el('p', { class: 'small', text: 'Review: ' + record.id }),
    el('p', { class: 'small', text: 'SHA-256 verified by the server: ' + record.evidence.sha256 }),
  ]);
  content.append(
    el(
      'section',
      { class: 'project-record saved-review-detail', 'aria-label': 'Saved review conclusion' },
      [
        el('span', { class: 'badge', text: 'Frozen evidence' }),
        el('h2', { text: record.question }),
        el('p', { class: 'review-conclusion', text: record.conclusion }),
        el('p', {
          class: 'small muted',
          text:
            'Evidence: ' +
            record.window.from +
            ' → ' +
            record.window.to +
            ' · Saved ' +
            record.createdAt,
        }),
        el('p', {
          class: 'small',
          text: 'This report is the evidence saved with this conclusion. Later collections do not update it. Open current evidence to investigate subsequent changes.',
        }),
        links,
        integrity,
        current,
      ],
    ),
  );
  renderProject(report, { saved: true });
}
function validateSavedReview(record) {
  const report = record?.evidence?.report;
  if (
    record?.schemaVersion !== 1 ||
    record.id !== state.savedReview ||
    record.projectId !== state.project ||
    report?.project?.id !== state.project ||
    report?.window?.from !== record.window?.from ||
    report?.window?.to !== record.window?.to ||
    !/^[a-f0-9]{64}$/.test(record.evidence?.sha256 ?? '') ||
    !['cards', 'breakdowns', 'annotations', 'inspections', 'warnings'].every((key) =>
      Array.isArray(report?.[key]),
    )
  )
    throw Error('The saved evidence does not match this review. Nothing was changed.');
  return record;
}

function reviewHistoryPanel(projectId) {
  const generation = state.loading;
  const panel = el(
    'section',
    { class: 'review-history-panel', 'aria-label': 'Saved project reviews' },
    [
      heading(
        'Saved project reviews',
        'Conclusions with the evidence available when they were recorded',
      ),
      el('p', {
        class: 'small muted',
        text: 'The latest 20 saved reviews across all dates. Each record retains its own window and frozen evidence; it does not change the current report selection.',
      }),
    ],
  );
  const body = el('div', { class: 'project-records' });
  const readStatus = el('p', { class: 'visually-hidden', role: 'status' });
  panel.append(readStatus, body);
  const stale = () => generation !== state.loading || !panel.isConnected;
  async function read() {
    body.setAttribute('aria-busy', 'true');
    body.replaceChildren(el('p', { class: 'small muted', text: 'Loading saved reviews…' }));
    try {
      const data = await api('/projects/' + encodeURIComponent(projectId) + '/reviews?limit=20');
      if (stale()) return;
      if (data.projectId !== projectId || !Array.isArray(data.reviews))
        throw Error('Unexpected review history answer.');
      body.replaceChildren();
      readStatus.textContent = data.reviews.length + ' saved project reviews loaded.';
      if (!data.reviews.length) {
        body.append(
          empty(
            'No conclusions have been saved for this project. When useful, an owner can run riscontro review-record with a private question and conclusion file. A review can also stay in an existing issue or PR; no action justified is a valid conclusion.',
          ),
        );
        return;
      }
      for (const review of data.reviews) {
        const item = el('article', { class: 'project-record saved-review' }, [
          el('h3', { text: review.question }),
          el('p', { class: 'review-conclusion', text: review.conclusion }),
          el('p', {
            class: 'small muted',
            text:
              'Evidence: ' +
              review.window.from +
              ' → ' +
              review.window.to +
              ' · Saved ' +
              review.createdAt,
          }),
        ]);
        if (review.followUpOf)
          item.append(
            el('p', { class: 'small' }, [
              savedReviewLink(projectId, review.followUpOf, 'Follows review ' + review.followUpOf),
            ]),
          );
        const links = el('div', { class: 'project-record-links' }, [
          savedReviewLink(projectId, review.id, 'Read saved review'),
          savedEvidenceLink(projectId, review.id),
        ]);
        if (review.actionUrl) links.append(reviewActionLink(review.actionUrl));
        item.append(links);
        body.append(item);
      }
    } catch {
      if (stale()) return;
      readStatus.textContent = 'Saved project reviews could not be loaded.';
      const retry = el('button', { class: 'button secondary', text: 'Retry saved reviews' });
      retry.addEventListener('click', read);
      body.replaceChildren(
        el('p', {
          class: 'small',
          text: 'Saved reviews could not be loaded. The current project report is still available.',
        }),
        retry,
      );
    } finally {
      body.removeAttribute('aria-busy');
    }
  }
  void read();
  return panel;
}

function renderProject(report, { saved = false } = {}) {
  if (!saved) {
    const back = el('button', { class: 'button quiet back-button', text: '← All projects' });
    back.addEventListener('click', () => selectView('portfolio'));
    const csv = el('a', {
      class: 'button secondary',
      text: 'Download CSV',
      href:
        '/api/v1/projects/' +
        encodeURIComponent(report.project.id) +
        '/report?' +
        query() +
        '&format=csv',
    });
    const readBriefing = el('button', {
      class: 'button secondary',
      text: 'Read project briefing',
    });
    readBriefing.addEventListener('click', () => selectProject(report.project.id, 'brief'));
    const briefing = el('a', {
      class: 'button quiet',
      text: 'Download briefing',
      href: '/api/v1' + briefingPath(report.project.id) + '&format=markdown',
    });
    content.append(el('div', { class: 'report-actions' }, [back, readBriefing, csv, briefing]));
  }
  if (report.evidence) {
    content.append(
      heading(
        'Interpretation',
        'Independent adoption and the human/automation split are not measured',
      ),
    );
    content.append(el('p', { class: 'notice', text: report.evidence.limitation }));
    const signals = el('ul', { class: 'warnings' });
    for (const signal of report.evidence.signals)
      signals.append(el('li', { text: signal.message }));
    if (report.evidence.signals.length) content.append(signals);
  }
  const investigation = investigationPanel(report.investigation, {
    projectId: report.project.id,
    window: report.window,
    saved,
  });
  if (investigation) content.append(investigation);
  const resourceMap = resourceGraphPanel(report.resources);
  if (resourceMap) content.append(resourceMap);
  const websitePanel = websitePolicyPanel(report);
  if (websitePanel) content.append(websitePanel);
  focusedNotice();
  const grid = el('section', { class: 'metric-grid', 'aria-label': 'Project metrics' });
  const selected = sortedCards(report.cards).filter(
    (card) => !state.focusResource || card.resourceId === state.focusResource,
  );
  for (const c of selected.slice(0, 12)) grid.append(metric(c, report.window));
  if (state.focusResource && !selected.length)
    content.append(
      empty(
        'This source has no metric cards in the selected project and period. Check the source map and collection health.',
      ),
    );
  content.append(
    report.cards.length
      ? grid
      : empty('No metrics are available for this project. Check collection health.'),
  );
  const comparisonPanel = saved ? null : sourceComparisonPanel(report);
  if (comparisonPanel) content.append(comparisonPanel);
  if (report.warnings.length) {
    content.append(heading('Read this data carefully'));
    const list = el('ul', { class: 'warnings' });
    for (const w of report.warnings) list.append(el('li', { text: w }));
    content.append(list);
  }
  if (report.annotations.length) {
    content.append(heading('Project timeline', 'Context, not causal attribution'));
    const timeline = el('div', { class: 'timeline' });
    for (const a of report.annotations)
      timeline.append(
        el('article', {}, [
          el('time', { datetime: a.date, text: a.date }),
          el('span', { text: a.title }),
          el('span', { class: 'badge', text: a.kind }),
        ]),
      );
    content.append(timeline);
  }
  const inspections = inspectionPanel(report);
  if (inspections) content.append(inspections);
  if (!saved) content.append(reviewHistoryPanel(report.project.id));
  content.append(heading('Metric contract', 'Values retain source scope and timezone'));
  content.append(
    table(
      ['Metric / resource', 'Value', 'Coverage', 'Definition'],
      report.cards.map((c) => [
        el('div', {}, [
          el('strong', { text: c.label }),
          el('small', { text: c.resourceId + ' · ' + c.methodology }),
          el('small', { text: 'Evidence: ' + (c.evidenceClass ?? 'unclassified') }),
        ]),
        cardValue(c),
        el('div', {}, [
          status(c.coverage.status),
          el('small', {
            text: `${c.coverage.observedDays}/${c.coverage.expectedDays} dates · ${c.timezone}`,
          }),
        ]),
        el('div', {}, [
          c.caveat || 'Source-reported count.',
          el('small', { text: c.comparison.reason }),
        ]),
      ]),
    ),
  );
  if (report.breakdowns.length) {
    content.append(
      heading('Source breakdowns', 'A separate view of the same events, not extra totals'),
    );
    const rows = report.breakdowns
      .slice(0, 50)
      .map((b) => [
        b.resourceId + ' / ' + b.group,
        JSON.stringify(b.dimensions),
        `${b.period.from} → ${b.period.to}`,
        fmt(b.value, ''),
        b.quality,
      ]);
    content.append(table(['Source', 'Dimension', 'Exact source period', 'Value', 'Quality'], rows));
  }
}
function renderHealth(data) {
  const states = state.focusResource
    ? data.resources.filter((resource) => resource.resourceId === state.focusResource)
    : data.resources;
  focusedNotice();
  if (state.focusResource && !states.length)
    content.append(
      empty('No collection groups were returned for this source. Check its configuration.'),
    );
  content.append(
    stats([
      [
        'Healthy jobs',
        states.filter((s) => s.status === 'healthy').length,
        'Successful within freshness policy',
      ],
      [
        'Needs attention',
        states.filter((s) => !['healthy', 'disabled'].includes(s.status)).length,
        'Review access and collection gaps',
      ],
      ['Collection model', 'Bounded', 'Failures preserve prior valid history'],
    ]),
  );
  content.append(heading('Connection and collection health', 'Credentials remain server-side'));
  content.append(
    table(
      ['Resource / group', 'Status', 'Last success / observed date', 'Authentication', 'Next step'],
      states.map((s) => [
        el('div', {}, [
          el('strong', { text: s.resourceId }),
          el('small', { text: s.provider + ' / ' + s.group }),
        ]),
        status(s.status),
        el('div', {}, [
          s.lastSuccess ? new Date(s.lastSuccess).toLocaleString() : 'Never',
          el('small', { text: 'Observed through: ' + (s.observedThrough ?? 'no observed dates') }),
          el('small', {
            text:
              s.dataState === 'no_observations'
                ? 'Successful empty response — not proof of zero.'
                : '',
          }),
        ]),
        el('div', {}, [
          s.credentials.method,
          el('small', {
            text: s.credentials.available
              ? 'Credentials available'
              : s.credentials.missing.join(', '),
          }),
        ]),
        el('div', {}, [
          s.nextAction.message,
          el('small', { text: s.nextAction.command?.join(' ') ?? '' }),
          ...(s.lastRun?.code
            ? [el('small', { text: s.lastRun.code + ': ' + (s.lastRun.message ?? '') })]
            : []),
        ]),
      ]),
    ),
  );
  content.append(
    el('aside', { class: 'callout' }, [
      el('span', { class: 'glyph', text: '↳' }),
      el('div', {}, [
        el('strong', { text: 'Collection is managed by the CLI or your scheduler.' }),
        el('p', {
          text: 'This interface is intentionally read-only. Run riscontro probe to test permissions, riscontro sync to collect, and riscontro doctor --json for automation. No browser gets provider credentials.',
        }),
      ]),
    ]),
  );
}
function renderBrief(data) {
  content.append(
    heading('Evidence-based briefing', 'Deterministic findings, not an AI growth score'),
  );
  const actions = el('div', { class: 'report-actions' });
  if (state.project) {
    const back = el('button', { class: 'button secondary', text: '← Project report' });
    back.addEventListener('click', () => selectProject(data.project.id));
    const all = el('button', { class: 'button secondary', text: 'All project briefings' });
    all.addEventListener('click', () => selectView('brief'));
    actions.append(back, all);
  }
  actions.append(
    el('a', {
      class: 'button secondary',
      text: 'Download Markdown briefing',
      href: '/api/v1' + briefingPath(state.project) + '&format=markdown',
    }),
  );
  content.append(actions);
  for (const brief of state.project ? [data] : data.briefs) {
    const panel = el('article', { class: 'brief-panel' });
    const button = el('button', { class: 'text-button', text: brief.project.label });
    button.addEventListener('click', () => selectProject(brief.project.id));
    panel.append(el('h2', {}, [button]));
    const investigation = investigationPanel(
      brief.investigation,
      { projectId: brief.project.id, window: brief.window },
      3,
    );
    if (investigation) panel.append(investigation);
    const list = el('ul', { class: 'findings' });
    for (const finding of brief.findings)
      list.append(
        el('li', {}, [
          el('span', { class: 'badge', text: finding.kind }),
          el('p', { text: finding.message }),
          ...(finding.kind === 'change'
            ? [
                el('small', {
                  text: `${finding.resourceId} · ${finding.evidence.timezone} · ${finding.evidence.methodology}`,
                }),
              ]
            : []),
        ]),
      );
    panel.append(list, el('p', { class: 'muted small', text: brief.limitation }));
    if (brief.omittedFindings)
      panel.append(
        el('p', {
          text: `${brief.omittedFindings} further findings omitted; inspect the project report.`,
        }),
      );
    content.append(panel);
  }
}
const ownerReviewLabels = {
  investigate: 'Evidence to investigate',
  change: 'Supported comparison',
  qualify: 'Evidence to qualify',
};
function renderOwnerReview(data) {
  content.append(
    heading('Portfolio review', 'A starting point for decisions, not a ranking of projects'),
    el('p', { class: 'small muted review-limitation', text: data.limitation }),
    stats([
      ['Projects', data.totals.projects, 'Each source portfolio stays separate'],
      ['Investigate', data.totals.withInvestigation, 'Projects with published evidence to check'],
      ['Data limits', data.totals.withEvidenceLimits, 'Projects with missing or limited evidence'],
    ]),
    el('a', {
      class: 'button quiet',
      text: 'Download private Markdown review',
      href: '/api/v1/review?' + query() + '&format=markdown',
    }),
  );
  const projects = el('div', { class: 'owner-review-projects' });
  const ordered = [...data.projects].sort(
    (a, b) => Number(b.counts.investigate > 0) - Number(a.counts.investigate > 0),
  );
  for (const [index, project] of ordered.entries()) {
    const article = el('details', { class: 'owner-review-project' });
    // Keep the first project visible as an immediate example, with native
    // keyboard-expandable details for the rest of a larger portfolio.
    if (index === 0) article.open = true;
    article.append(
      el('summary', {}, [
        el('strong', { text: project.project.label }),
        el('span', {
          class: 'small muted',
          text:
            String(project.counts.investigate) +
            ' investigate · ' +
            String(project.counts.change) +
            ' changes · ' +
            String(project.counts.qualify) +
            ' limits',
        }),
      ]),
    );
    const body = el('div', { class: 'owner-review-body' });
    if (!project.focus.length)
      body.append(
        el('p', {
          class: 'muted',
          text: 'No qualifying examples among the listed evidence. This does not establish zero activity or independent adoption.',
        }),
      );
    const list = el('div', { class: 'owner-review-focus' });
    for (const focus of project.focus) {
      const lead = focus.lead;
      const item = el('section', { class: 'owner-review-item', 'data-lane': focus.lane });
      item.append(
        el('h3', { text: ownerReviewLabels[focus.lane] }),
        el('p', { class: 'owner-review-summary', text: lead.summary }),
        el('p', {
          class: 'small muted',
          text: lead.resourceId + (lead.resourceId ? ' · ' : '') + lead.evidenceState + ' evidence',
        }),
      );
      const checkList = el('ol', { class: 'owner-review-checks' });
      for (const next of lead.nextChecks.slice(0, 2))
        checkList.append(el('li', { text: next.text }));
      item.append(checkList);
      const supported = lead.nextChecks.find((next) =>
        Object.hasOwn(reviewCheckSurface, next.surface),
      );
      const action = supported ? checkAction(supported, project.project.id) : null;
      if (action) item.append(action);
      list.append(item);
    }
    body.append(list);
    const omitted = project.omittedLeads;
    body.append(
      el('p', {
        class: 'small muted',
        text:
          'One example per evidence lane. ' +
          (omitted
            ? String(omitted) + ' additional leads beyond the per-project analysis ceiling. '
            : '') +
          'The full project report retains the underlying evidence.',
      }),
    );
    const inspect = el('button', {
      type: 'button',
      class: 'text-button',
      text: 'Inspect ' + project.project.label + ' in detail',
    });
    inspect.addEventListener('click', () => selectProject(project.project.id));
    body.append(inspect);
    article.append(body);
    projects.append(article);
  }
  content.append(projects);
  if (data.totals.omittedLeads)
    content.append(
      el('p', {
        class: 'notice',
        text:
          String(data.totals.omittedLeads) +
          ' additional leads were beyond the per-project analysis ceiling; inspect the full reports.',
      }),
    );
}
function renderPlan(data) {
  focusedNotice();
  content.append(
    el('aside', { class: 'callout' }, [
      el('strong', { text: 'Preview only — no provider requests, writes or scheduled jobs.' }),
    ]),
  );
  content.append(
    heading('Bounded collection jobs', `${data.jobs.length} of ${data.totalJobs} jobs shown`),
  );
  content.append(
    table(
      ['Resource / group', 'Source dates', 'Mode / timezone', 'Explicit CLI command'],
      data.jobs.map((j) => [
        j.resourceId + ' / ' + j.group,
        j.window.from + ' → ' + j.window.to,
        j.mode + ' · ' + j.timezone,
        el('code', { text: j.command.join(' ') }),
      ]),
    ),
  );
  if (data.omittedJobs)
    content.append(
      el('p', {
        class: 'notice',
        text: `${data.omittedJobs} jobs omitted by the preview budget. Narrow your selection before execution.`,
      }),
    );
  const notes = el('ul', { class: 'warnings' });
  for (const note of data.notices) notes.append(el('li', { text: note }));
  content.append(notes);
}
function saveView(push = false) {
  const params = new URLSearchParams({ view: state.view });
  if (state.view === 'saved-review') {
    if (state.savedReview) params.set('review', state.savedReview);
  } else {
    params.set('from', $('from').value);
    params.set('to', $('to').value);
  }
  if (state.project) params.set('project', state.project);
  if (
    (state.focusResource && ['plan', 'health'].includes(state.view)) ||
    (state.view === 'portfolio' && state.project && state.focusResource)
  ) {
    params.set('resource', state.focusResource);
    if (state.view === 'plan' && state.focusGroup) params.set('group', state.focusGroup);
  }
  const url = '/?' + params;
  // Choosing a view or project adds a history entry; refreshing or changing dates rewrites it.
  if (push && url !== location.pathname + location.search) history.pushState(null, '', url);
  else history.replaceState(null, '', url);
}
/** Read a view from the address: on first load and when the reader goes back or forward. */
function restoreView(params) {
  const view = params.get('view');
  state.view = [
    'portfolio',
    'review',
    'saved-review',
    'brief',
    'plan',
    'health',
    'definitions',
  ].includes(view)
    ? view
    : 'portfolio';
  state.project =
    ['portfolio', 'saved-review', 'brief'].includes(state.view) &&
    /^[a-z][a-z0-9_-]{0,63}$/.test(params.get('project') ?? '')
      ? params.get('project')
      : null;
  state.savedReview =
    state.view === 'saved-review' && /^[a-z0-9][a-z0-9_-]{7,95}$/.test(params.get('review') ?? '')
      ? params.get('review')
      : null;
  const validResource = /^[a-z][a-z0-9_-]{0,63}$/.test(params.get('resource') ?? '');
  state.focusResource =
    validResource &&
    (['plan', 'health'].includes(state.view) || (state.view === 'portfolio' && state.project))
      ? params.get('resource')
      : null;
  state.focusGroup =
    state.view === 'plan' &&
    state.focusResource &&
    /^[a-z][a-z0-9_-]{0,63}$/.test(params.get('group') ?? '')
      ? params.get('group')
      : null;
  for (const id of ['from', 'to'])
    if (/^\d{4}-\d{2}-\d{2}$/.test(params.get(id) ?? '')) $(id).value = params.get(id);
}
async function load({ push = false } = {}) {
  const generation = ++state.loading;
  // Replacing the report removes the control the reader just used; remember that.
  const focusLost = content.contains(document.activeElement);
  const settle = (text) => {
    loadStatus.textContent = text;
    if (!focusLost) return;
    const title = $('page-title');
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  };
  // aria-disabled, not disabled: a disabled button drops the keyboard focus it holds.
  $('refresh').setAttribute('aria-disabled', 'true');
  $('download').disabled = true;
  state.data = null;
  $('error').hidden = true;
  message('');
  saveView(push);
  syncControls();
  loadStatus.textContent = 'Loading…';
  content.setAttribute('aria-busy', 'true');
  content.replaceChildren(el('div', { class: 'loading', text: 'Reading source-aware history…' }));
  try {
    if (state.view === 'saved-review' && (!state.project || !state.savedReview))
      throw Error(
        'This saved-review link is incomplete or invalid. Choose a project to open its saved reviews.',
      );
    const data =
      state.view === 'saved-review'
        ? await api(
            '/projects/' +
              encodeURIComponent(state.project) +
              '/reviews/' +
              encodeURIComponent(state.savedReview),
          )
        : state.view === 'health'
          ? await api('/health')
          : state.view === 'review'
            ? await api('/review?' + query())
            : state.view === 'brief'
              ? await api(briefingPath(state.project))
              : state.view === 'plan'
                ? await api(
                    '/plan?' +
                      query() +
                      (state.focusResource
                        ? '&resource=' + encodeURIComponent(state.focusResource)
                        : '') +
                      (state.focusGroup ? '&group=' + encodeURIComponent(state.focusGroup) : ''),
                  )
                : state.view === 'definitions'
                  ? await api('/metrics')
                  : state.project
                    ? await api(
                        '/projects/' + encodeURIComponent(state.project) + '/report?' + query(),
                      )
                    : await api('/portfolio?' + query());
    if (generation !== state.loading) return;
    if (state.view === 'saved-review') validateSavedReview(data);
    state.data = data;
    content.replaceChildren();
    if (state.view === 'saved-review') {
      $('from').value = data.window.from;
      $('to').value = data.window.to;
      syncControls();
      renderSavedReview(data);
      $('page-title').textContent = 'Saved review · ' + data.evidence.report.project.label;
      $('page-description').textContent =
        'A conclusion and its evidence at the time it was recorded.';
      $('breadcrumb').textContent = 'SAVED REVIEW / ' + data.projectId.toUpperCase();
    } else if (state.view === 'health') {
      renderHealth(data);
      $('page-title').textContent = 'Know what is collecting.';
      $('page-description').textContent =
        'Freshness, permissions and failures without hiding the gaps.';
      $('breadcrumb').textContent = 'COLLECTION HEALTH';
    } else if (state.view === 'definitions') {
      $('page-title').textContent = 'Every number has a contract.';
      $('page-description').textContent =
        'How metrics may be combined, and what they cannot tell you.';
      $('breadcrumb').textContent = 'METRIC DEFINITIONS';
      content.append(
        table(
          ['Metric', 'Unit', 'Aggregation', 'Caveat'],
          data.definitions.map((d) => [
            el('div', {}, [el('strong', { text: d.label }), el('small', { text: d.key })]),
            d.unit,
            d.aggregation,
            d.caveat || 'Source-reported metric.',
          ]),
          'definitions',
        ),
      );
    } else if (state.view === 'review') {
      renderOwnerReview(data);
      $('page-title').textContent = 'What deserves a closer look.';
      $('page-description').textContent =
        'One source-aware example per project and evidence lane, with concrete next checks.';
      $('breadcrumb').textContent = 'OWNER REVIEW';
    } else if (state.view === 'brief') {
      renderBrief(data);
      $('page-title').textContent = state.project
        ? data.project.label + ' · briefing'
        : 'What changed, and what did not.';
      $('page-description').textContent =
        'Traceable changes, missing baselines and explicit limits.';
      $('breadcrumb').textContent = state.project
        ? 'PROJECT BRIEFING / ' + data.project.id.toUpperCase()
        : 'PROJECT BRIEFING';
    } else if (state.view === 'plan') {
      renderPlan(data);
      $('page-title').textContent = 'Know what a sync will do.';
      $('page-description').textContent =
        'Review date windows and provider limits before collection.';
      $('breadcrumb').textContent = 'COLLECTION PLAN';
    } else if (state.project) {
      renderProject(data);
      $('page-title').textContent = data.project.label;
      $('page-description').textContent = data.project.description;
      $('breadcrumb').textContent = 'PROJECT / ' + data.project.id.toUpperCase();
    } else {
      renderPortfolio(data);
      $('page-title').textContent = 'Signals, with context.';
      $('page-description').textContent =
        'Follow discovery and distribution without following people.';
      $('breadcrumb').textContent = 'YOUR PORTFOLIO';
    }
    const displayed = state.view === 'saved-review' ? data.evidence.report : data;
    const demo = displayed.demo ?? false;
    if ('demo' in displayed) {
      $('mode').textContent = demo ? 'SYNTHETIC DEMO' : 'PRIVATE WORKSPACE';
      $('mode').classList.toggle('demo', demo);
    }
    if (demo)
      message(
        'Demo workspace — all numbers shown here are synthetic fixtures. No provider requests or real visitor data are involved.',
      );
    $('freshness').textContent =
      state.view === 'saved-review'
        ? 'Saved ' + data.createdAt
        : data.generatedAt
          ? 'Read ' +
            new Date(data.generatedAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })
          : 'Definitions v1';
    settle($('page-title').textContent + ' loaded.');
  } catch (error) {
    if (generation !== state.loading) return;
    state.data = null;
    content.replaceChildren(
      empty(
        state.view === 'saved-review'
          ? 'The saved review could not be loaded. Its frozen evidence was not replaced with a current report.'
          : 'The report could not be loaded. Existing collected history has not been changed.',
      ),
    );
    if (state.view === 'saved-review') {
      $('page-title').textContent = 'Saved review unavailable';
      $('page-description').textContent = 'Use Refresh to retry, or return to the project.';
      $('breadcrumb').textContent = 'SAVED REVIEW';
      $('freshness').textContent = 'Saved evidence unavailable';
      const back = el('button', {
        class: 'button secondary',
        text: state.project ? 'Open project report' : 'Open portfolio',
      });
      back.addEventListener('click', () =>
        state.project ? selectProject(state.project) : selectView('portfolio'),
      );
      content.append(back);
    } else if (state.view === 'brief' && state.project) {
      $('page-title').textContent = 'Project briefing unavailable';
      $('page-description').textContent = 'Use Refresh to retry, or return to the project.';
      $('breadcrumb').textContent = 'PROJECT BRIEFING / ' + state.project.toUpperCase();
      $('freshness').textContent = 'Briefing unavailable';
      const back = el('button', { class: 'button secondary', text: 'Open project report' });
      back.addEventListener('click', () => selectProject(state.project));
      content.append(back);
    }
    $('error').textContent = error.message;
    $('error').hidden = false;
    settle('The report could not be loaded.');
  } finally {
    if (generation === state.loading) {
      content.removeAttribute('aria-busy');
      $('refresh').removeAttribute('aria-disabled');
      $('download').disabled = !state.data;
    }
  }
}
function selectView(view) {
  state.savedReview = null;
  state.view = view;
  state.project = null;
  state.focusResource = null;
  state.focusGroup = null;
  void load({ push: true });
}
function selectProject(id, view = 'portfolio') {
  state.savedReview = null;
  state.view = view;
  state.project = id;
  state.focusResource = null;
  state.focusGroup = null;
  void load({ push: true });
  window.scrollTo({ top: 0, behavior: 'instant' });
}
document
  .querySelectorAll('[data-view]')
  .forEach((b) => b.addEventListener('click', () => selectView(b.dataset.view)));
document.querySelectorAll('[data-days]').forEach((b) =>
  b.addEventListener('click', () => {
    period(Number(b.dataset.days));
    void load();
  }),
);
$('apply').addEventListener('click', () => void load());
$('refresh').addEventListener('click', () => {
  if ($('refresh').getAttribute('aria-disabled') !== 'true') void load();
});
$('download').addEventListener('click', () => {
  if (!state.data) return;
  const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: 'application/json' }),
    url = URL.createObjectURL(blob),
    a = el('a', {
      href: url,
      download:
        state.view === 'saved-review'
          ? 'riscontro-review-' + state.savedReview + '.json'
          : 'riscontro-private-report.json',
    });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
period(30);
restoreView(new URLSearchParams(location.search));
window.addEventListener('popstate', () => {
  restoreView(new URLSearchParams(location.search));
  void load();
});
void load();
