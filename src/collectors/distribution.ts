import type { Resource } from '../config.js';
import { PulseError, invariant } from '../errors.js';
import { addDays, contains, dateInZone, day } from '../time.js';
import { array, number, object, text } from '../validation.js';
import { collected, entry, type CollectContext } from './context.js';
import type { Observation } from '../model.js';

function budget(count: number, ctx: CollectContext) {
  if (count > ctx.config.settings.maxRows)
    throw new PulseError(
      'ROW_LIMIT',
      'Public registry row budget exceeded. No partial data was published.',
    );
}
function requireRows(rows: Observation[]) {
  if (!rows.length)
    throw new PulseError(
      'UNAVAILABLE',
      'The registry returned no observations for this selection. Previous evidence was preserved.',
    );
}
function snapshot(
  metric: string,
  today: string,
  value: unknown,
  dimensions: Record<string, string> = {},
): Observation {
  return {
    ...entry(metric, today, number(value, 'registry counter', true), dimensions),
    kind: 'snapshot',
  };
}
function windowFor(ctx: CollectContext, limit: number) {
  const today = dateInZone(ctx.now);
  const earliest = addDays(today, -limit),
    yesterday = addDays(today, -1);
  const from = ctx.window.from < earliest ? earliest : ctx.window.from;
  const to = ctx.window.to > yesterday ? yesterday : ctx.window.to;
  if (from > to)
    throw new PulseError(
      'UNAVAILABLE',
      'The selection is outside the available completed registry dates.',
    );
  return { from, to };
}

export async function collectVersions(
  r: Extract<Resource, { provider: 'npm' }>,
  ctx: CollectContext,
) {
  invariant(r.collectVersions === true, 'npm version collection must be explicitly enabled.');
  const today = dateInZone(ctx.now);
  const response = object(
    await ctx.http.json(
      `https://api.npmjs.org/versions/${encodeURIComponent(r.package)}/last-week`,
    ),
  );
  invariant(response.package === r.package, 'npm returned a different package identity.');
  const pairs = Object.entries(object(response.downloads, 'weekly version counts'));
  budget(pairs.length, ctx);
  const rows = pairs.map(([version, count]) => {
    invariant(/^[0-9A-Za-z][0-9A-Za-z.+_-]{0,127}$/.test(version), 'Invalid npm version label.');
    return snapshot('npm.version_downloads_7d', today, count, { version });
  });
  requireRows(rows);
  return collected({ from: today, to: today }, rows, [
    'Last seven days per npm version as seen at collection. Never sum overlapping snapshots or add them to daily downloads.',
  ]);
}

export async function collectDockerHub(
  r: Extract<Resource, { provider: 'dockerhub' }>,
  ctx: CollectContext,
) {
  const [namespace, repository] = r.repository.split('/');
  const data = object(
    await ctx.http.json(
      `https://hub.docker.com/v2/namespaces/${namespace}/repositories/${repository}`,
    ),
  );
  invariant(
    data.namespace === namespace && data.name === repository,
    'Docker Hub returned a different repository.',
  );
  const today = dateInZone(ctx.now);
  return collected(
    { from: today, to: today },
    [
      snapshot('dockerhub.pulls', today, data.pull_count),
      snapshot('dockerhub.stars', today, data.star_count),
    ],
    ['Repository counters span all tags. A pull is not proof of installation.'],
  );
}

export async function collectPyPI(r: Extract<Resource, { provider: 'pypi' }>, ctx: CollectContext) {
  const window = windowFor(ctx, 180);
  const data = object(
    await ctx.http.json(`https://pypistats.org/api/packages/${r.package}/overall?mirrors=false`),
  );
  invariant(
    text(data.package, 'PyPI package', 128)
      .toLowerCase()
      .replace(/[-_.]+/g, '-') === r.package && data.type === 'overall_downloads',
    'PyPI Stats returned a different package or dataset.',
  );
  const values = array(data.data, 'PyPI daily rows');
  budget(values.length, ctx);
  const rows: Observation[] = [];
  const dates = new Set<string>();
  for (const raw of values) {
    const item = object(raw);
    invariant(
      item.category === 'without_mirrors',
      'PyPI Stats changed the requested mirror setting.',
    );
    const date = day(text(item.date, 'source date', 10));
    invariant(!dates.has(date), 'PyPI Stats returned a duplicate date.');
    dates.add(date);
    const count = number(item.downloads, 'daily downloads', true);
    if (contains(window, date))
      rows.push(
        entry('pypi.downloads', date, count, {}, 'observed', 'pypistats-without-mirrors-v1'),
      );
  }
  requireRows(rows);
  return collected(window, rows, ['Known mirrors excluded. Missing dates are unknown.']);
}

export async function collectArtifactHub(
  r: Extract<Resource, { provider: 'artifacthub' }>,
  group: string,
  ctx: CollectContext,
) {
  const base = `https://artifacthub.io/api/v1/packages/${r.packageId}`;
  const today = dateInZone(ctx.now);
  if (group === 'stars') {
    const data = object(await ctx.http.json(base + '/stars'));
    return collected({ from: today, to: today }, [
      snapshot('artifacthub.stars', today, data.stars),
    ]);
  }
  invariant(group === 'views', 'Unknown Artifact Hub group.');
  // Upstream supplies one calendar month. Limit reads to the last 28 complete UTC days.
  const window = windowFor(ctx, 28);
  const versions = object(await ctx.http.json(base + '/views'), 'Artifact Hub views');
  budget(Object.keys(versions).length, ctx);
  let count = 0;
  const sums = new Map<string, number>();
  for (const byDay of Object.values(versions)) {
    for (const [key, value] of Object.entries(object(byDay, 'version views'))) {
      budget(++count, ctx);
      const date = day(key);
      const views = number(value, 'listing views', true);
      if (contains(window, date))
        sums.set(date, number((sums.get(date) ?? 0) + views, 'combined listing views', true));
    }
  }
  const rows = [...sums].map(([date, value]) =>
    entry('artifacthub.views', date, value, {}, 'observed', 'artifacthub-views-all-versions-v1'),
  );
  requireRows(rows);
  return collected(window, rows, [
    'Listing views across versions. Missing dates are unknown. This source does not measure chart downloads.',
  ]);
}
