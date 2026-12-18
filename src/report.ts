import {
  assessEvidence,
  metricEvidenceClass,
  type EvidenceAssessment,
  type EvidenceClass,
} from './evidence.js';
import { type Binding, type Config, type Resource, pathMatches } from './config.js';
import { groups } from './collectors/index.js';
import {
  METRICS,
  BING_CRAWL_METRIC_KEYS,
  canonicalDimensions,
  type MetricDefinition,
  type StoredObservation,
  type Quality,
} from './model.js';
import { PulseError } from './errors.js';
import { days, previous, range, daysBetween, type DateRange } from './time.js';
import { Store } from './storage/store.js';
import { websiteAuthorities, type WebsiteAuthority } from './website-authority.js';
import { investigateProject, type ProjectInvestigation } from './investigations.js';
import { projectGraph, type ProjectGraph } from './project-graph.js';
export interface Point {
  date: string;
  value: number;
  quality: Quality;
  from: string;
  to: string;
}
export interface MetricCard {
  key: string;
  resourceId: string;
  provider: string;
  metric: string;
  evidenceClass: EvidenceClass;
  label: string;
  unit: string;
  aggregation: MetricDefinition['aggregation'];
  dimensions: Record<string, string>;
  timezone: string;
  methodology: string;
  scope: { hostname?: string; pathPrefix?: string; effectiveFrom?: string; effectiveTo?: string };
  latestCollectedAt: string | null;
  value: number | null;
  latestValue: number | null;
  latestPeriod: DateRange | null;
  coverage: {
    observedDays: number;
    expectedDays: number;
    missingDays: string[];
    status: 'complete' | 'partial' | 'unavailable';
    qualities: Quality[];
  };
  points: Point[];
  caveat: string;
  comparison: {
    previousValue: number | null;
    absoluteChange: number | null;
    relativeChange: number | null;
    reason: string;
    kind: 'period_change' | 'net_change' | null;
    baselinePeriod: DateRange | null;
  };
}
export interface ProjectReport {
  schemaVersion: 1;
  project: { id: string; label: string; description: string };
  window: DateRange;
  generatedAt: string;
  demo: boolean;
  cards: MetricCard[];
  breakdowns: {
    resourceId: string;
    group: string;
    metric: string;
    period: DateRange;
    dimensions: Record<string, string>;
    value: number;
    quality: Quality;
  }[];
  annotations: Awaited<ReturnType<Store['annotations']>>;
  inspections: Awaited<ReturnType<Store['inspections']>>;
  warnings: string[];
  evidence: EvidenceAssessment;
  /** Present only when an owner declared explicit website identities and policies. */
  websites?: WebsiteAuthority[];
  /** Deterministic, evidence-linked next checks; no automated recommendations or actions. */
  investigation?: ProjectInvestigation;
  /** Explicit configuration relationships, not verified adoption or inferred journeys. */
  resources?: ProjectGraph;
}
function allowed(o: StoredObservation, b: Binding): boolean {
  if ((b.effectiveFrom && o.from < b.effectiveFrom) || (b.effectiveTo && o.to > b.effectiveTo))
    return false;
  if (b.scope?.hostname && o.dimensions.hostname !== b.scope.hostname) return false;
  return (
    !b.scope?.pathPrefix ||
    (!!o.dimensions.path && pathMatches(o.dimensions.path, b.scope.pathPrefix))
  );
}
function primaryGroups(r: Resource, b: Binding): string[] {
  switch (r.provider) {
    case 'github':
      return ['repository', 'views', 'clones', 'releases'];
    case 'npm':
      return groups(r);
    case 'artifacthub':
      return r.groups;
    case 'dockerhub':
      return ['repository'];
    case 'pypi':
      return ['downloads'];
    case 'cloudflare':
      return b.scope ? ['pages'] : ['totals', 'performance', 'vitals'];
    case 'gsc':
      return b.scope ? ['pages'] : ['totals'];
    case 'bing':
      return b.scope ? ['pages'] : ['totals', ...(r.collectCrawlStats ? ['crawl'] : [])];
    case 'matomo':
      return b.scope && (!r.pathPrefix || b.scope.pathPrefix !== r.pathPrefix)
        ? ['pages']
        : ['traffic'];
    case 'plausible':
    case 'umami':
      return ['traffic'];
    case 'sense6':
      return ['activity'];
  }
}
const groupMetrics: Record<string, string[]> = {
  'github:repository': ['github.stars', 'github.forks', 'github.open_issues'],
  'github:views': ['github.views', 'github.unique_viewers'],
  'github:clones': ['github.clones', 'github.unique_cloners'],
  'npm:downloads': ['npm.downloads'],
  'pypi:downloads': ['pypi.downloads'],
  'dockerhub:repository': ['dockerhub.pulls', 'dockerhub.stars'],
  'artifacthub:views': ['artifacthub.views'],
  'artifacthub:stars': ['artifacthub.stars'],
  'plausible:traffic': ['plausible.pageviews', 'plausible.visitors_daily'],
  'matomo:traffic': ['matomo.pageviews', 'matomo.visits', 'matomo.visitors_daily'],
  'matomo:pages': ['matomo.pageviews'],
  'bing:totals': ['bing.clicks', 'bing.impressions', 'bing.ctr'],
  'bing:crawl': [...BING_CRAWL_METRIC_KEYS],
  'bing:pages': ['bing.clicks', 'bing.impressions', 'bing.ctr', 'bing.position'],
  'umami:traffic': ['umami.pageviews', 'umami.sessions_daily'],
  'cloudflare:totals': ['cloudflare.pageviews', 'cloudflare.visits'],
  'cloudflare:pages': ['cloudflare.pageviews'],
  'cloudflare:performance': ['cloudflare.load_p75'],
  'cloudflare:vitals': ['cloudflare.lcp_p75', 'cloudflare.inp_p75', 'cloudflare.cls_p75'],
  'gsc:totals': ['gsc.clicks', 'gsc.impressions', 'gsc.ctr', 'gsc.position'],
  'gsc:pages': ['gsc.clicks', 'gsc.impressions', 'gsc.ctr', 'gsc.position'],
};
function seriesDimensions(o: StoredObservation, b: Binding): Record<string, string> {
  if (o.metric === 'github.release_downloads' || (o.resourceId && o.metric.startsWith('sense6.')))
    return o.dimensions;
  if (b.scope) {
    const d = { ...o.dimensions };
    delete d.path;
    delete d.hostname;
    return d;
  }
  return o.dimensions;
}
// ISO dates/timestamps have a fixed lexical order. Locale collation adds cold
// ICU setup and does not change their ordering; keep user-facing text untouched.
function compareIso(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
function aggregate(rows: StoredObservation[], definition: MetricDefinition): number | null {
  if (!rows.length) return null;
  if (definition.aggregation === 'none') return null;
  if (definition.aggregation === 'latest')
    return rows.toSorted(
      (a, b) => compareIso(b.to, a.to) || compareIso(b.collectedAt, a.collectedAt),
    )[0]!.value;
  if (definition.aggregation === 'sum') return rows.reduce((total, row) => total + row.value, 0);
  const denominator = rows.reduce((total, row) => total + (row.denominator ?? 0), 0);
  return denominator > 0
    ? rows.reduce((total, row) => total + (row.numerator ?? 0), 0) / denominator
    : null;
}
function summarize(
  resource: Resource,
  binding: Binding,
  metric: string,
  rows: StoredObservation[],
  window: DateRange,
  dimensions: Record<string, string>,
  methodology: string,
): MetricCard {
  const definition = METRICS[metric]!;
  const chart = resource.provider === 'github' ? resource.helmChart : undefined;
  const asset = dimensions.asset ?? '';
  const helm =
    metric === 'github.release_downloads' &&
    chart &&
    asset.startsWith(chart + '-') &&
    /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?\.tgz$/.test(
      asset.slice(chart.length + 1),
    );
  const from =
    binding.effectiveFrom && binding.effectiveFrom > window.from
      ? binding.effectiveFrom
      : window.from;
  const to =
    binding.effectiveTo && binding.effectiveTo < window.to ? binding.effectiveTo : window.to;
  const expected = from <= to ? days({ from, to }) : [];
  const seen = new Set(rows.map((x) => x.to));
  const missing = expected.filter((d) => !seen.has(d));
  const byDay = new Map<string, StoredObservation[]>();
  for (const row of rows) {
    const items = byDay.get(row.to) ?? [];
    items.push(row);
    byDay.set(row.to, items);
  }
  const points = [...byDay]
    .sort(([a], [b]) => compareIso(a, b))
    .map(([date, values]) => ({
      date,
      value:
        definition.aggregation === 'none'
          ? values[0]!.value
          : (aggregate(values, definition) ?? values[0]!.value),
      quality: values.find((x) => x.quality !== 'observed')?.quality ?? 'observed',
      from: values[0]!.from,
      to: values[0]!.to,
    }));
  const latest = points.at(-1);
  const qualities = [...new Set(rows.map((x) => x.quality))];
  return {
    key: JSON.stringify([resource.id, metric, canonicalDimensions(dimensions), methodology]),
    resourceId: resource.id,
    provider: resource.provider,
    metric,
    evidenceClass: metricEvidenceClass(metric),
    label: helm
      ? 'Helm chart archive downloads · ' + asset
      : metric === 'npm.version_downloads_7d'
        ? definition.label + ' · ' + dimensions.version
        : resource.provider === 'gsc'
          ? definition.label +
            (resource.searchScope === 'generativeAi' ? ' · Google AI' : ' · Google overall')
          : definition.label,
    unit: definition.unit,
    aggregation: definition.aggregation,
    dimensions,
    timezone:
      rows[0]?.timezone ??
      (resource.provider === 'gsc'
        ? 'America/Los_Angeles'
        : resource.provider === 'plausible' ||
            resource.provider === 'matomo' ||
            resource.provider === 'bing'
          ? resource.timezone
          : 'UTC'),
    methodology,
    scope: {
      ...binding.scope,
      effectiveFrom: binding.effectiveFrom,
      effectiveTo: binding.effectiveTo,
    },
    latestCollectedAt: rows.length
      ? rows
          .map((o) => o.collectedAt)
          .sort()
          .at(-1)!
      : null,
    value: aggregate(rows, definition),
    latestValue: latest?.value ?? null,
    latestPeriod: latest ? { from: latest.from, to: latest.to } : null,
    coverage: {
      observedDays: seen.size,
      expectedDays: expected.length,
      missingDays: missing,
      status: !rows.length ? 'unavailable' : missing.length ? 'partial' : 'complete',
      qualities,
    },
    points,
    caveat: helm
      ? 'Cumulative GitHub release asset counter for a configured Helm chart. Excludes OCI pulls and cannot identify installations.'
      : definition.caveat,
    comparison: {
      previousValue: null,
      absoluteChange: null,
      relativeChange: null,
      reason: 'Not compared.',
      kind: null,
      baselinePeriod: null,
    },
  };
}
function buildCards(
  r: Resource,
  b: Binding,
  rows: StoredObservation[],
  window: DateRange,
): MetricCard[] {
  if (
    (b.effectiveFrom && b.effectiveFrom > window.to) ||
    (b.effectiveTo && b.effectiveTo < window.from)
  )
    return [];
  const accepted = rows.filter(
    (o) =>
      o.from >= window.from &&
      o.to <= window.to &&
      allowed(o, b) &&
      primaryGroups(r, b).includes(o.group),
  );
  const buckets = new Map<
    string,
    {
      metric: string;
      dimensions: Record<string, string>;
      methodology: string;
      rows: StoredObservation[];
    }
  >();
  for (const o of accepted) {
    const dimensions = seriesDimensions(o, b);
    const key = JSON.stringify([
      o.metric,
      canonicalDimensions(dimensions),
      o.timezone,
      o.methodology,
    ]);
    const bucket = buckets.get(key) ?? {
      metric: o.metric,
      dimensions,
      methodology: o.methodology,
      rows: [],
    };
    bucket.rows.push(o);
    buckets.set(key, bucket);
  }
  for (const group of primaryGroups(r, b).filter((x) => groups(r).includes(x))) {
    for (const metric of groupMetrics[`${r.provider}:${group}`] ?? []) {
      if (r.provider === 'gsc' && r.searchScope === 'generativeAi' && metric === 'gsc.position')
        continue;
      if (!accepted.some((o) => o.metric === metric))
        buckets.set(metric, { metric, dimensions: {}, methodology: 'unavailable', rows: [] });
    }
  }
  return [...buckets.values()].map((x) =>
    summarize(r, b, x.metric, x.rows, window, x.dimensions, x.methodology),
  );
}
export async function projectReport(
  config: Config,
  store: Store,
  projectId: string,
  window: DateRange,
  now = new Date(),
): Promise<ProjectReport> {
  range(window.from, window.to);
  const project = config.projects.find((x) => x.id === projectId);
  if (!project) throw new PulseError('NOT_FOUND', 'Project was not found.');
  const prior = previous(window),
    cards: MetricCard[] = [],
    breakdowns: ProjectReport['breakdowns'] = [],
    warnings: string[] = [];
  const cache = new Map<string, StoredObservation[]>();
  const inspections = new Map<string, ProjectReport['inspections'][number]>();
  for (const binding of project.resources) {
    const resource = config.resources.find((r) => r.id === binding.resource)!;
    if (resource.provider === 'gsc') {
      if (resource.searchScope === 'generativeAi')
        warnings.push(
          `${resource.id}: generative AI is included in overall search performance; do not add these scopes or interpret it as all AI-platform traffic. Position and query data are unavailable.`,
        );
      for (const row of await store.inspections(resource.id, window)) {
        const url = new URL(row.url),
          date = row.inspectedAt.slice(0, 10);
        if (
          (!binding.effectiveFrom || date >= binding.effectiveFrom) &&
          (!binding.effectiveTo || date <= binding.effectiveTo) &&
          (!binding.scope?.hostname || binding.scope.hostname === url.hostname) &&
          (!binding.scope?.pathPrefix || pathMatches(url.pathname, binding.scope.pathPrefix))
        )
          inspections.set(row.id, row);
      }
    }
    if (!resource.enabled) {
      warnings.push(`${resource.id}: collection is disabled; retained history remains available.`);
    }
    let rows = cache.get(resource.id);
    if (!rows) {
      rows = await store.observations(resource.id, { from: prior.from, to: window.to });
      cache.set(resource.id, rows);
    }
    const current = buildCards(
      resource,
      binding,
      rows.filter((o) => o.to >= window.from),
      window,
    );
    const previousCards = buildCards(
      resource,
      binding,
      rows.filter((o) => o.to < window.from),
      prior,
    );
    for (const card of current) {
      const before = previousCards.find((p) => p.key === card.key && p.timezone === card.timezone);
      const observedOnly = (c: MetricCard) => c.coverage.qualities.every((q) => q === 'observed');
      const coversRequestedDates = (c: MetricCard, w: DateRange) =>
        c.coverage.expectedDays === daysBetween(w.from, w.to);
      if (card.metric === 'npm.version_downloads_7d') {
        card.comparison.reason =
          'Seven-day npm version snapshots can overlap. Compare complete daily downloads instead.';
      } else if (card.aggregation === 'none') {
        card.comparison.reason = 'This metric cannot be combined across source periods.';
      } else if (!observedOnly(card) || (before && !observedOnly(before))) {
        card.comparison.reason =
          'Provisional, sampled or provider-limited measurements are displayed, but do not support an unqualified trend comparison.';
      } else if (card.aggregation === 'latest') {
        const maxLag = config.settings.staleAfterHours / 24;
        const fresh = (c: MetricCard, w: DateRange) =>
          c.latestPeriod !== null && daysBetween(c.latestPeriod.to, w.to) - 1 <= maxLag;
        if (
          before &&
          card.value !== null &&
          before.value !== null &&
          fresh(card, window) &&
          fresh(before, prior) &&
          coversRequestedDates(card, window) &&
          coversRequestedDates(before, prior)
        ) {
          card.comparison = {
            previousValue: before.value,
            absoluteChange: card.value - before.value,
            relativeChange: null,
            reason: `Net change between snapshots dated ${before.latestPeriod!.to} and ${card.latestPeriod!.to}; not gross new users, stars or downloads.`,
            kind: 'net_change',
            baselinePeriod: before.latestPeriod,
          };
        } else {
          card.comparison.reason =
            'Net change needs matching snapshots near both period ends; stale snapshots and mapping boundaries are not a growth baseline.';
        }
      } else if (
        before &&
        before.value !== null &&
        card.value !== null &&
        before.coverage.status === 'complete' &&
        card.coverage.status === 'complete' &&
        coversRequestedDates(card, window) &&
        coversRequestedDates(before, prior)
      ) {
        card.comparison = {
          previousValue: before.value,
          absoluteChange: card.value - before.value,
          relativeChange:
            before.value >= 10 && card.aggregation === 'sum'
              ? (card.value - before.value) / before.value
              : null,
          reason:
            before.value < 10
              ? 'Absolute change only: the comparison baseline is small.'
              : 'Same metric, source scope, timezone and duration; correlation is not causation.',
          kind: 'period_change',
          baselinePeriod: prior,
        };
      } else {
        card.comparison.reason =
          'Insufficient comparable coverage or changed mapping duration. Missing periods are not treated as zero.';
      }
      cards.push(card);
    }
    // Breakdowns are separate dimensions of the same events, never extra totals.
    const details = rows.filter(
      (o) =>
        o.to >= window.from &&
        allowed(o, binding) &&
        (['referrers', 'paths', 'pages', 'queries'].includes(o.group) ||
          (resource.provider === 'matomo' &&
            resource.groups.includes('events') &&
            o.group === 'events' &&
            o.metric === 'matomo.events' &&
            resource.eventNames.includes(o.dimensions.event ?? ''))),
    );
    for (const o of details.slice(0, 2000))
      breakdowns.push({
        resourceId: o.resourceId,
        group: o.group,
        metric: o.metric,
        period: { from: o.from, to: o.to },
        dimensions: o.dimensions,
        value: o.value,
        quality: o.quality,
      });
    if (details.length > 2000)
      warnings.push(
        `${resource.id}: report detail display capped at 2,000 observations; stored data remains intact.`,
      );
    if (binding.scope)
      warnings.push(
        `${resource.id}: page-scoped attribution; visits and unique people are not reconstructed across project paths.`,
      );
    if (binding.allowShared)
      warnings.push(
        `${resource.id}: explicitly shared with other projects. Do not sum projects into a portfolio total.`,
      );
    if (current.some((x) => x.coverage.status !== 'complete'))
      warnings.push(
        `${resource.id}: some dates or metrics are unavailable; totals cover only observed buckets.`,
      );
    if (current.some((c) => c.coverage.qualities.some((q) => q !== 'observed'))) {
      warnings.push(
        `${resource.id}: some values are provisional, sampled or provider-limited; these values are not exact complete-population totals.`,
      );
    }
    const runs = await store.latestRuns(resource.id);
    for (const group of groups(resource)) {
      const latest = runs.find((x) => x.group === group);
      if (latest?.status === 'failed')
        warnings.push(
          `${resource.id}/${group}: latest refresh failed (${latest.code}); previous valid history is retained.`,
        );
    }
  }
  const duplicate = new Set<string>();
  for (const c of cards) {
    if (duplicate.has(c.key))
      warnings.push(
        'Effective mapping changes produce separate report segments; do not combine non-additive series.',
      );
    duplicate.add(c.key);
  }
  const report: Omit<ProjectReport, 'evidence'> = {
    schemaVersion: 1,
    project: { id: project.id, label: project.label, description: project.description },
    window,
    generatedAt: now.toISOString(),
    demo: config.demo,
    cards,
    breakdowns,
    inspections: [...inspections.values()],
    annotations: await store.annotations(
      [...new Set(project.resources.map((x) => x.resource))],
      window,
    ),
    warnings: [...new Set(warnings)],
  };
  const completed: ProjectReport = {
    ...report,
    resources: projectGraph(config, project.id),
    ...(project.websites?.length
      ? { websites: websiteAuthorities(project.websites, report.cards, window) }
      : {}),
    evidence: assessEvidence(report),
  };
  return {
    ...completed,
    investigation: investigateProject(completed, 20, completed.resources),
  };
}
export async function portfolio(config: Config, store: Store, window: DateRange, now = new Date()) {
  const reports = [];
  const snapshot = await store.reportingSnapshot(config, window);
  for (const p of config.projects)
    reports.push(await projectReport(config, snapshot, p.id, window, now));
  return {
    schemaVersion: 1,
    name: config.name,
    demo: config.demo,
    window,
    generatedAt: now.toISOString(),
    reports,
    warning:
      'Each metric retains its own source, date convention and meaning. There is no universal adoption or unique-user total.',
  };
}
export function markdownReport(report: ProjectReport): string {
  const lines = [
    `# ${report.project.label}`,
    ``,
    `${report.window.from} → ${report.window.to}${report.demo ? ' · SYNTHETIC DEMO' : ''}`,
    '',
    report.project.description,
    '',
    '## Interpretation',
    '',
    report.evidence.limitation,
    ...report.evidence.signals.map((signal) => `- ${signal.message}`),
    '',
    '| Metric | Resource | Value | Coverage |',
    '| --- | --- | ---: | --- |',
  ];
  for (const c of report.cards) {
    const value =
      c.value === null
        ? c.latestValue === null
          ? 'Unavailable'
          : `${c.latestValue} (latest source bucket only)`
        : String(c.value);
    lines.push(
      `| ${c.label.replaceAll('|', '/')} | ${c.resourceId} | ${value} | ${c.coverage.observedDays}/${c.coverage.expectedDays} dates; ${c.coverage.status} |`,
    );
  }
  if (report.investigation) {
    const prose = (value: string) =>
      value
        .replace(/[\r\n\t]/g, ' ')
        .replace(/[<>]/g, '')
        .replace(/([\\`*_{}\[\]#|])/g, '\\$1');
    lines.push('', '## What to verify next', '', prose(report.investigation.limitation));
    const printedLimits = new Set<string>();
    for (const finding of report.investigation.findings.slice(0, 5)) {
      lines.push('', '- ' + prose(finding.summary));
      for (const limit of finding.limitations) {
        if (!printedLimits.has(limit)) {
          printedLimits.add(limit);
          lines.push('  - Limit: ' + prose(limit));
        }
      }
      for (const check of finding.nextChecks) lines.push('  - Next check: ' + prose(check.text));
      for (const ref of finding.evidence)
        lines.push(
          '  - Evidence: ' +
            prose(
              ref.resourceId +
                ' / ' +
                (ref.metric ?? 'unavailable') +
                ' / ' +
                ref.window.from +
                ' to ' +
                ref.window.to,
            ),
        );
    }
    const omitted =
      report.investigation.omittedFindings + Math.max(0, report.investigation.findings.length - 5);
    if (omitted)
      lines.push(
        '',
        `${omitted} further leads omitted; the private investigation API accepts limit=1..100. The full report retains source metrics.`,
      );
  }
  if (report.websites?.length) {
    lines.push(
      '',
      '## Declared website source preferences',
      '',
      'These are owner-declared identities and source preferences, not verified unique visitors. Different providers are never summed.',
    );
    for (const site of report.websites)
      lines.push(
        '- ' +
          site.hostname +
          ': ' +
          site.status +
          '; preferred ' +
          (site.source ?? 'none') +
          '; source-specific pageviews: ' +
          (site.value ?? 'unavailable') +
          '. ' +
          site.reason,
      );
  }
  if (report.warnings.length)
    lines.push('', '## Data quality', ...report.warnings.map((x) => `- ${x}`));
  if (report.inspections.length) {
    lines.push(
      '',
      '## URL inspections',
      '',
      'Read-only indexed view; missing fields remain unknown. No index submission or live-page test.',
      '',
      '| URL | Inspected at (UTC) | Status | Verdict | Coverage | Declared canonical | Google canonical | Last crawl | Sitemaps | Error |',
      '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    );
    for (const row of report.inspections)
      lines.push(
        '| ' +
          [
            row.url,
            row.inspectedAt,
            row.status,
            row.verdict,
            row.coverageState,
            row.declaredCanonical,
            row.googleCanonical,
            row.lastCrawlTime,
            row.sitemaps?.join(', '),
            row.errorCode,
          ]
            .map((value) => (value ?? 'Unknown').replaceAll('|', '\\|').replace(/[\r\n]/g, ' '))
            .join(' | ') +
          ' |',
      );
  }
  lines.push('', 'No individual journeys or causal conversions are inferred.');
  return lines.join('\n');
}
