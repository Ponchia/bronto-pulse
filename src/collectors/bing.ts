import type { Resource } from '../config.js';
import { canonicalDimensions, type Collected, type Observation } from '../model.js';
import { PulseError, invariant } from '../errors.js';
import { contains, dateInZone, day } from '../time.js';
import { array, number, object, safePath, safeUrl, text } from '../validation.js';
import { collected, entry, token, type CollectContext } from './context.js';

type Bing = Extract<Resource, { provider: 'bing' }>;

/** Preserve WCF native dates: explicit offsets, or UTC midnight with a declared UTC calendar. */
export function bingSourceDay(value: unknown, timezone: string): string {
  const raw = text(value, 'Bing source date', 80);
  const match = /^\/Date\((\d{1,15})(?:([+-])(\d{2})(\d{2}))?\)\/$/.exec(raw);
  invariant(Boolean(match), 'Bing source date encoding is invalid.');
  invariant(
    Boolean(match![2]) || timezone === 'UTC',
    'Offset-free Bing dates require the verified UTC source calendar.',
  );
  const epoch = Number(match![1]),
    hours = Number(match![3] ?? 0),
    minutes = Number(match![4] ?? 0);
  invariant(
    Number.isSafeInteger(epoch) && hours <= 14 && minutes < 60,
    'Bing source date offset is invalid.',
  );
  const offset = (match![2] === '+' ? 1 : -1) * (hours * 60 + minutes) * 60000;
  const local = new Date(epoch + offset);
  invariant(Number.isFinite(local.getTime()), 'Bing source date is invalid.');
  const iso = local.toISOString();
  invariant(
    iso.slice(11) === '00:00:00.000Z',
    'Bing source period is not a native daily boundary.',
  );
  const date = day(iso.slice(0, 10));
  const wall = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(epoch));
  invariant(
    dateInZone(new Date(epoch), timezone) === date && wall === '00:00:00',
    'Bing native day disagrees with the configured source timezone.',
  );
  return date;
}

/** Fixed REST JSON read methods only; no submission, indexing writes or AI-citation inference. */
export async function collectBing(r: Bing, group: string, ctx: CollectContext): Promise<Collected> {
  const method = (
    {
      totals: 'GetRankAndTrafficStats',
      pages: 'GetPageStats',
      queries: 'GetQueryStats',
      crawl: 'GetCrawlStats',
    } as Record<string, string>
  )[group];
  if (
    !method ||
    (group === 'pages' && !r.collectPages) ||
    (group === 'queries' && !r.collectQueries) ||
    (group === 'crawl' && !r.collectCrawlStats)
  )
    throw new PulseError('CONFIG', 'Unknown or disabled Bing collection group.');
  const connection = ctx.config.connections.find((c) => c.id === r.connection);
  const credential = await token(r, ctx);
  const params = new URLSearchParams({ siteUrl: r.siteUrl });
  const apiKey = Boolean(connection?.apiKeyEnv);
  if (apiKey) params.set('apikey', credential);
  const response = object(
    await ctx.http.json(
      'https://' +
        (apiKey ? 'ssl.bing.com' : 'www.bing.com') +
        '/webmaster/api.svc/json/' +
        method +
        '?' +
        params,
      {
        headers: {
          Accept: 'application/json',
          ...(apiKey ? {} : { Authorization: 'Bearer ' + credential }),
        },
      },
    ),
  );
  if (response.ErrorCode !== undefined || response.ErrorMessage !== undefined)
    throw new PulseError(
      'SCHEMA',
      'Bing refused the fixed statistics query. No upstream error retained.',
    );
  const rows = array(response.d, 'Bing statistics');
  if (rows.length > ctx.config.settings.maxRows)
    throw new PulseError('ROW_LIMIT', 'Bing statistics exceed the configured row budget.');
  if (group === 'crawl') return crawlStatistics(rows, r, ctx);
  const observations: Observation[] = [];
  const records = new Map<
    string,
    {
      date: string;
      dimensions: Record<string, string>;
      clicks: number;
      impressions: number;
      positionWeight: number;
      positionImpressions: number;
    }
  >();
  const seen = new Set<string>();
  for (const value of rows) {
    const row = object(value);
    const date = bingSourceDay(row.Date, r.timezone);
    if (!contains(ctx.window, date)) continue;
    const dimensions: Record<string, string> = {
      aggregation: group === 'totals' ? 'property' : group,
    };
    if (group === 'pages') {
      const url = new URL(safeUrl(row.Query));
      dimensions.hostname = url.hostname;
      dimensions.path = safePath(url.pathname);
    } else if (group === 'queries') dimensions.query = text(row.Query, 'Bing query', 1000);
    const rawIdentity = JSON.stringify([date, group === 'totals' ? '' : row.Query]);
    invariant(!seen.has(rawIdentity), 'Bing returned duplicate source-date statistics.');
    seen.add(rawIdentity);
    const clicks = number(row.Clicks, 'Bing clicks', true);
    const impressions = number(row.Impressions, 'Bing impressions', true);
    const position =
      group !== 'totals' && row.AvgImpressionPosition !== undefined
        ? number(row.AvgImpressionPosition, 'Bing impression position')
        : undefined;
    const key = date + canonicalDimensions(dimensions);
    const old = records.get(key);
    if (old) {
      old.clicks += clicks;
      old.impressions += impressions;
      old.positionWeight += (position ?? 0) * impressions;
      old.positionImpressions += position === undefined ? 0 : impressions;
    } else
      records.set(key, {
        date,
        dimensions,
        clicks,
        impressions,
        positionWeight: (position ?? 0) * impressions,
        positionImpressions: position === undefined ? 0 : impressions,
      });
  }
  for (const row of records.values()) {
    const base = (metric: string, count: number): Observation => ({
      ...entry(
        metric,
        row.date,
        count,
        row.dimensions,
        'provider_limited',
        'bing-rest-native-daily-v1',
      ),
      timezone: r.timezone,
    });
    observations.push(base('bing.clicks', row.clicks), base('bing.impressions', row.impressions));
    if (row.impressions > 0) {
      observations.push({
        ...base('bing.ctr', row.clicks / row.impressions),
        numerator: row.clicks,
        denominator: row.impressions,
      });
      // A mean with missing components must not pretend to cover all impressions.
      if (row.positionImpressions === row.impressions)
        observations.push({
          ...base('bing.position', row.positionWeight / row.impressions),
          numerator: row.positionWeight,
          denominator: row.impressions,
        });
    }
  }
  return collected(
    ctx.window,
    observations,
    [
      'Bing REST JSON statistics retain their native source dates and the configured timezone: ' +
        r.timezone +
        '.',
      'The API returns its available window; requested dates with no rows remain unavailable, never zero.',
      'Property traffic is refreshed daily; top page/query detail is refreshed weekly and is not complete site coverage.',
      'Bing traffic can include web, chat and other search verticals. It does not expose a separate AI-citation or AI-answer visibility measure here.',
      'API keys can cover all sites in their owning Bing account; Riscontro permits only the explicitly configured read methods and site identities.',
    ],
    group === 'totals' ? 'provider_limited' : 'top_n',
  );
}

