import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseConfig, type Config } from '../src/config.js';
import { collectBing, bingSourceDay } from '../src/collectors/bing.js';
import { collectMatomo } from '../src/collectors/matomo.js';
import { Credentials, credentialStatus } from '../src/auth.js';
import { HttpClient } from '../src/http.js';
import { validateCollected } from '../src/validation.js';
import { wireRequest, SYNTHETIC_LOOPBACK, type SelfHostedRead } from '../src/selfhost/policy.js';
import { createPinnedTransport } from '../src/selfhost/node-transport.js';
import { ctx, database, now, publish, window } from './helpers.js';
import { projectReport } from '../src/report.js';
import { planCollection } from '../src/plan.js';
import { auditCoverage } from '../src/coverage.js';
import {
  createPki,
  hostileServer,
  INSTANCE_HOST,
  respond,
} from './selfhosted-acceptance/fixture.js';

function bing(apiKey = true): Config {
  return parseConfig({
    version: 1,
    settings: { maxRows: 100 },
    connections: [
      {
        id: 'auth',
        provider: 'bing',
        ...(apiKey ? { apiKeyEnv: 'TEST_TOKEN' } : { tokenEnv: 'TEST_TOKEN' }),
      },
    ],
    resources: [
      {
        id: 'site',
        provider: 'bing',
        connection: 'auth',
        siteUrl: 'https://site.example.org/',
        timezone: 'America/Los_Angeles',
        collectPages: true,
        collectQueries: true,
      },
    ],
    projects: [{ id: 'project', label: 'Project', resources: [{ resource: 'site' }] }],
  });
}
function matomo(hostname = INSTANCE_HOST, port = 443): Config {
  return parseConfig({
    version: 1,
    settings: { maxRows: 100 },
    connections: [
      {
        id: 'auth',
        provider: 'matomo',
        tokenEnv: 'TEST_TOKEN',
        selfHosted: { instance: 'private', hostname, port, addressEnv: 'FIXTURE_ADDRESS' },
      },
    ],
    resources: [
      {
        id: 'site',
        provider: 'matomo',
        connection: 'auth',
        instance: 'private',
        siteId: 7,
        hostname: 'site.example.org',
        timezone: 'Europe/Madrid',
        groups: ['traffic', 'pages', 'referrers', 'events'],
        eventNames: ['contact_link'],
        pagePaths: ['/', '/contact'],
      },
    ],
    projects: [{ id: 'project', label: 'Project', resources: [{ resource: 'site' }] }],
  });
}
const stamp = (date: string) => '/Date(' + Date.parse(date + 'T00:00:00-07:00') + '-0700)/';
const row = (date: string, extra = {}) => ({
  Date: stamp(date),
  Clicks: 2,
  Impressions: 20,
  ...extra,
});

test('Bing uses fixed REST JSON reads, API-key custody, and available native days without fabricated zeros', async () => {
  const config = bing();
  const resource = config.resources[0]!;
  if (resource.provider !== 'bing') assert.fail();
  const context = ctx(config, async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, 'https://ssl.bing.com');
    assert.equal(url.pathname, '/webmaster/api.svc/json/GetRankAndTrafficStats');
    assert.equal(url.searchParams.get('siteUrl'), resource.siteUrl);
    assert.equal(url.searchParams.get('apikey'), 'private-test-token-not-for-logs');
    assert.equal(new Headers(init?.headers).get('authorization'), null);
    return Response.json({ d: [row('2026-10-11'), row('2026-10-12')] });
  });
  const result = await collectBing(resource, 'totals', context);
  validateCollected(result, 'bing', 100);
  assert.deepEqual([...new Set(result.observations.map((o) => o.from))], ['2026-10-12']);
  assert.equal(result.observations.find((o) => o.metric === 'bing.ctr')?.value, 0.1);
  assert.equal(result.completeness, 'provider_limited');
  assert.ok(!JSON.stringify(result).includes('private-test-token'));
  assert.ok(!result.observations.some((o) => o.metric.includes('ai')));
});

