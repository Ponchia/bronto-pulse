import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseConfig } from '../src/config.js';
import { sync, doctor } from '../src/sync.js';
import { groups, collect } from '../src/collectors/index.js';
import { channelReview, formatChannels } from '../src/channels.js';
import { planCollection } from '../src/plan.js';
import { auditCoverage } from '../src/coverage.js';
import { projectReport } from '../src/report.js';
import { pendingHistory } from '../src/history.js';
import { HttpClient } from '../src/http.js';
import { ctx, now, window, database, fixture } from './helpers.js';

const packageId = '00000000-0000-4000-8000-000000000033';
const resources = [
  { id: 'charts', provider: 'artifacthub', packageId },
  { id: 'image', provider: 'dockerhub', repository: 'example/chart' },
  { id: 'python', provider: 'pypi', package: 'sample-library' },
  { id: 'node', provider: 'npm', package: '@example/chart', collectVersions: true },
  {
    id: 'repo',
    provider: 'github',
    repository: 'example/library',
    groups: ['repository', 'releases'],
    helmChart: 'sample-chart',
  },
];
const config = parseConfig({
  version: 1,
  resources,
  projects: [
    { id: 'package', label: 'Package', resources: resources.map((r) => ({ resource: r.id })) },
  ],
});
test('public registries and Helm assets survive collection and preserve daily vs current semantics', async () => {
  const store = await database(config);
  const requests: string[] = [];
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    requests.push(url);
    assert.equal(new Headers(init?.headers).get('authorization'), null);
    assert.equal(init?.redirect, 'manual');
    if (url === `https://artifacthub.io/api/v1/packages/${packageId}/views`)
      return Response.json({ '1.0.0': { '2026-10-12': 3 }, '1.1.0': { '2026-10-12': 2 } });
    if (url === `https://artifacthub.io/api/v1/packages/${packageId}/stars`)
      return Response.json({ stars: 8 });
    if (url === 'https://hub.docker.com/v2/namespaces/example/repositories/chart')
      return Response.json({ namespace: 'example', name: 'chart', pull_count: 34, star_count: 2 });
    if (url === 'https://pypistats.org/api/packages/sample-library/overall?mirrors=false')
      return Response.json({
        package: 'Sample_Library',
        type: 'overall_downloads',
        data: [
          { date: '2026-10-12', downloads: 0, category: 'without_mirrors' },
          { date: '2026-10-13', downloads: 4, category: 'without_mirrors' },
        ],
      });
    if (url === 'https://api.npmjs.org/versions/%40example%2Fchart/last-week')
      return Response.json({ package: '@example/chart', downloads: { '1.0.0': 9, '2.0.0': 20 } });
    if (url.includes('/downloads/range/'))
      return Response.json({
        package: '@example/chart',
        start: window.from,
        end: window.to,
        downloads: [
          { day: window.from, downloads: 7 },
          { day: window.to, downloads: 8 },
        ],
      });
    if (url.includes('/releases?'))
      return Response.json([
        {
          id: 1,
          tag_name: 'v1.0.0',
          published_at: '2026-10-01T10:00:00Z',
          html_url: 'https://github.com/example/library/releases/tag/v1.0.0',
          assets: [
            'sample-chart-1.0.0-rc.3.tgz',
            'sample-chart-1.0.0.tgz.sigstore.json',
            'another-1.0.0.tgz',
            'sample-chart-readme.tgz',
          ].map((name, i) => ({ id: i + 1, name, download_count: 10 + i })),
        },
      ]);
    return Response.json({
      id: 42,
      subscribers_count: 5,
      stargazers_count: 81,
      watchers_count: 81,
      open_issues_count: 2,
      forks_count: 3,
    });
  };
  try {
    const result = await sync(config, store, {}, { now, window, fetcher, readyOnly: true });
    assert.equal(result.length, 8);
    assert.ok(
      result.every((x) => x.status === 'success'),
      JSON.stringify(result),
    );
    assert.ok(requests.includes('https://api.npmjs.org/versions/%40example%2Fchart/last-week'));
    assert.ok(
      requests.includes('https://pypistats.org/api/packages/sample-library/overall?mirrors=false'),
    );
    const report = await channelReview(config, store, 'package', 2, now);
    assert.equal(report.repository.find((x) => x.metric === 'github.subscribers')?.value, 5);
    const dist = report.distribution;
    const data = (metric: string) => dist.find((x) => x.metric === metric);
    assert.equal(data('pypi.downloads')?.observedDays, 2);
    assert.equal(data('pypi.downloads')?.value, 4);
    assert.equal(data('dockerhub.pulls')?.value, 34);
    assert.equal(data('artifacthub.stars')?.value, 8);
    assert.equal(data('artifacthub.views')?.value, 5);
    assert.equal(data('artifacthub.views')?.coverage, 'partial');
    assert.equal(data('npm.downloads')?.value, 15);
    assert.deepEqual(
      dist
        .filter((x) => x.metric === 'npm.version_downloads_7d')
        .map((x) => x.value)
        .sort((a, b) => a! - b!),
      [9, 20],
    );
    const assets = dist.filter((x) => x.metric === 'github.release_downloads');
    assert.equal(assets.length, 4);
    const charts = assets.filter((x) => x.label.includes('Helm chart'));
    assert.equal(charts.length, 1);
    assert.equal(charts[0]?.value, 10);
    assert.match(charts[0]!.caveat, /Excludes OCI pulls/);
    assert.match(formatChannels(report), /sample-chart-1.0.0-rc.3.tgz/);
    const later = await sync(
      config,
      store,
      {},
      {
        now,
        window,
        provider: 'pypi',
        fetcher: async () =>
          Response.json({
            package: 'sample-library',
            type: 'overall_downloads',
            data: [{ date: '2026-10-12', downloads: 5, category: 'without_mirrors' }],
          }),
      },
    );
    assert.equal(later[0]?.status, 'success');
    const revised = await channelReview(config, store, 'package', 2, now);
    assert.equal(revised.distribution.find((x) => x.metric === 'pypi.downloads')?.value, 9);
    const health = await doctor(config, store, {}, now);
    assert.ok(health.resources.every((item) => item.credentials.available));
    const failed = await sync(
      config,
      store,
      {},
      {
        now,
        window,
        provider: 'npm',
        group: 'versions',
        fetcher: async () => Response.json({ package: '@example/chart', downloads: {} }),
      },
    );
    assert.equal(failed[0]?.status, 'failed');
    const saved = await projectReport(
      config,
      store,
      'package',
      { from: '2026-10-14', to: '2026-10-14' },
      now,
    );
    const versions = saved.cards.filter((c) => c.metric === 'npm.version_downloads_7d');
    assert.equal(versions.length, 2);
    assert.ok(
      versions.every(
        (c) => c.comparison.absoluteChange === null && c.comparison.reason.includes('overlap'),
      ),
    );
  } finally {
    store.driver.close?.();
  }
});