/** Native crawl inventories and source-day counts are separate from search traffic. */
function crawlStatistics(rows: unknown[], r: Bing, ctx: CollectContext): Collected {
  const fields: Readonly<Record<string, string>> = {
    CrawledPages: 'bing.crawled_pages',
    CrawlErrors: 'bing.crawl_errors',
    InIndex: 'bing.indexed_pages',
    InLinks: 'bing.inbound_links',
    Code2xx: 'bing.crawl_http_2xx',
    Code301: 'bing.crawl_http_301',
    Code302: 'bing.crawl_http_302',
    Code4xx: 'bing.crawl_http_4xx',
    Code5xx: 'bing.crawl_http_5xx',
    AllOtherCodes: 'bing.crawl_other_codes',
    BlockedByRobotsTxt: 'bing.crawl_robots_blocked',
    ConnectionTimeout: 'bing.crawl_timeouts',
    DnsFailures: 'bing.crawl_dns_failures',
    ContainsMalware: 'bing.crawl_malware',
  };
  const seen = new Set<string>();
  const observations: Observation[] = [];
  for (const value of rows) {
    const row = object(value);
    const date = bingSourceDay(row.Date, r.timezone);
    if (!contains(ctx.window, date)) continue;
    invariant(!seen.has(date), 'Bing returned duplicate source-date crawl statistics.');
    seen.add(date);
    let present = 0;
    for (const [field, metric] of Object.entries(fields)) {
      if (row[field] === undefined || row[field] === null) continue;
      const count = number(row[field], 'Bing crawl ' + field, true);
      observations.push({
        ...entry(
          metric,
          date,
          count,
          { aggregation: 'crawl' },
          'provider_limited',
          'bing-rest-native-crawl-daily-v1',
        ),
        timezone: r.timezone,
      });
      present++;
    }
    invariant(present > 0, 'Bing crawl row has no supported numeric observations.');
  }
  return collected(
    ctx.window,
    observations,
    [
      'Bing crawl statistics are provider-reported daily observations in ' + r.timezone + '.',
      'Indexed pages and inbound links are dated inventories. Response categories and other counts can persist between dates; they are not added into period totals.',
      'Crawled-page and error counts retain their native source day. No unique-URL, human-visit or search-click inference is made.',
      'The API supplies its available history (documented up to six months), refreshed daily. Missing dates and absent fields stay unavailable, never zero.',
    ],
    'provider_limited',
  );
}