test('Bing page URL variants merge counts before recomputing ratios and impression-weighted positions', async () => {
  const config = bing(false),
    resource = config.resources[0]!;
  if (resource.provider !== 'bing') assert.fail();
  const result = await collectBing(
    resource,
    'pages',
    ctx(config, [
      {
        d: [
          row('2026-10-12', {
            Query: 'https://site.example.org/work?secret=one',
            AvgImpressionPosition: 10,
          }),
          row('2026-10-12', {
            Query: 'https://site.example.org/work?secret=two',
            Clicks: 3,
            Impressions: 10,
            AvgImpressionPosition: 20,
          }),
        ],
      },
    ]),
  );
  validateCollected(result, 'bing', 100);
  assert.equal(result.observations.length, 4);
  assert.equal(result.observations.find((o) => o.metric === 'bing.clicks')?.value, 5);
  assert.equal(result.observations.find((o) => o.metric === 'bing.ctr')?.value, 5 / 30);
  assert.equal(result.observations.find((o) => o.metric === 'bing.position')?.value, 400 / 30);
  assert.ok(!JSON.stringify(result).includes('secret='));
  assert.equal(result.completeness, 'top_n');
});

test('Bing rejects ambiguous calendars, duplicate source dates and non-read endpoints', async () => {
  assert.equal(bingSourceDay(stamp('2026-10-12'), 'America/Los_Angeles'), '2026-10-12');
  assert.throws(() => bingSourceDay(stamp('2026-10-12'), 'UTC'), /disagrees/);
  assert.throws(() => bingSourceDay('/Date(1791788400000)/', 'UTC'), /daily boundary/);
  assert.equal(bingSourceDay('/Date(1796774400000)/', 'UTC'), '2026-12-09');
  assert.throws(() => bingSourceDay('/Date(1796774400000)/', 'Europe/Madrid'), /verified UTC/);
  const config = bing(),
    resource = config.resources[0]!;
  if (resource.provider !== 'bing') assert.fail();
  await assert.rejects(
    collectBing(resource, 'totals', ctx(config, [{ d: [row('2026-10-12'), row('2026-10-12')] }])),
    /duplicate/,
  );
  let requests = 0;
  const http = new HttpClient(async () => {
    requests++;
    return Response.json({});
  });
  for (const url of [
    'https://ssl.bing.com/webmaster/api.svc/json/SubmitUrl?siteUrl=https://site.example.org/',
    'https://www.bing.com/webmaster/api.svc/json/GetPageStats?siteUrl=x&url=https://evil.invalid/',
    'https://www.bing.com/webmaster/api.svc/json/GetPageStats?siteUrl=x&siteUrl=y',
  ])
    await assert.rejects(http.json(url), /fixed Bing/);
  assert.equal(requests, 0);
});

test('Bing OAuth refresh is fixed-origin, bounded and cached; missing API keys remain missing', async () => {
  let requests = 0;
  const http = new HttpClient(async (input, init) => {
    requests++;
    assert.equal(String(input), 'https://www.bing.com/webmasters/oauth/token');
    assert.equal(init?.method, 'POST');
    assert.equal(new URLSearchParams(String(init?.body)).get('grant_type'), 'refresh_token');
    return Response.json({ access_token: 'fixture-access', expires_in: 3600 });
  });
  const connection = {
    id: 'auth',
    provider: 'bing' as const,
    clientIdEnv: 'ID',
    clientSecretEnv: 'SECRET',
    refreshTokenEnv: 'REFRESH',
  };
  const auth = new Credentials({ ID: 'id', SECRET: 'secret', REFRESH: 'refresh' }, http);
  assert.equal(await auth.token(connection), 'fixture-access');
  assert.equal(await auth.token(connection), 'fixture-access');
  assert.equal(requests, 1);
  assert.equal(
    credentialStatus({ id: 'key', provider: 'bing', apiKeyEnv: 'KEY' }, {}).available,
    false,
  );
});

