import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertHistoricalMappings, parseConfig, type Config } from '../src/config.js';
import { database } from './helpers.js';

function configuration(overall = 'https://example.com/docs/', bing = overall): Config {
  return parseConfig({
    version: 1,
    connections: [
      { id: 'google', provider: 'gsc', tokenEnv: 'GOOGLE_TEST_TOKEN' },
      { id: 'bing', provider: 'bing', apiKeyEnv: 'BING_TEST_TOKEN' },
    ],
    resources: [
      { id: 'overall', provider: 'gsc', connection: 'google', siteUrl: overall },
      { id: 'bing', provider: 'bing', connection: 'bing', siteUrl: bing, timezone: 'UTC' },
    ],
    projects: [
      {
        id: 'project',
        label: 'Proven project',
        resources: [
          { resource: 'overall', effectiveFrom: '2026-07-18' },
          { resource: 'bing', effectiveFrom: '2026-12-11' },
        ],
      },
    ],
  });
}
function extend(config: Config, from: string | undefined = '2026-07-18'): Config {
  const next = structuredClone(config);
  for (const binding of next.projects[0]!.resources) {
    if (binding.resource === 'bing') {
      if (from) binding.effectiveFrom = from;
      else delete binding.effectiveFrom;
    }
  }
  return next;
}
const assertRefused = (before: Config, after: Config) =>
  assert.throws(() => assertHistoricalMappings(before, after, '2026-12-11'), /Historical mapping/);

test('Bing history inherits the exact proven URL-prefix project binding without changing the source', async () => {
  const before = configuration();
  const after = extend(before);
  assertHistoricalMappings(before, after, '2026-12-11');
  assert.deepEqual(after.resources, before.resources);
  assert.deepEqual(after.projects[0]!.resources[0], before.projects[0]!.resources[0]);
  const store = await database(before);
  try {
    await store.register(after, new Date('2026-12-11T12:00:00Z'));
  } finally {
    store.driver.close?.();
  }
});

test('a proven domain admits only its exact root HTTPS property, not another host, path or port', () => {
  const before = configuration('sc-domain:example.com', 'https://example.com/');
  assertHistoricalMappings(before, extend(before), '2026-12-11');
  for (const url of [
    'https://sub.example.com/',
    'https://example.com/docs/',
    'https://example.com:8443/',
  ]) {
    const other = configuration('sc-domain:example.com', url);
    assertRefused(other, extend(other));
  }
});

test('Bing history refuses earlier dates, changed identity and wider page scopes', () => {
  const before = configuration();
  assertRefused(before, extend(before, '2026-07-17'));
  for (const field of ['siteUrl', 'timezone'] as const) {
    const after = extend(before);
    const source = after.resources[1]!;
    if (source.provider !== 'bing') assert.fail();
    if (field === 'siteUrl') source.siteUrl = 'https://elsewhere.example/';
    else source.timezone = 'Europe/Madrid';
    assertRefused(before, after);
  }
  const scoped = configuration('sc-domain:example.com', 'https://example.com/');
  for (const binding of scoped.projects[0]!.resources)
    binding.scope = { hostname: 'example.com', pathPrefix: '/docs' };
  assertHistoricalMappings(scoped, extend(scoped), '2026-12-11');
  const wider = extend(scoped);
  delete wider.projects[0]!.resources[1]!.scope;
  assertRefused(scoped, wider);
});

test('Bing inheritance requires overall web evidence in the same project', () => {
  for (const variation of ['ai', 'image', 'other-property', 'other-project']) {
    const before = configuration();
    const google = before.resources[0]!;
    if (google.provider !== 'gsc') assert.fail();
    if (variation === 'ai') google.searchScope = 'generativeAi';
    if (variation === 'image') google.searchType = 'image';
    if (variation === 'other-property') google.siteUrl = 'https://example.com/';
    if (variation === 'other-project') {
      const binding = before.projects[0]!.resources.shift()!;
      before.projects.push({ id: 'other', label: 'Other', description: '', resources: [binding] });
    }
    assertRefused(before, extend(before));
  }
});

test('Bing history preserves proven gaps and cannot remove previously attributed dates', () => {
  const before = configuration();
  const binding = before.projects[0]!.resources[0]!;
  before.projects[0]!.resources = [
    { ...binding, effectiveTo: '2026-08-01' },
    { ...binding, effectiveFrom: '2026-09-01' },
    before.projects[0]!.resources[1]!,
  ];
  assertRefused(before, extend(before));
  const after = structuredClone(before);
  after.projects[0]!.resources = [
    ...before.projects[0]!.resources.slice(0, 2),
    {
      resource: 'bing',
      effectiveFrom: '2026-07-18',
      effectiveTo: '2026-08-01',
      allowShared: false,
    },
    { resource: 'bing', effectiveFrom: '2026-09-01', allowShared: false },
  ];
  assertHistoricalMappings(before, after, '2026-12-11');
  const existing = extend(configuration());
  assertRefused(existing, extend(existing, '2026-08-01'));
});

test('an already unbounded matching overall binding can prove the same Bing history scope', () => {
  const before = configuration();
  delete before.projects[0]!.resources[0]!.effectiveFrom;
  const after = extend(before);
  delete after.projects[0]!.resources[1]!.effectiveFrom;
  assertHistoricalMappings(before, after, '2026-12-11');
});
