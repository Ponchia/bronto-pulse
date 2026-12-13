import { evaluateDailyCountEvidence } from '../evidence-compatibility.js';
import type { MetricCard, ProjectReport } from '../report.js';
import { dateInZone, days, type DateRange } from '../time.js';

function period(card: MetricCard | undefined, window: DateRange, now: Date) {
  if (!card) return { value: null, reason: 'No matching series in this window.', observedDays: 0 };
  const decision = evaluateDailyCountEvidence(card, days(window));
  const reason =
    window.to >= dateInZone(now, card.timezone)
      ? 'This window has not ended in the source timezone.'
      : (decision.issues[0]?.message ?? null);
  return {
    value: reason === null ? card.value : null,
    reason,
    observedDays: card.coverage.observedDays,
    quality: card.coverage.qualities,
    latestCollectedAt: card.latestCollectedAt,
    timezone: card.timezone,
  };
}

/** Match only the same source, dimensions and method. Never compare two collectors. */
export function compareRelease(
  before: ProjectReport,
  after: ProjectReport,
  now: Date,
  filter: { resourceId?: string; metric?: string },
) {
  const index = (report: ProjectReport) =>
    new Map(
      report.cards
        .filter(
          (card) =>
            (!filter.resourceId || card.resourceId === filter.resourceId) &&
            (!filter.metric || card.metric === filter.metric),
        )
        .map((card) => [card.key, card]),
    );
  const a = index(before),
    b = index(after);
  return [...new Set([...a.keys(), ...b.keys()])].sort().map((key) => {
    const first = a.get(key),
      last = b.get(key);
    const card = first ?? last!;
    const left = period(first, before.window, now),
      right = period(last, after.window, now);
    const reason =
      left.reason ??
      right.reason ??
      (first?.timezone !== last?.timezone ||
      first?.unit !== last?.unit ||
      JSON.stringify(first?.scope) !== JSON.stringify(last?.scope)
        ? 'Source calendar, unit or scope changed.'
        : null);
    const change =
      !reason && left.value !== null && right.value !== null ? right.value - left.value : null;
    return {
      seriesKey: key,
      resourceId: card.resourceId,
      metric: card.metric,
      label: card.label,
      unit: card.unit,
      methodology: card.methodology,
      scope: card.scope,
      caveat: card.caveat,
      before: left,
      after: right,
      absoluteChange: change,
      relativeChange:
        change !== null && left.value !== null && left.value > 0 ? change / left.value : null,
      reason,
    };
  });
}