test('Matomo imports only native daily aggregates and leaves suppressed uniques unavailable', async () => {
  const config = matomo(),
    resource = config.resources[0]!;
  if (resource.provider !== 'matomo') assert.fail();
  const calls: SelfHostedRead[] = [];
  const context = ctx(config, async () => assert.fail('Matomo must not use generic fetch'));
  context.bindings = {
    selfHosted: {
      settings: { FIXTURE_ADDRESS: '93.184.216.34' },
      exchange: async (call) => {
        calls.push(call.read);
        assert.equal(call.read.variant, 'matomo-selfhosted');
        if (call.read.variant !== 'matomo-selfhosted') assert.fail();
        const body =
          call.read.method === 'VisitsSummary.get'
            ? { nb_visits: 4, ...(call.read.date === '2026-10-12' ? { nb_uniq_visitors: 3 } : {}) }
            : { nb_pageviews: 8 };
        return {
          status: 200,
          retryAfter: null,
          body: new TextEncoder().encode(JSON.stringify(body)),
        };
      },
    },
  };
  const result = await collectMatomo(resource, 'traffic', context);
  validateCollected(result, 'matomo', 100);
  assert.equal(calls.length, 4);
  assert.equal(result.observations.filter((o) => o.metric === 'matomo.visitors_daily').length, 1);
  assert.ok(result.observations.every((o) => o.timezone === 'Europe/Madrid'));
  assert.equal(
    result.observations
      .filter((o) => o.metric === 'matomo.pageviews')
      .reduce((n, o) => n + o.value, 0),
    16,
  );
});

test('Matomo fixed flat summaries preserve explicit native zeros without inventing missing dates', async () => {
  const config = matomo(),
    resource = config.resources[0]!;
  if (resource.provider !== 'matomo') assert.fail();
  const context = ctx(config, async () => assert.fail('Matomo must not use generic fetch'));
  context.bindings = {
    selfHosted: {
      settings: { FIXTURE_ADDRESS: '93.184.216.34' },
      exchange: async (call) => {
        if (call.read.variant !== 'matomo-selfhosted') assert.fail();
        const wire = wireRequest(call.read);
        assert.equal(new URLSearchParams(wire.body).get('flat'), '1');
        const row =
          call.read.method === 'VisitsSummary.get'
            ? { nb_uniq_visitors: 0, nb_visits: 0 }
            : { nb_pageviews: 0 };
        return {
          status: 200,
          retryAfter: null,
          body: new TextEncoder().encode(JSON.stringify([row])),
        };
      },
    },
  };
  const result = await collectMatomo(resource, 'traffic', context);
  validateCollected(result, 'matomo', 100);
  assert.equal(result.observations.length, 6);
  assert.ok(result.observations.every((observation) => observation.value === 0));
  assert.deepEqual(
    [...new Set(result.observations.map((observation) => observation.from))],
    ['2026-10-12', '2026-10-13'],
  );
});

test('Matomo summaries reject empty, multi-row and malformed flat responses', async () => {
  const config = matomo(),
    resource = config.resources[0]!;
  if (resource.provider !== 'matomo') assert.fail();
  for (const payload of [[], [{ nb_visits: 1 }, { nb_visits: 2 }], [null], ['invalid']]) {
    const context = ctx(config, []);
    context.bindings = {
      selfHosted: {
        settings: { FIXTURE_ADDRESS: '93.184.216.34' },
        exchange: async () => ({
          status: 200,
          retryAfter: null,
          body: new TextEncoder().encode(JSON.stringify(payload)),
        }),
      },
    };
    await assert.rejects(collectMatomo(resource, 'traffic', context), /Matomo daily summary/);
  }
});

