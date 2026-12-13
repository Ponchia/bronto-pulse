import { seedDemo, demoReleaseDate } from '../dist/demo.js';
import { Store } from '../dist/storage/store.js';
import { SqliteDriver } from '../dist/storage/sqlite.js';
import { addDays } from '../dist/time.js';
import { releaseReview, projectEvidence } from '../dist/mcp/domain.js';

// Build only from a new, in-memory fixture. No configuration, network or user database.
export async function examples() {
  const now = new Date('2026-06-05T12:00:00Z');
  const driver = new SqliteDriver(':memory:');
  try {
    const store = new Store(driver);
    await store.migrate();
    const config = await seedDemo(store, now, 'evidence');
    if (!config.demo) throw Error('Expected demo fixtures');
    driver.database.exec('PRAGMA query_only=ON');
    const context = { config, store, now };
    const releaseDate = demoReleaseDate(now);
    const cases = [
      ['GitHub views', 'bronto-ui', 'github.views', releaseDate],
      ['npm downloads', 'bronto-ui', 'npm.downloads', releaseDate],
      ['Missing days', 'bronto-annotations', 'github.views', addDays(releaseDate, 11)],
    ];
    return await Promise.all(
      cases.map(async ([name, projectId, metric, date]) => {
        const review = await releaseReview(context, {
          projectId,
          metric,
          releaseDate: date,
          days: 7,
        });
        const row = review.comparisons.items[0];
        const week = async (side) => {
          const { from, to, evidenceRef } = review[side];
          const response = await projectEvidence(context, {
            ...evidenceRef.arguments,
            seriesKey: row.seriesKey,
            includePoints: true,
          });
          const data = response.evidence.items[0];
          const points = Array.from({ length: 7 }, (_, i) => {
            const day = addDays(from, i);
            return {
              date: day,
              value: data.points.items.find((p) => p.date === day)?.value ?? null,
            };
          });
          if (
            row[side].value !== null &&
            (points.some((p) => p.value === null) ||
              points.reduce((s, p) => s + p.value, 0) !== row[side].value)
          )
            throw Error('Demo evidence mismatch');
          return { from, to, points, value: row[side].value };
        };
        return {
          name,
          metric,
          projectId,
          date,
          before: await week('before'),
          after: await week('after'),
          delta: row.absoluteChange,
          relative: row.relativeChange,
        };
      }),
    );
  } finally {
    driver.close();
  }
}
