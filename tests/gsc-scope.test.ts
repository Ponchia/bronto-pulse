import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseConfig, resourceIdentity } from '../src/config.js';
import { collect } from '../src/collectors/index.js';
import { groups } from '../src/collectors/context.js';
import { auditCoverage } from '../src/coverage.js';
import { projectReport } from '../src/report.js';
import { ctx, database, fixture, now, publish, window } from './helpers.js';

test('AI scope has its own identity without changing implicit or explicit overall identities', () => {
  const overall = fixture('gsc').resources[0]!;
  const explicit = fixture('gsc', { searchScope: 'overall' }).resources[0]!;
  const ai = fixture('gsc', { searchScope: 'generativeAi' }).resources[0]!;
  assert.equal(resourceIdentity(overall), 'gsc:sc-domain:example.invalid:web');
  assert.equal(resourceIdentity(explicit), resourceIdentity(overall));
  assert.equal(resourceIdentity(ai), 'gsc:sc-domain:example.invalid:web:generativeAi');
  assert.deepEqual(groups(ai), ['totals', 'pages']);
  assert.throws(() => fixture('gsc', { searchScope: 'unknown' }), /Invalid/);
  assert.throws(
    () => fixture('gsc', { searchScope: 'generativeAi', searchType: 'image' }),
    /requires web or discover/,
  );
  assert.throws(
    () => fixture('gsc', { searchScope: 'generativeAi', collectQueries: true }),
    /does not support query/,
  );
});

test('AI totals request finalized scoped data and preserve explicit zeros without position', async () => {
  const config = fixture('gsc', { searchScope: 'generativeAi' });
  const result = await collect(
    config.resources[0]!,
    'totals',
    ctx(config, async (_url, init) => {
      assert.deepEqual(JSON.parse(String(init?.body)), {
        startDate: window.from,
        endDate: window.to,
        dimensions: ['date'],
        type: 'web',
        aggregationType: 'byProperty',
        scope: 'generativeAi',
        dataState: 'final',
        rowLimit: 101,
        startRow: 0,
      });
      return new Response(
        JSON.stringify({
          responseAggregationType: 'byProperty',
          rows: [
            { keys: [window.from], clicks: 4, impressions: 20, ctr: 0.2 },
            { keys: [window.to], clicks: 0, impressions: 0, ctr: 0 },
          ],
        }),
      );
    }),
  );
  assert.equal(result.observations.length, 5);
  assert.equal(
    result.observations.some((o) => o.metric === 'gsc.position'),
    false,
  );
  assert.equal(result.observations.find((o) => o.metric === 'gsc.ctr')?.value, 0.2);
  assert.deepEqual(
    result.observations.filter((o) => o.from === window.to).map((o) => [o.metric, o.value]),
    [
      ['gsc.clicks', 0],
      ['gsc.impressions', 0],
    ],
  );
  for (const o of result.observations) {
    assert.equal(o.timezone, 'America/Los_Angeles');
    assert.equal(o.quality, 'observed');
    assert.equal(o.dimensions.searchScope, 'generativeAi');
    assert.equal(o.methodology, 'gsc-generativeAi-byProperty-web-v1');
  }
  assert.match(result.notes.join(' '), /subset of overall/);
});

test('AI page URL normalization merges clicks and impressions without inventing a position', async () => {
  const config = fixture('gsc', { searchScope: 'generativeAi' });
  const result = await collect(
    config.resources[0]!,
    'pages',
    ctx(config, [
      {
        responseAggregationType: 'byPage',
        rows: [
          { keys: [window.from, 'https://example.invalid/guide?a=one'], clicks: 2, impressions: 5 },
          {
            keys: [window.from, 'https://example.invalid/guide?a=two#section'],
            clicks: 1,
            impressions: 10,
          },
        ],
      },
    ]),
  );
  assert.deepEqual(
    result.observations.map((o) => [o.metric, o.value]),
    [
      ['gsc.clicks', 3],
      ['gsc.impressions', 15],
      ['gsc.ctr', 0.2],
    ],
  );
  assert.equal(result.completeness, 'provider_limited');
  for (const o of result.observations) {
    assert.equal(o.dimensions.path, '/guide');
    assert.equal(o.dimensions.hostname, 'example.invalid');
    assert.equal(o.quality, 'provider_limited');
  }
});