test('plan and inventory distinguish recent-only and snapshot sources, including version history', () => {
  const plan = planCollection(config, {
    now,
    window: { from: '2025-11-01', to: '2026-10-14' },
    chunkDays: 366,
  });
  assert.equal(
    plan.jobs.find((j) => j.resourceId === 'charts' && j.group === 'views')?.window.from,
    '2026-09-16',
  );
  assert.equal(plan.jobs.find((j) => j.resourceId === 'python')?.window.to, '2026-10-13');
  assert.deepEqual(
    plan.jobs
      .filter((j) => j.mode === 'snapshot')
      .map((j) => j.resourceId + '/' + j.group)
      .sort(),
    ['charts/stars', 'image/repository', 'node/versions', 'repo/releases', 'repo/repository'],
  );
  const audit = auditCoverage(config, {
    version: 1,
    resources: [
      { provider: 'dockerhub', repository: 'example/chart' },
      { provider: 'artifacthub', packageId },
      { provider: 'pypi', package: 'sample-library' },
      { provider: 'npm', package: '@example/chart', groups: ['versions'] },
    ],
  });
  assert.ok(audit.resources.every((r) => r.state === 'configured'));
  const npm = fixture('npm', { collectVersions: true, history: { from: '2026-09-01' } });
  const history = pendingHistory(
    npm,
    new Map([
      ['source:downloads', '2026-10-01'],
      ['source:versions', '2026-10-01'],
    ]),
    {},
    now,
  );
  assert.deepEqual(
    history.map((job) => job.group),
    ['downloads'],
  );
  assert.deepEqual(groups(fixture('npm').resources[0]!), ['downloads']);
});

