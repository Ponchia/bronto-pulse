import type { Config } from './config.js';
import type { Store } from './storage/store.js';
import { projectReport, type MetricCard } from './report.js';
import { dateInZone, reportRange } from './time.js';

function compact(card: MetricCard) {
  const {
    resourceId,
    provider,
    metric,
    dimensions,
    label,
    unit,
    timezone,
    scope,
    methodology,
    latestPeriod,
    caveat,
  } = card;
  const snapshot = card.aggregation === 'latest';
  const dailyDetail = card.aggregation === 'none';
  return {
    resourceId,
    provider,
    metric,
    label,
    dimensions,
    unit,
    scope,
    timezone,
    methodology,
    kind: snapshot ? 'snapshot' : dailyDetail ? 'last_observed_day' : 'window',
    value: dailyDetail ? card.latestValue : card.value,
    latestPeriod,
    observedDays: card.coverage.observedDays,
    expectedDays: card.coverage.expectedDays,
    quality: card.coverage.qualities,
    coverage: card.coverage.status,
    caveat,
  };
}

/** A read-only index of evidence. No cross-provider totals or raw search terms. */
export async function channelReview(
  config: Config,
  store: Store,
  projectId: string,
  days = 28,
  now = new Date(),
) {
  const window = reportRange({ days }, now);
  const completed = await projectReport(config, store, projectId, window, now);
  // Include today's counters without shortening or polluting the completed daily window.
  const asOf = dateInZone(now);
  const current = await projectReport(config, store, projectId, { from: asOf, to: asOf }, now);
  const latest = current.cards.filter(
    (card) => card.aggregation === 'latest' && card.value !== null,
  );
  const updated = new Set(
    latest.map((card) => JSON.stringify([card.resourceId, card.metric, card.scope])),
  );
  const cards = [
    ...completed.cards.filter(
      (card) =>
        card.aggregation !== 'latest' ||
        !updated.has(JSON.stringify([card.resourceId, card.metric, card.scope])),
    ),
    ...latest,
  ];
  return {
    schemaVersion: 1,
    project: completed.project,
    demo: completed.demo,
    window,
    asOf,
    search: cards.filter((c) => c.provider === 'gsc' || c.provider === 'bing').map(compact),
    distribution: cards
      .filter(
        (c) =>
          c.evidenceClass === 'distribution' ||
          ['npm', 'artifacthub', 'dockerhub', 'pypi'].includes(c.provider),
      )
      .map(compact),
    repository: cards
      .filter((c) => c.provider === 'github' && c.evidenceClass !== 'distribution')
      .map(compact),
    other: cards
      .filter(
        (c) =>
          !['npm', 'github', 'pypi', 'dockerhub', 'artifacthub', 'bing', 'gsc'].includes(
            c.provider,
          ),
      )
      .map(compact),
    warnings: completed.warnings,
    guidance:
      'Keep sources separate. Google AI is a subset of overall search. Archive downloads, listing views and registry pulls do not establish installations.',
  };
}
export function formatChannels(review: Awaited<ReturnType<typeof channelReview>>) {
  const lines = [
    `${review.demo ? 'SYNTHETIC DEMO · ' : ''}${review.project.label} · ${review.window.from} to ${review.window.to} · counters through ${review.asOf}`,
  ];
  for (const section of ['search', 'distribution', 'repository', 'other'] as const) {
    if (!review[section].length) continue;
    lines.push('', section.toUpperCase());
    for (const item of review[section]) {
      const label =
        item.dimensions.asset && !item.label.includes(item.dimensions.asset)
          ? item.label + ' · ' + item.dimensions.asset
          : item.label;
      const period =
        item.kind === 'window'
          ? `${item.observedDays}/${item.expectedDays} days`
          : `${item.kind === 'snapshot' ? 'snapshot' : 'daily value'} ${item.latestPeriod?.to ?? 'unavailable'}`;
      const display =
        item.value === null
          ? '—'
          : item.unit === 'ratio'
            ? `${(100 * item.value).toFixed(2)}%`
            : `${Number(item.value.toFixed(2))} ${item.unit}`;
      lines.push(
        `${item.resourceId} · ${label}  ${display}  (${period} · ${item.timezone}${item.quality.length ? ' · ' + item.quality.join(', ') : ''})`,
      );
    }
  }
  return [...lines, '', ...review.warnings, review.guidance].join('\n');
}
