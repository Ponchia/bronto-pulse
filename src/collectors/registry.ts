import type { Provider } from '../config.js';
import { BING_CRAWL_METRIC_KEYS, type MetricDefinition } from '../model.js';

/** Capabilities are declared, never inferred from a successful HTTP response. */
export interface ConnectorManifest {
  readonly id: Provider;
  readonly category: 'repository' | 'distribution' | 'website' | 'search' | 'product';
  readonly authentication:
    | 'selected-repository-or-public'
    | 'none'
    | 'read-only-token'
    | 'read-only-oauth-or-token'
    | 'api-key-or-oauth-read-methods'
    | 'selected-d1-or-token';
  readonly endpoints: readonly string[];
  readonly supportedRuntimes: readonly ('node' | 'worker')[];
  readonly groups: readonly string[];
  readonly metrics: readonly string[];
  readonly history:
    | 'bounded-daily'
    | 'rolling-and-snapshots'
    | 'daily-aggregate'
    | 'daily-and-snapshots'
    | 'snapshots';
  readonly defaultTimeZone: 'UTC' | 'America/Los_Angeles' | 'site';
  readonly providerOrigin: 'fixed' | 'binding';
  /**
   * Optional self-hosted variant (ADR 0004). It never widens `endpoints`:
   * the destination is an operator-declared hostname with a pinned address,
   * reachable only through the Node/OCI transport. `maturity` states what
   * has been proven; no real installation has been exercised yet.
   */
  readonly selfHosted?: {
    readonly variant: 'plausible-ce' | 'umami-selfhosted' | 'matomo-selfhosted';
    readonly read: string;
    readonly supportedRuntimes: readonly 'node'[];
    readonly destination: 'operator-hostname-with-pinned-address';
    readonly maturity: 'synthetic-tested-account-unverified';
  };
}

/**
 * Statically registered built-in adapters. The manifest powers discovery and
 * stable capability review, not arbitrary code loading or credential grants.
 * Runtime implementation and metric definitions remain separate contracts.
 */