test('Google AI cannot satisfy overall coverage, and Bing crawl can be requested explicitly', () => {
  const siteUrl = 'https://example.org/';
  const resources = [
    { id: 'google', provider: 'gsc', siteUrl, searchScope: 'generativeAi' },
    {
      id: 'bing',
      provider: 'bing',
      connection: 'bing',
      siteUrl,
      timezone: 'Europe/Zurich',
      collectCrawlStats: true,
    },
  ];
  const cfg = parseConfig({
    version: 1,
    resources,
    connections: [{ id: 'bing', provider: 'bing', apiKeyEnv: 'BING_KEY' }],
    projects: [{ id: 'web', label: 'Web', resources: resources.map((r) => ({ resource: r.id })) }],
  });
  const audit = auditCoverage(cfg, {
    version: 1,
    resources: [
      { provider: 'gsc', siteUrl },
      { provider: 'gsc', siteUrl, searchScope: 'generativeAi' },
      { provider: 'bing', siteUrl, groups: ['crawl'] },
    ],
  });
  assert.deepEqual(
    audit.resources.map((r) => r.state),
    ['missing', 'configured', 'configured'],
  );
  assert.equal(audit.resources[1]!.searchScope, 'generativeAi');
  assert.throws(() =>
    auditCoverage(cfg, {
      version: 1,
      resources: [{ provider: 'gsc', siteUrl, searchScope: 'generativeAi', groups: ['queries'] }],
    }),
  );
});

test('new fixed origins reject credentials, unexpected paths, excessive datasets and wrong identities', async () => {
  const http = new HttpClient(async () => {
    throw Error('unexpected network');
  });
  for (const url of [
    'https://artifacthub.io/api/v1/users',
    'https://pypistats.org/api/packages/demo/overall?mirrors=true',
    'https://hub.docker.com/v2/namespaces/example/repositories/demo/tags',
  ]) {
    await assert.rejects(http.json(url), /anonymous/);
  }
  const url = `https://artifacthub.io/api/v1/packages/${packageId}/stars`;
  await assert.rejects(http.json(url, { headers: { Authorization: 'synthetic' } }), /anonymous/);
  await assert.rejects(http.json(url, { method: 'POST' }), /anonymous/);
  assert.equal(http.requests, 0);
  const [charts, image, python, node] = config.resources;
  await assert.rejects(
    collect(
      image!,
      'repository',
      ctx(config, [{ namespace: 'another', name: 'chart', pull_count: 1, star_count: 2 }]),
    ),
    /different repository/,
  );
  await assert.rejects(
    collect(charts!, 'views', ctx(config, [{ v: { '2026-10-12': -1 } }])),
    /invalid/,
  );
  await assert.rejects(
    collect(
      python!,
      'downloads',
      ctx(config, [
        {
          type: 'overall_downloads',
          package: 'sample-library',
          data: [{ date: '2026-10-13', category: 'with_mirrors', downloads: 1 }],
        },
      ]),
    ),
    /mirror/,
  );
  await assert.rejects(
    collect(node!, 'versions', ctx(config, [{ package: 'other', downloads: { '1.0.0': 1 } }])),
    /different package/,
  );
  const bounded = ctx(config, [{ package: '@example/chart', downloads: { a: 1, b: 2 } }]);
  bounded.config = { ...config, settings: { ...config.settings, maxRows: 1 } };
  await assert.rejects(collect(node!, 'versions', bounded), /budget/);
  for (const resource of [charts, image, python, node])
    assert.throws(() =>
      parseConfig({ ...config, resources: [{ ...resource, connection: 'invalid' }] }),
    );
});