test('Matomo strips URL data, retains referrer hosts and ignores actions outside the exact allowlist', async () => {
  const config = matomo(),
    resource = config.resources[0]!;
  if (resource.provider !== 'matomo') assert.fail();
  const payloads: Record<string, unknown> = {
    'Actions.getPageUrls': [
      { url: 'https://site.example.org/contact?email=private@example.org#form', nb_hits: 3 },
      { url: 'https://site.example.org/contact?email=other@example.org', nb_hits: 2 },
      { url: 'https://site.example.org/private-journal/secret-id', nb_hits: 99 },
    ],
    'Referrers.getWebsites': [{ label: 'https://example.net/private?secret=x', nb_visits: 2 }],
    'Events.getAction': [
      { label: 'contact_link', nb_events: 2 },
      { label: 'contact_link', nb_events: '1' },
      { label: 'private_form_value', nb_events: 'ignored' },
    ],
  };
  const context = ctx(config, []);
  context.window = { from: '2026-10-12', to: '2026-10-12' };
  context.bindings = {
    selfHosted: {
      settings: { FIXTURE_ADDRESS: '93.184.216.34' },
      exchange: async (call) => {
        if (call.read.variant !== 'matomo-selfhosted') assert.fail();
        return {
          status: 200,
          retryAfter: null,
          body: new TextEncoder().encode(JSON.stringify(payloads[call.read.method])),
        };
      },
    },
  };
  const pages = await collectMatomo(resource, 'pages', context);
  const refs = await collectMatomo(resource, 'referrers', context);
  const events = await collectMatomo(resource, 'events', context);
  assert.equal(pages.observations[0]?.value, 5);
  assert.deepEqual(pages.observations[0]?.dimensions, {
    hostname: 'site.example.org',
    path: '/contact',
  });
  assert.equal(refs.observations[0]?.dimensions.referrer, 'example.net');
  assert.equal(events.observations.length, 1);
  assert.equal(events.observations[0]?.dimensions.event, 'contact_link');
  assert.equal(events.observations[0]?.value, 3);
  const store = await database(config);
  try {
    await publish(store, config, events.observations, 'events');
    const report = await projectReport(config, store, 'project', window, now);
    assert.deepEqual(
      report.breakdowns.map((row) => [row.group, row.dimensions.event, row.value]),
      [['events', 'contact_link', 3]],
    );
    assert.ok(!report.cards.some((card) => card.metric === 'matomo.events'));
    const removed = structuredClone(config);
    const site = removed.resources[0]!;
    if (site.provider !== 'matomo') assert.fail();
    site.eventNames = ['other_action'];
    const filtered = await projectReport(removed, store, 'project', window, now);
    assert.equal(filtered.breakdowns.length, 0);
  } finally {
    store.driver.close?.();
  }
  for (const count of ['', ' ', '-1', '1.2', '1e3', '0x10', '9007199254740992', null]) {
    payloads['Events.getAction'] = [{ label: 'contact_link', nb_events: count }];
    await assert.rejects(collectMatomo(resource, 'events', context), /invalid matomo\.events/);
  }
  assert.ok(!JSON.stringify([pages, refs, events]).includes('private@'));
  assert.ok(!JSON.stringify([pages, refs, events]).includes('private_form_value'));
});

test('Matomo actual TLS sends token only in an encoded POST body and refuses raw visitor methods', async () => {
  const pki = createPki();
  const server = await hostileServer(pki.leaf('good'), respond.json([]));
  try {
    const config = matomo(INSTANCE_HOST, server.port),
      resource = config.resources[0]!;
    if (resource.provider !== 'matomo') assert.fail();
    const context = ctx(config, []);
    context.window = { from: '2026-10-12', to: '2026-10-12' };
    context.bindings = {
      selfHosted: {
        exchange: createPinnedTransport({ ca: pki.ca }),
        settings: { FIXTURE_ADDRESS: '127.0.0.1' },
        [SYNTHETIC_LOOPBACK]: ['127.0.0.1'],
      },
    };
    await collectMatomo(resource, 'events', context);
    const request = server.requests[0]!;
    assert.equal(request.target, '/index.php');
    assert.equal(request.method, 'POST');
    assert.deepEqual(server.header(request, 'authorization'), []);
    assert.deepEqual(server.header(request, 'content-type'), ['application/x-www-form-urlencoded']);
    const body = new URLSearchParams(request.body);
    assert.equal(body.get('token_auth'), 'private-test-token-not-for-logs');
    assert.equal(body.get('method'), 'Events.getAction');
    assert.equal(body.get('period'), 'day');
    assert.equal(body.get('segment'), null);
    for (const method of [
      'Live.getLastVisitsDetails',
      'UsersManager.getUsers',
      'API.getBulkRequest',
    ])
      assert.throws(
        () =>
          wireRequest({
            variant: 'matomo-selfhosted',
            siteId: 7,
            date: '2026-10-12',
            limit: 10,
            method,
          } as SelfHostedRead),
        /fixed read contract/,
      );
  } finally {
    await server.close();
    pki.dispose();
  }
});