export const CONNECTOR_CATALOG: Readonly<Record<Provider, ConnectorManifest>> = Object.freeze({
  github: {
    id: 'github',
    category: 'repository',
    authentication: 'selected-repository-or-public',
    endpoints: ['https://api.github.com'],
    supportedRuntimes: ['node', 'worker'],
    groups: ['repository', 'views', 'clones', 'referrers', 'paths', 'releases'],
    metrics: [
      'github.views',
      'github.unique_viewers',
      'github.clones',
      'github.unique_cloners',
      'github.stars',
      'github.subscribers',
      'github.forks',
      'github.open_issues',
      'github.referral_views',
      'github.path_views',
      'github.release_downloads',
    ],
    history: 'rolling-and-snapshots',
    defaultTimeZone: 'UTC',
    providerOrigin: 'fixed',
  },
  npm: {
    id: 'npm',
    category: 'distribution',
    authentication: 'none',
    endpoints: ['https://api.npmjs.org'],
    supportedRuntimes: ['node', 'worker'],
    groups: ['downloads', 'versions'],
    metrics: ['npm.downloads', 'npm.version_downloads_7d'],
    history: 'daily-and-snapshots',
    defaultTimeZone: 'UTC',
    providerOrigin: 'fixed',
  },
  artifacthub: {
    id: 'artifacthub',
    category: 'distribution',
    authentication: 'none',
    endpoints: ['https://artifacthub.io'],
    supportedRuntimes: ['node', 'worker'],
    groups: ['views', 'stars'],
    metrics: ['artifacthub.views', 'artifacthub.stars'],
    history: 'daily-and-snapshots',
    defaultTimeZone: 'UTC',
    providerOrigin: 'fixed',
  },
  dockerhub: {
    id: 'dockerhub',
    category: 'distribution',
    authentication: 'none',
    endpoints: ['https://hub.docker.com'],
    supportedRuntimes: ['node', 'worker'],
    groups: ['repository'],
    metrics: ['dockerhub.pulls', 'dockerhub.stars'],
    history: 'snapshots',
    defaultTimeZone: 'UTC',
    providerOrigin: 'fixed',
  },
  pypi: {
    id: 'pypi',
    category: 'distribution',
    authentication: 'none',
    endpoints: ['https://pypistats.org'],
    supportedRuntimes: ['node', 'worker'],
    groups: ['downloads'],
    metrics: ['pypi.downloads'],
    history: 'bounded-daily',
    defaultTimeZone: 'UTC',
    providerOrigin: 'fixed',
  },
  cloudflare: {
    id: 'cloudflare',
    category: 'website',
    authentication: 'read-only-token',
    endpoints: ['https://api.cloudflare.com'],
    supportedRuntimes: ['node', 'worker'],
    groups: ['totals', 'pages', 'referrers', 'performance', 'vitals'],
    metrics: [
      'cloudflare.pageviews',
      'cloudflare.visits',
      'cloudflare.load_p75',
      'cloudflare.lcp_p75',
      'cloudflare.inp_p75',
      'cloudflare.cls_p75',
    ],
    history: 'bounded-daily',
    defaultTimeZone: 'UTC',
    providerOrigin: 'fixed',
  },
  gsc: {
    id: 'gsc',
    category: 'search',
    authentication: 'read-only-oauth-or-token',
    endpoints: ['https://www.googleapis.com', 'https://searchconsole.googleapis.com'],
    supportedRuntimes: ['node', 'worker'],
    groups: ['totals', 'pages', 'queries'],
    metrics: ['gsc.clicks', 'gsc.impressions', 'gsc.ctr', 'gsc.position'],
    history: 'bounded-daily',
    defaultTimeZone: 'America/Los_Angeles',
    providerOrigin: 'fixed',
  },
  bing: {
    id: 'bing',
    category: 'search',
    authentication: 'api-key-or-oauth-read-methods',
    endpoints: ['https://ssl.bing.com', 'https://www.bing.com'],
    supportedRuntimes: ['node', 'worker'],
    groups: ['totals', 'pages', 'queries', 'crawl'],
    metrics: [
      'bing.clicks',
      'bing.impressions',
      'bing.ctr',
      'bing.position',
      ...BING_CRAWL_METRIC_KEYS,
    ],
    history: 'bounded-daily',
    defaultTimeZone: 'site',
    providerOrigin: 'fixed',
  },
  matomo: {
    id: 'matomo',
    category: 'website',
    authentication: 'read-only-token',
    endpoints: [],
    supportedRuntimes: ['node'],
    groups: ['traffic', 'pages', 'referrers', 'events'],
    metrics: [
      'matomo.pageviews',
      'matomo.visits',
      'matomo.visitors_daily',
      'matomo.referrer_visits',
      'matomo.events',
    ],
    history: 'bounded-daily',
    defaultTimeZone: 'site',
    providerOrigin: 'binding',
    selfHosted: {
      variant: 'matomo-selfhosted',
      read: 'POST /index.php (five fixed aggregate report methods)',
      supportedRuntimes: ['node'],
      destination: 'operator-hostname-with-pinned-address',
      maturity: 'synthetic-tested-account-unverified',
    },
  },
  sense6: {
    id: 'sense6',
    category: 'product',
    authentication: 'selected-d1-or-token',
    endpoints: ['https://api.cloudflare.com'],
    supportedRuntimes: ['node', 'worker'],
    groups: ['activity'],
    metrics: [
      'sense6.site_loaded',
      'sense6.test_viewed',
      'sense6.test_started',
      'sense6.test_completed',
      'sense6.report_downloaded',
    ],
    history: 'daily-aggregate',
    defaultTimeZone: 'UTC',
    providerOrigin: 'binding',
  },
  plausible: {
    id: 'plausible',
    category: 'website',
    authentication: 'read-only-token',
    endpoints: ['https://plausible.io'],
    supportedRuntimes: ['node', 'worker'],
    groups: ['traffic'],
    metrics: ['plausible.pageviews', 'plausible.visitors_daily'],
    history: 'bounded-daily',
    defaultTimeZone: 'site',
    providerOrigin: 'fixed',
    selfHosted: {
      variant: 'plausible-ce',
      read: 'POST /api/v2/query',
      supportedRuntimes: ['node'],
      destination: 'operator-hostname-with-pinned-address',
      maturity: 'synthetic-tested-account-unverified',
    },
  },
  umami: {
    id: 'umami',
    category: 'website',
    authentication: 'read-only-token',
    endpoints: ['https://api.umami.is'],
    supportedRuntimes: ['node', 'worker'],
    groups: ['traffic'],
    metrics: ['umami.pageviews', 'umami.sessions_daily'],
    history: 'bounded-daily',
    defaultTimeZone: 'UTC',
    providerOrigin: 'fixed',
    selfHosted: {
      variant: 'umami-selfhosted',
      read: 'GET /api/websites/{websiteId}/pageviews',
      supportedRuntimes: ['node'],
      destination: 'operator-hostname-with-pinned-address',
      maturity: 'synthetic-tested-account-unverified',
    },
  },
});
export function hasConnector(id: string): id is Provider {
  return Object.hasOwn(CONNECTOR_CATALOG, id);
}
export function connectorCatalog(): ConnectorManifest[] {
  return Object.values(CONNECTOR_CATALOG).map((value) => ({
    ...value,
    endpoints: [...value.endpoints],
    supportedRuntimes: [...value.supportedRuntimes],
    groups: [...value.groups],
    metrics: [...value.metrics],
    ...(value.selfHosted
      ? {
          selfHosted: {
            ...value.selfHosted,
            supportedRuntimes: [...value.selfHosted.supportedRuntimes],
          },
        }
      : {}),
  }));
}
/** Every declared metric must have one compatible aggregation contract. */
export function connectorMetricContracts(
  metrics: Readonly<Record<string, MetricDefinition>>,
): boolean {
  const seen = new Set<string>();
  for (const def of Object.values(CONNECTOR_CATALOG)) {
    for (const metric of def.metrics) {
      if (seen.has(metric) || !metrics[metric]) return false;
      seen.add(metric);
    }
  }
  return Object.keys(metrics).every((metric) => seen.has(metric));
}
