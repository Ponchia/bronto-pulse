import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseConfig } from '../src/config.js';
import { collectBing } from '../src/collectors/bing.js';
import { groups } from '../src/collectors/context.js';
import { HttpClient } from '../src/http.js';
import { validateCollected } from '../src/validation.js';
import { BING_CRAWL_METRIC_KEYS } from '../src/model.js';
import { metricEvidenceClass } from '../src/evidence.js';
import { projectReport } from '../src/report.js';
import { sync, doctor } from '../src/sync.js';
import { ctx, database, now, publish, window } from './helpers.js';

function configuration(enabled = true, maxRows = 100) {
  return parseConfig({
    version: 1,
    settings: { maxRows },
    connections: [{ id: 'auth', provider: 'bing', apiKeyEnv: 'TEST_TOKEN' }],
    resources: [
      {
        id: 'site',
        provider: 'bing',
        connection: 'auth',
        siteUrl: 'https://site.example.org/',
        timezone: 'UTC',
        collectCrawlStats: enabled,
      },
    ],
    projects: [{ id: 'project', label: 'Project', resources: [{ resource: 'site' }] }],
  });
}
function source(config = configuration()) {
  const resource = config.resources[0]!;
  if (resource.provider !== 'bing') assert.fail();
  return resource;
}
const row = (date: string, values: Record<string, unknown> = {}) => ({
  Date: '/Date(' + Date.parse(date + 'T00:00:00Z') + ')/',
  CrawledPages: 4,
  CrawlErrors: 0,
  InIndex: 12,
  InLinks: 7,
  Code2xx: 11,
  Code301: 1,
  Code302: 0,
  Code4xx: 0,
  Code5xx: 0,
  AllOtherCodes: 0,
  BlockedByRobotsTxt: 0,
  ConnectionTimeout: 0,
  DnsFailures: 0,
  ContainsMalware: 0,
  ...values,
});

test('Bing crawl is opted in and uses only the fixed credential-bearing GET', async () => {
  const config = configuration();
  assert.ok(groups(source(config)).includes('crawl'));
  assert.ok(!groups(source(configuration(false))).includes('crawl'));
  let requests = 0;
  const context = ctx(config, async (input, init) => {
    requests++;
    const url = new URL(String(input));
    assert.equal(url.origin, 'https://ssl.bing.com');
    assert.equal(url.pathname, '/webmaster/api.svc/json/GetCrawlStats');
    assert.equal(url.searchParams.get('siteUrl'), 'https://site.example.org/');
    assert.equal(url.searchParams.get('apikey'), 'private-test-token-not-for-logs');
    assert.equal(init?.method, undefined);
    assert.equal(new Headers(init?.headers).get('authorization'), null);
    return Response.json({ d: [row('2026-10-11'), row('2026-10-12')] });
  });
  const data = await collectBing(source(config), 'crawl', context);
  validateCollected(data, 'bing', 100);
  assert.equal(requests, 1);
  assert.equal(data.observations.length, 14);
  assert.deepEqual([...new Set(data.observations.map((o) => o.from))], ['2026-10-12']);
  assert.ok(
    data.observations.every((o) => o.timezone === 'UTC' && o.dimensions.aggregation === 'crawl'),
  );
  assert.ok(data.observations.every((o) => metricEvidenceClass(o.metric) === 'maintenance'));
  assert.ok(!JSON.stringify(data).includes('private-test-token'));
  await assert.rejects(collectBing(source(configuration(false)), 'crawl', context), /disabled/);
  assert.equal(requests, 1);
});

test('Bing indexed inventories use the latest date and other crawl counts never become a period sum', async () => {
  const config = configuration(),
    store = await database(config);
  try {
    const data = await collectBing(
      source(config),
      'crawl',
      ctx(config, [
        {
          d: [
            row('2026-10-12', { InIndex: 12, InLinks: 7, CrawledPages: 5 }),
            row('2026-10-13', { InIndex: 15, InLinks: 9, CrawledPages: 4 }),
          ],
        },
      ]),
    );
    await publish(store, config, data.observations, 'crawl', data.notes);
    const report = await projectReport(config, store, 'project', window, now);
    const indexed = report.cards.find((c) => c.metric === 'bing.indexed_pages')!;
    assert.equal(indexed.value, 15);
    assert.equal(indexed.latestPeriod?.to, '2026-10-13');
    assert.equal(report.cards.find((c) => c.metric === 'bing.inbound_links')?.value, 9);
    const crawled = report.cards.find((c) => c.metric === 'bing.crawled_pages')!;
    assert.equal(crawled.value, null);
    assert.equal(crawled.latestValue, 4);
    assert.equal(crawled.aggregation, 'none');
    assert.equal(crawled.evidenceClass, 'maintenance');
    assert.equal(report.cards.find((c) => c.metric === 'bing.crawl_http_2xx')?.value, null);
    assert.equal(report.cards.find((c) => c.metric === 'bing.clicks')?.value, null);
  } finally {
    store.driver.close?.();
  }
});