test('dedicated Matomo path sites retain site-level totals only within their declared project boundary', async () => {
  const base = matomo();
  const config = parseConfig({
    ...base,
    resources: [{ ...base.resources[0], pathPrefix: '/docs', pagePaths: ['/docs/'] }],
    projects: [
      {
        ...base.projects[0],
        resources: [
          { resource: 'site', scope: { hostname: 'site.example.org', pathPrefix: '/docs' } },
        ],
      },
    ],
  });
  const resource = config.resources[0]!;
  if (resource.provider !== 'matomo') assert.fail();
  const context = ctx(config, []);
  context.bindings = {
    selfHosted: {
      settings: { FIXTURE_ADDRESS: '93.184.216.34' },
      exchange: async (call) => {
        if (call.read.variant !== 'matomo-selfhosted') assert.fail();
        const data =
          call.read.method === 'VisitsSummary.get'
            ? { nb_visits: 4, nb_uniq_visitors: 3 }
            : { nb_pageviews: 8 };
        return {
          status: 200,
          retryAfter: null,
          body: new TextEncoder().encode(JSON.stringify(data)),
        };
      },
    },
  };
  const result = await collectMatomo(resource, 'traffic', context);
  assert.ok(result.observations.every((o) => o.dimensions.path === '/docs'));
  const store = await database(config);
  try {
    await publish(store, config, result.observations, 'traffic');
    const report = await projectReport(config, store, 'project', window, now);
    assert.equal(report.cards.find((c) => c.metric === 'matomo.pageviews')?.value, 16);
    assert.equal(report.cards.find((c) => c.metric === 'matomo.visitors_daily')?.value, null);
    assert.equal(report.cards.find((c) => c.metric === 'matomo.visitors_daily')?.latestValue, 3);
    assert.ok(report.cards.every((c) => c.scope.pathPrefix === '/docs'));
  } finally {
    store.driver.close?.();
  }
  assert.equal(
    auditCoverage(config, {
      version: 1,
      resources: [
        {
          provider: 'matomo',
          hostname: 'site.example.org',
          projectId: 'project',
          pathPrefix: '/other',
          groups: ['traffic'],
        },
      ],
    }).resources[0]?.state,
    'unbound',
  );
  assert.throws(
    () => parseConfig({ ...config, resources: [{ ...resource, pagePaths: ['/other/'] }] }),
    /inside the declared site path/,
  );
});

test('native Matomo and Bing collection plans do not shift their last completed calendar date', () => {
  const instant = new Date('2026-10-13T23:30:00Z');
  const end = (config: Config) =>
    planCollection(config, { now: instant })
      .jobs.map((j) => j.window.to)
      .sort()
      .at(-1);
  assert.equal(end(matomo()), '2026-10-13');
  assert.equal(end(bing()), '2026-10-12');
  const winter = '/Date(' + Date.parse('2026-12-10T00:00:00-08:00') + '-0800)/';
  assert.equal(bingSourceDay(winter, 'America/Los_Angeles'), '2026-12-10');
});

test('empty reports remain empty and row limits fail before publishing an incomplete aggregate', async () => {
  const config = bing(),
    resource = config.resources[0]!;
  if (resource.provider !== 'bing') assert.fail();
  assert.deepEqual(
    (await collectBing(resource, 'totals', ctx(config, [{ d: [] }]))).observations,
    [],
  );
  await assert.rejects(
    collectBing(
      resource,
      'totals',
      ctx(config, [{ d: Array.from({ length: 101 }, () => row('2026-10-12')) }]),
    ),
    /row budget/,
  );
});