test('empty AI response remains absent and aggregation mismatch fails closed', async () => {
  const config = fixture('gsc', { searchScope: 'generativeAi' });
  const result = await collect(
    config.resources[0]!,
    'totals',
    ctx(config, [{ responseAggregationType: 'byProperty' }]),
  );
  assert.deepEqual(result.observations, []);
  await assert.rejects(
    collect(config.resources[0]!, 'totals', ctx(config, [{ responseAggregationType: 'byPage' }])),
    /different aggregation/,
  );
  await assert.rejects(
    collect(config.resources[0]!, 'queries', ctx(config, [])),
    /does not support query/,
  );
});

test('overall collection preserves the existing request, dimensions and methodology', async () => {
  const config = fixture('gsc');
  const result = await collect(
    config.resources[0]!,
    'totals',
    ctx(config, async (_url, init) => {
      const request = JSON.parse(String(init?.body));
      assert.equal('scope' in request, false);
      assert.equal(request.dataState, 'all');
      return new Response(
        JSON.stringify({
          responseAggregationType: 'byProperty',
          rows: [{ keys: [window.from], clicks: 2, impressions: 10, position: 3 }],
        }),
      );
    }),
  );
  assert.equal(result.observations.find((o) => o.metric === 'gsc.position')?.value, 3);
  for (const o of result.observations) {
    assert.deepEqual(o.dimensions, { searchType: 'web', aggregation: 'byProperty' });
    assert.equal(o.methodology, 'gsc-byProperty-web-v1');
  }
});

test('AI and overall reports remain separate and AI never gets an unavailable-position card', async () => {
  const base = fixture('gsc');
  const ai = { ...fixture('gsc', { searchScope: 'generativeAi' }).resources[0]!, id: 'ai' };
  const config = parseConfig({
    ...base,
    resources: [...base.resources, ai],
    projects: [
      {
        id: 'project',
        label: 'Example project',
        resources: [{ resource: 'source' }, { resource: 'ai' }],
      },
    ],
  });
  const store = await database(config);
  try {
    const empty = await projectReport(config, store, 'project', window, now);
    assert.equal(empty.cards.filter((c) => c.resourceId === 'ai').length, 3);
    assert.ok(
      empty.cards
        .filter((c) => c.resourceId === 'ai')
        .every((c) => c.label.endsWith(' · Google AI')),
    );
    assert.ok(
      empty.cards
        .filter((c) => c.resourceId === 'source')
        .every((c) => c.label.endsWith(' · Google overall')),
    );
    assert.equal(
      empty.cards.some((c) => c.resourceId === 'ai' && c.metric === 'gsc.position'),
      false,
    );
    const overallData = await collect(
      base.resources[0]!,
      'totals',
      ctx(base, [
        {
          responseAggregationType: 'byProperty',
          rows: [{ keys: [window.from], clicks: 10, impressions: 100, position: 5 }],
        },
      ]),
    );
    const aiData = await collect(
      ai,
      'totals',
      ctx(config, [
        {
          responseAggregationType: 'byProperty',
          rows: [{ keys: [window.from], clicks: 2, impressions: 20 }],
        },
      ]),
    );
    await publish(store, config, overallData.observations, 'totals');
    await publish(
      store,
      { ...config, resources: [ai, ...base.resources] },
      aiData.observations,
      'totals',
    );
    const report = await projectReport(config, store, 'project', window, now);
    assert.deepEqual(
      report.cards.filter((c) => c.metric === 'gsc.clicks').map((c) => [c.resourceId, c.value]),
      [
        ['source', 10],
        ['ai', 2],
      ],
    );
    assert.equal(
      report.cards.some((c) => c.resourceId === 'ai' && c.metric === 'gsc.position'),
      false,
    );
    assert.deepEqual(
      report.cards.filter((c) => c.metric === 'gsc.clicks').map((c) => c.label),
      ['Search clicks · Google overall', 'Search clicks · Google AI'],
    );
    assert.match(report.warnings.join(' '), /do not add these scopes/);
  } finally {
    store.driver.close?.();
  }
});

test('an AI-only resource cannot satisfy an overall-property coverage inventory', () => {
  const config = fixture('gsc', { searchScope: 'generativeAi' });
  const report = auditCoverage(config, {
    version: 1,
    resources: [{ provider: 'gsc', siteUrl: 'sc-domain:example.invalid', groups: ['totals'] }],
  });
  assert.equal(report.configured, false);
  assert.equal(report.resources[0]?.state, 'missing');
});