test('Bing empty and missing crawl fields remain unavailable without fabricated zeros', async () => {
  const config = configuration();
  const empty = await collectBing(source(config), 'crawl', ctx(config, [{ d: [] }]));
  assert.equal(empty.observations.length, 0);
  const partial = await collectBing(
    source(config),
    'crawl',
    ctx(config, [
      {
        d: [
          {
            Date: row('2026-10-12').Date,
            CrawledPages: 0,
            InIndex: null,
          },
        ],
      },
    ]),
  );
  assert.deepEqual(
    partial.observations.map((o) => [o.metric, o.value]),
    [['bing.crawled_pages', 0]],
  );
  assert.equal(partial.completeness, 'provider_limited');
});

test('Bing crawl rejects duplicates, malformed counters and out-of-contract native dates', async () => {
  const config = configuration();
  for (const payload of [
    [row('2026-10-12'), row('2026-10-12')],
    [row('2026-10-12', { InIndex: -1 })],
    [row('2026-10-12', { InIndex: 1.5 })],
    [row('2026-10-12', { InIndex: '12' })],
    [{ Date: row('2026-10-12').Date }],
    [row('2026-10-12', { Date: '/Date(1791800000000)/' })],
  ])
    await assert.rejects(collectBing(source(config), 'crawl', ctx(config, [{ d: payload }])));
  let requests = 0;
  const http = new HttpClient(async () => {
    requests++;
    return Response.json({});
  });
  await assert.rejects(
    http.json(
      'https://ssl.bing.com/webmaster/api.svc/json/GetCrawlStats?siteUrl=https://site.example.org/',
      { method: 'POST' },
    ),
    /fixed Bing/,
  );
  await assert.rejects(
    http.json(
      'https://ssl.bing.com/webmaster/api.svc/json/SubmitUrl?siteUrl=https://site.example.org/',
    ),
    /fixed Bing/,
  );
  assert.equal(requests, 0);
});

test('the declared fourteen-field crawl expansion stays bounded by source rows', async () => {
  const config = configuration(true, 10),
    context = ctx(config, [
      {
        d: Array.from({ length: 10 }, (_, index) =>
          row('2026-10-' + String(index + 4).padStart(2, '0')),
        ),
      },
    ]);
  context.window = { from: '2026-10-04', to: '2026-10-13' };
  const result = await collectBing(source(config), 'crawl', context);
  assert.equal(result.observations.length, 140);
  validateCollected(result, 'bing', 10);
  assert.equal(BING_CRAWL_METRIC_KEYS.length, 14);
  await assert.rejects(
    collectBing(
      source(config),
      'crawl',
      ctx(config, [{ d: Array.from({ length: 11 }, () => row('2026-10-12')) }]),
    ),
    /row budget/,
  );
});

test('a failed native crawl refresh preserves published inventory and does not erase search data', async () => {
  const config = configuration(),
    store = await database(config);
  try {
    const data = await collectBing(
      source(config),
      'crawl',
      ctx(config, [{ d: [row('2026-10-12')] }]),
    );
    await publish(store, config, data.observations, 'crawl');
    const result = await sync(
      config,
      store,
      { TEST_TOKEN: 'synthetic-key' },
      {
        resourceId: 'site',
        group: 'crawl',
        window,
        now,
        fetcher: async () => Response.json({ d: [row('2026-10-12', { InIndex: -9 })] }),
      },
    );
    assert.equal(result[0]?.status, 'failed');
    const report = await projectReport(config, store, 'project', window, now);
    assert.equal(report.cards.find((c) => c.metric === 'bing.indexed_pages')?.value, 12);
    const health = await doctor(config, store, { TEST_TOKEN: 'synthetic-key' }, now);
    assert.equal(health.resources.find((r) => r.group === 'crawl')?.status, 'failed');
  } finally {
    store.driver.close?.();
  }
});

test('daily Bing crawl lag is not given the weekly top-query allowance', async () => {
  const config = configuration(),
    store = await database(config);
  try {
    const result = await sync(
      config,
      store,
      { TEST_TOKEN: 'synthetic-key' },
      {
        resourceId: 'site',
        group: 'crawl',
        window: { from: '2026-10-06', to: '2026-10-06' },
        now,
        fetcher: async () => Response.json({ d: [row('2026-10-06')] }),
      },
    );
    assert.equal(result[0]?.status, 'success');
    const health = await doctor(config, store, { TEST_TOKEN: 'synthetic-key' }, now);
    const crawl = health.resources.find((r) => r.group === 'crawl')!;
    assert.equal(crawl.status, 'lagging');
    assert.equal(crawl.lastRun?.status, 'success');
    assert.equal(crawl.dataState, 'observations');
  } finally {
    store.driver.close?.();
  }
});

test('whole-property Bing crawl inventory cannot become a shared-host path report', async () => {
  const config = configuration();
  config.projects[0]!.resources[0]!.scope = { hostname: 'site.example.org', pathPrefix: '/docs' };
  const store = await database(config);
  try {
    const data = await collectBing(
      source(config),
      'crawl',
      ctx(config, [{ d: [row('2026-10-12')] }]),
    );
    await publish(store, config, data.observations, 'crawl');
    const report = await projectReport(config, store, 'project', window, now);
    assert.ok(report.cards.every((card) => !BING_CRAWL_METRIC_KEYS.includes(card.metric)));
  } finally {
    store.driver.close?.();
  }
});
