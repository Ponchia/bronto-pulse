import type { Resource } from '../config.js';
import type { Collected, Observation } from '../model.js';
import { PulseError, invariant } from '../errors.js';
import { days } from '../time.js';
import { array, coalesceCounts, number, object, safePath, safeUrl, text } from '../validation.js';
import { collected, entry, type CollectContext } from './context.js';
import { selfHostedJson } from '../selfhost/client.js';
import type { SelfHostedRead } from '../selfhost/policy.js';

type Matomo = Extract<Resource, { provider: 'matomo' }>;
type MatomoMethod = Extract<SelfHostedRead, { variant: 'matomo-selfhosted' }>['method'];

/** Aggregate archives only. No live visits, segments, user identifiers or arbitrary API methods. */
export async function collectMatomo(
  r: Matomo,
  group: string,
  ctx: CollectContext,
): Promise<Collected> {
  const methods: Record<string, MatomoMethod[]> = {
    traffic: ['VisitsSummary.get', 'Actions.get'],
    pages: ['Actions.getPageUrls'],
    referrers: ['Referrers.getWebsites'],
    events: ['Events.getAction'],
  };
  if (!r.groups.includes(group as Matomo['groups'][number]) || !methods[group])
    throw new PulseError('CONFIG', 'Unknown or disabled Matomo collection group.');
  const connection = ctx.config.connections.find((c) => c.id === r.connection);
  const limit = Math.min(ctx.config.settings.maxRows + 1, 10000);
  const observations: Observation[] = [];
  let rowCount = 0;
  const add = (metric: string, date: string, value: unknown, dimensions: Record<string, string>) =>
    observations.push({
      ...entry(
        metric,
        date,
        number(value, metric, true),
        { hostname: r.hostname, ...(r.pathPrefix ? { path: r.pathPrefix } : {}), ...dimensions },
        group === 'traffic' ? 'observed' : 'provider_limited',
        'matomo-native-day-aggregate-v1',
      ),
      timezone: r.timezone,
    });
  for (const date of days(ctx.window)) {
    for (const method of methods[group]!) {
      const response = await selfHostedJson(ctx, connection, {
        variant: 'matomo-selfhosted',
        siteId: r.siteId,
        date,
        method,
        limit,
      });
      if (
        response &&
        typeof response === 'object' &&
        !Array.isArray(response) &&
        (response as Record<string, unknown>).result === 'error'
      )
        throw new PulseError(
          'SCHEMA',
          'Matomo refused the fixed aggregate query. No upstream error retained.',
        );
      if (group === 'traffic') {
        // Matomo's fixed flat=1 wire format wraps scalar summaries in one row.
        // Accept the native object form too, but never merge multiple summary rows.
        const summary = Array.isArray(response) && response.length === 1 ? response[0] : response;
        const row = object(summary, 'Matomo daily summary');
        if (method === 'VisitsSummary.get') {
          add('matomo.visits', date, row.nb_visits, {});
          // Optional because restricted reports may suppress this estimate.
          // An omitted unique count is unavailable, never inferred from visits.
          if (row.nb_uniq_visitors !== undefined)
            add('matomo.visitors_daily', date, row.nb_uniq_visitors, {});
        } else add('matomo.pageviews', date, row.nb_pageviews, {});
        continue;
      }
      const rows = array(response, 'Matomo aggregate rows');
      rowCount += rows.length;
      if (rows.length >= limit || rowCount > ctx.config.settings.maxRows)
        throw new PulseError(
          'ROW_LIMIT',
          'Matomo aggregate rows may be truncated; narrow the collection window.',
        );
      for (const value of rows) {
        const row = object(value);
        if (group === 'pages') {
          const candidate = text(row.url ?? row.label, 'Matomo page', 2048);
          let path: string;
          if (candidate.startsWith('/')) path = safePath(candidate);
          else {
            const url = new URL(safeUrl(candidate));
            invariant(
              url.hostname === r.hostname,
              'Matomo returned a page outside the configured website.',
            );
            path = safePath(url.pathname);
          }
          if (r.pagePaths.includes(path)) add('matomo.pageviews', date, row.nb_hits, { path });
        } else if (group === 'referrers') {
          const label = text(row.label, 'Matomo referrer', 2048);
          const host = new URL(safeUrl(label.includes('://') ? label : 'https://' + label))
            .hostname;
          invariant(
            host.includes('.') && !host.includes(':'),
            'Matomo returned an invalid referrer host.',
          );
          add('matomo.referrer_visits', date, row.nb_visits, { referrer: host });
        } else {
          const action = text(row.label, 'Matomo event action', 160);
          // Ignore all unapproved actions before persisting any label or value.
          if (!r.eventNames.includes(action)) continue;
          // Events.getAction can encode the archived count as a decimal string.
          // Leave range and safe-integer checks to the shared metric validator.
          const count = row.nb_events;
          add(
            'matomo.events',
            date,
            typeof count === 'string' && /^\d+$/.test(count) ? Number(count) : count,
            { event: action },
          );
        }
      }
    }
  }
  return collected(
    ctx.window,
    coalesceCounts(observations),
    [
      'Aggregate Matomo reports only; no visitor records, user IDs, custom dimensions or person-level segments.',
      'Daily unique visitors are provider estimates, can be suppressed by restricted mode, and cannot be summed across dates, pages or sources.',
      'Page paths and event actions are explicitly allowlisted; query strings and fragments are discarded; referrers retain hostnames only.',
      'Detail reports may be rounded or limited by Matomo archive/privacy settings. Their rows are not complete site totals.',
      'Native daily periods use the explicitly configured Matomo site timezone: ' +
        r.timezone +
        '.',
    ],
    group === 'traffic' ? 'complete' : 'provider_limited',
  );
}
