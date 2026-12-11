import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseConfig, assertHistoricalMappings, type Config } from '../src/config.js';
import { projectReport } from '../src/report.js';
import { projectGraph } from '../src/project-graph.js';
import { handle } from '../src/api/handler.js';
import { fixture, database, now, window } from './helpers.js';
import { auditCoverage } from '../src/coverage.js';

const registration = (extra = {}) => ({
  label: 'Public website',
  publication: 'public',
  effectiveFrom: '2026-12-11',
  indexing: 'intended',
  owner: { status: 'pending' },
  controller: { status: 'pending' },
  google: { status: 'blocked', note: 'Owner must grant property access', checkedAt: '2026-12-11' },
  bing: { status: 'blocked', note: 'Account credential unavailable', checkedAt: '2026-12-11' },
  audience: { status: 'pending', note: 'Measurement has not started' },
  ...extra,
});
function registered(): Config {
  const prior = fixture('npm');
  return parseConfig({
    ...prior,
    projects: [
      ...prior.projects,
      ...Array.from({ length: 10 }, (_, i) => ({
        id: 'website_' + i,
        label: 'Website ' + i,
        resources: [],
        websites: [
          {
            id: 'site',
            hostname: 'site' + i + '.example.org',
            sources: [],
            registration: registration(
              i === 1 ? { publication: 'draft', indexing: 'excluded' } : {},
            ),
          },
        ],
      })),
      {
        id: 'legacy',
        label: 'Legacy redirect',
        resources: [],
        websites: [
          {
            id: 'legacy',
            hostname: 'old.example.org',
            sources: [],
            registration: registration({
              publication: 'redirect',
              indexing: 'redirect',
              redirectTo: 'https://site0.example.org/',
            }),
          },
        ],
      },
    ],
  });
}

test('complete website register admits missing connections without inventing repositories or metrics', async () => {
  const before = fixture('npm'),
    config = registered();
  assertHistoricalMappings(before, config, '2026-12-11');
  assert.equal(config.resources.length, before.resources.length);
  assert.equal(config.projects.flatMap((p) => p.websites ?? []).length, 11);
  const store = await database(config);
  try {
    const report = await projectReport(config, store, 'website_1', window, now);
    assert.deepEqual(report.cards, []);
    assert.equal(report.websites?.[0]?.registration?.publication, 'draft');
    assert.equal(report.websites?.[0]?.registration?.indexing, 'excluded');
    assert.equal(report.websites?.[0]?.registration?.bing.status, 'blocked');
    assert.equal(report.websites?.[0]?.value, null);
    assert.equal(projectGraph(config, 'website_1').resources.length, 0);
    const response = await handle(
      new Request('https://pulse.test/api/v1/projects', {
        headers: { authorization: 'Bearer fixture-private-owner-token-for-testing' },
      }),
      {
        config,
        store,
        secrets: {},
        apiToken: 'fixture-private-owner-token-for-testing',
        asset: async () => new Response(''),
        now: () => now,
      },
    );
    const data = (await response.json()) as {
      projects: { id: string; websites?: { registration: { bing: { status: string } } }[] }[];
    };
    assert.equal(
      data.projects.find((p) => p.id === 'website_0')?.websites?.[0]?.registration.bing.status,
      'blocked',
    );
  } finally {
    store.driver.close?.();
  }
});

test('connected status, ownership and redirected properties require concrete supporting declarations', () => {
  for (const extra of [
    { google: { status: 'connected' } },
    { bing: { status: 'connected' } },
    { audience: { status: 'connected' } },
    { owner: { status: 'confirmed' } },
    { controller: { status: 'confirmed' } },
    { publication: 'redirect', indexing: 'redirect' },
  ])
    assert.throws(
      () =>
        parseConfig({
          ...fixture('npm'),
          projects: [
            {
              id: 'p',
              label: 'P',
              resources: [],
              websites: [
                {
                  id: 'site',
                  hostname: 'site.example.org',
                  sources: [],
                  registration: registration(extra),
                },
              ],
            },
          ],
        }),
      /requires|required/,
    );
});

test('shared-host paths stay isolated and cannot declare whole-host pageview authority', () => {
  const config = fixture('cloudflare', { hostname: 'pages.example.org', groups: ['pages'] });
  const input = {
    ...config,
    projects: [
      {
        id: 'project',
        label: 'Docs',
        resources: [
          {
            resource: 'source',
            scope: { hostname: 'pages.example.org', pathPrefix: '/docs' },
          },
        ],
        websites: [
          {
            id: 'docs',
            hostname: 'pages.example.org',
            pathPrefix: '/docs',
            sources: ['source'],
            registration: registration({
              audience: { status: 'connected', resource: 'source' },
            }),
          },
        ],
      },
    ],
  };
  const accepted = parseConfig(input);
  assert.equal(projectGraph(accepted, 'project').websites[0]?.pathPrefix, '/docs');
  assert.throws(
    () =>
      parseConfig({
        ...input,
        projects: [
          {
            ...input.projects[0],
            websites: [
              {
                ...input.projects[0]!.websites[0],
                pathPrefix: '/other',
              },
            ],
          },
        ],
      }),
    /same exact host\/path/,
  );
  assert.throws(
    () =>
      parseConfig({
        ...input,
        projects: [
          {
            ...input.projects[0],
            websites: [
              {
                ...input.projects[0]!.websites[0],
                pageviewsAuthority: [{ resource: 'source', effectiveFrom: '2026-12-11' }],
              },
            ],
          },
        ],
      }),
    /whole-site authority/,
  );
});

test('Bing property registration cannot claim a different host or unscoped shared-host path', () => {
  const base = {
    version: 1,
    connections: [{ id: 'bing', provider: 'bing', apiKeyEnv: 'BING_KEY' }],
    resources: [
      {
        id: 'search',
        provider: 'bing',
        connection: 'bing',
        siteUrl: 'https://pages.example.org/',
        timezone: 'America/Los_Angeles',
      },
    ],
    projects: [
      {
        id: 'docs',
        label: 'Docs',
        resources: [{ resource: 'search' }],
        websites: [
          {
            id: 'docs',
            hostname: 'pages.example.org',
            pathPrefix: '/docs',
            sources: [],
            registration: registration({ bing: { status: 'connected', resource: 'search' } }),
          },
        ],
      },
    ],
  };
  assert.throws(() => parseConfig(base), /exact website path binding/);
  const config = parseConfig({
    ...base,
    projects: [
      {
        ...base.projects[0],
        resources: [
          {
            resource: 'search',
            scope: { hostname: 'pages.example.org', pathPrefix: '/docs' },
          },
        ],
      },
    ],
  });
  assert.equal(config.projects[0]?.websites?.[0]?.registration?.bing.status, 'connected');
  assert.equal(
    auditCoverage(config, {
      version: 1,
      resources: [
        {
          provider: 'bing',
          siteUrl: 'https://pages.example.org/',
          groups: ['totals', 'pages'],
        },
      ],
    }).resources[0]?.state,
    'configured',
  );
});
