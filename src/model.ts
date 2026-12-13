import type { DateRange } from './time.js';
export type Quality = 'observed' | 'provisional' | 'sampled' | 'provider_limited' | 'top_n';
export type WindowKind = 'daily' | 'rolling' | 'snapshot';
export type Dimensions = Record<string, string>;
export interface Observation {
  metric: string;
  from: string;
  to: string;
  timezone: string;
  kind: WindowKind;
  dimensions: Dimensions;
  value: number;
  numerator?: number;
  denominator?: number;
  quality: Quality;
  methodology: string;
}
export interface Annotation {
  id: string;
  resourceId: string;
  date: string;
  title: string;
  url?: string;
  kind: 'release' | 'note';
}
export interface Collected {
  observations: Observation[];
  annotations?: Annotation[];
  range: DateRange;
  notes: string[];
  completeness: 'complete' | 'provider_limited' | 'top_n';
  identity?: string;
}
export interface StoredObservation extends Observation {
  resourceId: string;
  group: string;
  collectedAt: string;
  runId: string;
}
export interface Run {
  id: string;
  resourceId: string;
  group: string;
  from: string;
  to: string;
  status: 'running' | 'success' | 'failed' | 'skipped';
  startedAt: string;
  finishedAt: string | null;
  rows: number;
  requests: number;
  code: string | null;
  message: string | null;
  notes: string[];
  completeness: Collected['completeness'] | null;
}
export interface MetricDefinition {
  key: string;
  label: string;
  unit: string;
  aggregation: 'sum' | 'latest' | 'none' | 'weighted_mean' | 'ratio';
  caveat: string;
}
const m = (
  key: string,
  label: string,
  unit: string,
  aggregation: MetricDefinition['aggregation'],
  caveat = '',
): MetricDefinition => ({ key, label, unit, aggregation, caveat });
const bingCrawlMetrics: readonly MetricDefinition[] = [
  m(
    'bing.crawled_pages',
    'Pages crawled on source day (Bing)',
    'pages',
    'none',
    'Provider count for the displayed native source day. Counts and classifications can persist across dates; no period sum, unique-URL or visitor interpretation.',
  ),
  m(
    'bing.crawl_errors',
    'Crawl errors on source day (Bing)',
    'errors',
    'none',
    'Provider count for the displayed native source day. Counts and classifications can persist across dates; no period sum, unique-URL or visitor interpretation.',
  ),
  m(
    'bing.indexed_pages',
    'Indexed pages (Bing)',
    'pages',
    'latest',
    'Latest provider inventory within the selected range. Never sum across dates or add to search clicks or visitor counts.',
  ),
  m(
    'bing.inbound_links',
    'Inbound links (Bing)',
    'links',
    'latest',
    'Latest provider inventory within the selected range. Never sum across dates or add to search clicks or visitor counts.',
  ),
  m(
    'bing.crawl_http_2xx',
    'Pages with HTTP 2xx (Bing)',
    'pages',
    'none',
    'Provider count for the displayed native source day. Counts and classifications can persist across dates; no period sum, unique-URL or visitor interpretation.',
  ),
  m(
    'bing.crawl_http_301',
    'Pages with HTTP 301 (Bing)',
    'pages',
    'none',
    'Provider count for the displayed native source day. Counts and classifications can persist across dates; no period sum, unique-URL or visitor interpretation.',
  ),
  m(
    'bing.crawl_http_302',
    'Pages with HTTP 302 (Bing)',
    'pages',
    'none',
    'Provider count for the displayed native source day. Counts and classifications can persist across dates; no period sum, unique-URL or visitor interpretation.',
  ),
  m(
    'bing.crawl_http_4xx',
    'Pages with HTTP 4xx (Bing)',
    'pages',
    'none',
    'Provider count for the displayed native source day. Counts and classifications can persist across dates; no period sum, unique-URL or visitor interpretation.',
  ),
  m(
    'bing.crawl_http_5xx',
    'Pages with HTTP 5xx (Bing)',
    'pages',
    'none',
    'Provider count for the displayed native source day. Counts and classifications can persist across dates; no period sum, unique-URL or visitor interpretation.',
  ),
  m(
    'bing.crawl_other_codes',
    'Pages with other response codes (Bing)',
    'pages',
    'none',
    'Provider count for the displayed native source day. Counts and classifications can persist across dates; no period sum, unique-URL or visitor interpretation.',
  ),
  m(
    'bing.crawl_robots_blocked',
    'Pages blocked by robots.txt (Bing)',
    'pages',
    'none',
    'Provider count for the displayed native source day. Counts and classifications can persist across dates; no period sum, unique-URL or visitor interpretation.',
  ),
  m(
    'bing.crawl_timeouts',
    'Crawl connection timeouts (Bing)',
    'errors',
    'none',
    'Provider count for the displayed native source day. Counts and classifications can persist across dates; no period sum, unique-URL or visitor interpretation.',
  ),
  m(
    'bing.crawl_dns_failures',
    'Crawl DNS failures (Bing)',
    'errors',
    'none',
    'Provider count for the displayed native source day. Counts and classifications can persist across dates; no period sum, unique-URL or visitor interpretation.',
  ),
  m(
    'bing.crawl_malware',
    'Pages flagged for malware (Bing)',
    'pages',
    'none',
    'Provider count for the displayed native source day. Counts and classifications can persist across dates; no period sum, unique-URL or visitor interpretation.',
  ),
];
export const BING_CRAWL_METRIC_KEYS: readonly string[] = Object.freeze(
  bingCrawlMetrics.map((metric) => metric.key),
);
export const METRICS: Readonly<Record<string, MetricDefinition>> = Object.freeze(
  Object.fromEntries(
    [
      m(
        'github.views',
        'Repository views',
        'views',
        'sum',
        'Provider-reported views, not verified human interest. Referrers do not establish who or what made a request.',
      ),
      m(
        'github.unique_viewers',
        'Unique viewers within each source day',
        'viewers',
        'none',
        'Daily unique counts cannot be added into period-wide unique people.',
      ),
      m(
        'github.clones',
        'Repository clones',
        'clones',
        'sum',
        'Includes automation; not an adoption or people count.',
      ),
      m(
        'github.unique_cloners',
        'Unique cloners within each source day',
        'cloners',
        'none',
        'No deduplication across dates or repositories.',
      ),
      m(
        'github.stars',
        'Stars at collection',
        'stars',
        'latest',
        'A snapshot. Differences are net changes, not gross new stargazers.',
      ),
      m('github.forks', 'Forks at collection', 'forks', 'latest'),
      m(
        'github.subscribers',
        'Repository watchers',
        'subscriptions',
        'latest',
        'Notification subscribers at collection time. GitHub watchers_count is a star count and is never substituted.',
      ),
      m(
        'npm.version_downloads_7d',
        'Downloads per version, last seven days',
        'downloads',
        'latest',
        'Snapshot of npm’s trailing week. Windows overlap and are already represented in package-level downloads.',
      ),
      m(
        'pypi.downloads',
        'PyPI downloads excluding known mirrors',
        'downloads',
        'sum',
        'Daily PyPI Stats counts excluding known mirrors. Includes CI and repeat downloads.',
      ),
      m(
        'dockerhub.pulls',
        'Docker Hub pulls at collection',
        'pulls',
        'latest',
        'Repository counter across tags. Pulls can include automation and do not establish deployment.',
      ),
      m(
        'dockerhub.stars',
        'Docker Hub stars',
        'stars',
        'latest',
        'Repository stars at collection time.',
      ),
      m(
        'artifacthub.views',
        'Artifact Hub listing views',
        'views',
        'sum',
        'Daily package views across listed versions. Missing dates are unknown. Views are neither chart downloads nor installations.',
      ),
      m(
        'artifacthub.stars',
        'Artifact Hub stars',
        'stars',
        'latest',
        'Interest in the package listing at collection time.',
      ),
      m(
        'github.open_issues',
        'Open issues and pull requests',
        'items',
        'latest',
        'GitHub open_issues_count includes pull requests.',
      ),
      m(
        'github.referral_views',
        'Top-ten referrer views, rolling 14 days',
        'views',
        'none',
        'Overlapping rolling snapshots must never be added together.',
      ),
      m(
        'github.path_views',
        'Top-ten repository paths, rolling 14 days',
        'views',
        'none',
        'Top ten only; not a daily or complete path series.',
      ),
      m(
        'github.release_downloads',
        'Release asset downloads at collection',
        'downloads',
        'latest',
        'Snapshot per asset; includes automated downloads.',
      ),
      m(
        'npm.downloads',
        'Package downloads',
        'downloads',
        'sum',
        'Includes CI, repeat installations and automated downloads. Not unique users.',
      ),
      m(
        'plausible.pageviews',
        'Plausible pageviews',
        'pageviews',
        'sum',
        'Native Plausible pageview events in the configured site timezone. Do not combine with another website analytics provider.',
      ),
      m(
        'plausible.visitors_daily',
        'Plausible daily visitors',
        'visitors',
        'none',
        'Per-day source-defined unique visitors; distinct days and other providers must not be summed into people.',
      ),
      m(
        'umami.pageviews',
        'Umami pageviews',
        'pageviews',
        'sum',
        'Umami-tracked pageviews in UTC. Do not add to Cloudflare or Plausible measurements of the same site.',
      ),
      m(
        'umami.sessions_daily',
        'Umami daily sessions',
        'sessions',
        'none',
        'Daily distinct session identifiers, Umami’s visitor measure, not its visit count. The stored metric name and unit are retained for compatibility; never sum days or infer verified people.',
      ),
      m(
        'matomo.pageviews',
        'Matomo pageviews',
        'pageviews',
        'sum',
        'Aggregate tracked pageview events in the native site calendar. Page details can be rounded or archive-limited; never combine sources.',
      ),
      m(
        'matomo.visits',
        'Matomo visits',
        'visits',
        'sum',
        'Provider-defined visits, affected by cookieless recognition, filtering and repeat use. Not verified people.',
      ),
      m(
        'matomo.visitors_daily',
        'Matomo daily visitor estimate',
        'visitors',
        'none',
        'A source-day estimate that may be suppressed by restricted mode. Never sum days, pages or sources into people.',
      ),
      m(
        'matomo.referrer_visits',
        'Matomo referring-website visits',
        'visits',
        'sum',
        'Host-only website-referrer breakdown. Direct traffic and stripped referrers are absent; not an AI citation count.',
      ),
      m(
        'matomo.events',
        'Matomo approved actions',
        'events',
        'sum',
        'Aggregate counts of explicitly approved actions, including repeats. No private form values or journal content.',
      ),
      m(
        'cloudflare.pageviews',
        'Website pageviews',
        'pageviews',
        'sum',
        'Provider-reported RUM; blocked beacons and bots affect coverage. Sampling metadata is preserved, never scaled blindly.',
      ),
      m(
        'cloudflare.visits',
        'Website visits (Cloudflare definition)',
        'visits',
        'sum',
        'External/direct entrances under the provider definition, not unique people or per-project sessions.',
      ),
      m(
        'cloudflare.load_p75',
        'Page load time p75',
        'ms',
        'none',
        'Percentiles across days cannot be averaged into a period percentile.',
      ),
      m(
        'cloudflare.lcp_p75',
        'Largest Contentful Paint p75',
        'ms',
        'none',
        'Only sample-supported field measurements. Daily percentiles are non-additive.',
      ),
      m(
        'cloudflare.inp_p75',
        'Interaction to Next Paint p75',
        'ms',
        'none',
        'No sample is unavailable, not zero.',
      ),
      m('cloudflare.cls_p75', 'Cumulative Layout Shift p75', 'score', 'none'),
      m(
        'gsc.clicks',
        'Search clicks',
        'clicks',
        'sum',
        'Property totals and canonical-page breakdowns are separate query scopes.',
      ),
      m(
        'gsc.impressions',
        'Search impressions',
        'impressions',
        'sum',
        'Search Console may omit low-volume data and return only top rows.',
      ),
      m(
        'gsc.ctr',
        'Search click-through rate',
        'ratio',
        'ratio',
        'Computed from clicks and impressions within the identical query scope.',
      ),
      m(
        'gsc.position',
        'Average search position',
        'position',
        'weighted_mean',
        'Impression-weighted only within identical source aggregation and search type.',
      ),
      m(
        'bing.clicks',
        'Bing search clicks',
        'clicks',
        'sum',
        'Property and top-page/query scopes stay separate. Bing may include web, chat and other verticals; no distinct AI-citation measure.',
      ),
      m(
        'bing.impressions',
        'Bing search impressions',
        'impressions',
        'sum',
        'Provider-available dates only; top detail is limited and refreshed weekly. Missing dates are not zero.',
      ),
      m(
        'bing.ctr',
        'Bing search click-through rate',
        'ratio',
        'ratio',
        'Clicks divided by impressions within an identical native-day source scope.',
      ),
      m(
        'bing.position',
        'Bing average impression position',
        'position',
        'weighted_mean',
        'Impression-weighted within the same top-page/query scope; not average click position.',
      ),
      ...bingCrawlMetrics,
      ...['site_loaded', 'test_viewed', 'test_started', 'test_completed', 'report_downloaded'].map(
        (x) =>
          m(
            `sense6.${x}`,
            x.replaceAll('_', ' '),
            'events',
            'sum',
            'Anonymous activity totals. Repeats and bots are not deduplicated into people.',
          ),
      ),
    ].map((x) => [x.key, x]),
  ),
);
export function canonicalDimensions(d: Dimensions): string {
  return JSON.stringify(
    Object.fromEntries(Object.entries(d).sort(([a], [b]) => a.localeCompare(b))),
  );
}
export function observationKey(o: Observation): string {
  return JSON.stringify([
    o.metric,
    o.from,
    o.to,
    o.timezone,
    o.kind,
    canonicalDimensions(o.dimensions),
    o.methodology,
  ]);
}
