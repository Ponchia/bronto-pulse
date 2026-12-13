#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { validateCliInput } from './cli-options.js';
import { readFileSync, realpathSync } from 'node:fs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { parseConfig, type Config, type Provider } from './config.js';
import { connectorCatalog, hasConnector } from './collectors/registry.js';
import { PulseError, safeError } from './errors.js';
import { Store } from './storage/store.js';
import { SqliteDriver } from './storage/sqlite.js';
import { d1OperatorDriver } from './storage/d1-http.js';
import { recordReview, readReviewHistory, readReviewRecord, reviewSummary } from './journal.js';
import { validateReviewInput } from './review-record.js';
import { sync, doctor, probe, MAX_PROBE_DAYS } from './sync.js';
import { collectReconciliation } from './reconcile.js';
import { projectReport, portfolio, markdownReport } from './report.js';
import { channelReview, formatChannels } from './channels.js';
import { demoReleaseDate, seedDemo, type DemoScenario } from './demo.js';
import { McpReadError, releaseReview } from './mcp/domain.js';
import { startServer } from './server.js';
import { dateInZone, day, reportRange, range } from './time.js';
import { planCollection, markdownPlan } from './plan.js';
import { projectBrief, markdownBrief } from './brief.js';
import { ownerReview, markdownReview } from './review.js';
import { csvReport } from './report-export.js';
import { visibilityCli, privateJson } from './visibility-cli.js';
import { inspectUrls } from './inspection.js';
import { auditCoverage } from './coverage.js';
import { observedCoverage } from './coverage-report.js';
import { projectGraph } from './project-graph.js';
import { nodeSelfHosted } from './selfhost/node-transport.js';

// The package manifest is the one version source for a checkout and the published archive.
const VERSION: string = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
).version;
const HELP = `Riscontro ${VERSION} — private project analytics, not a visitor tracker

riscontro init                           Create a validated example configuration
riscontro init --project ID --package NAME [--repository OWNER/REPO]
riscontro init --project ID             Add any combination of the following sources
  --repository OWNER/REPO [--helm-chart NAME]    GitHub counters and release assets
  --package NAME [--npm-versions]               npm daily counts and optional weekly version data
  --artifacthub PACKAGE_UUID --dockerhub OWNER/REPO --pypi NORMALIZED_NAME
  --gsc PROPERTY [--google-ai] --bing URL --bing-timezone ZONE [--bing-crawl]
riscontro channels PROJECT [--days 28] [--json]  Compare source coverage and current counters
riscontro validate                       Validate project mappings and credential references
riscontro coverage --input FILE         Offline GitHub/npm and website-source coverage; no DB or API access
riscontro coverage-report --input FILE  Read intended coverage, publications and source lag from existing storage
riscontro connectors                     Offline built-in source capabilities; no credentials needed
riscontro graph PROJECT                  Explicit resource relationships; no DB, credentials or network
riscontro plan [--from DATE --to DATE]   Offline, bounded collection plan; no DB or API access
riscontro sync [--provider github]       Collect bounded source windows; --due-only for due jobs
riscontro reconcile                    Revisit one opted-in GSC dataset/day; local SQLite only
riscontro backfill --from DATE --to DATE Collect planned chunks with an explicit job budget
riscontro probe [--from DATE --to DATE]  Read-only capability check; explicit windows up to 7 days
riscontro inspect --resource ID --input FILE  Inspect an explicit JSON list of 1–20 GSC URLs
riscontro visibility template|report|promptfoo  Offline benchmark; --suite FILE, --session FILE or --input FILE
riscontro doctor                         Check coverage, freshness and credential availability
riscontro report PROJECT [--days 30]      Source-aware report; --format json|markdown|csv
riscontro brief [PROJECT]                Evidence-based summary; omitting ID covers portfolio
riscontro review [--days 30]              Read-only portfolio agenda and next checks
riscontro release-review --demo          Compare two synthetic weeks in memory
riscontro release-review PROJECT --date YYYY-MM-DD [--days 7] [--metric github.views] [--json]
                                         Compare 1–90 complete days either side, excluding release day
riscontro review-record --input FILE    Save an explicit conclusion with a frozen evidence snapshot
riscontro review-history PROJECT        Read past conclusions; --review-id ID retrieves frozen evidence
riscontro mcp --demo                    Try read-only MCP with synthetic data in memory
riscontro mcp --db FILE                 Serve an existing Riscontro database over stdio
riscontro mcp-config --demo | --db FILE Print a local MCP client configuration without installing it
riscontro compare PROJECT...             Side-by-side reports, never a universal adoption score
riscontro export --out private.json      Portable private snapshot; refuses active collectors
riscontro import --input private.json    Restore into an EMPTY database, transactionally
riscontro annotate --resource ID --title TEXT [--date YYYY-MM-DD]
riscontro compact                        Remove old, unreachable staging rows only
riscontro serve [--port 4177]             Authenticated read-only UI/API (loopback default)
riscontro demo [--serve --scenario evidence]  Seed isolated SYNTHETIC portfolio or cross-source evidence data

Options: --config FILE (pulse.config.json), --db FILE (.pulse/pulse.db),
 --from YYYY-MM-DD --to YYYY-MM-DD, --resource ID, --group GROUP,
 --max-jobs N --chunk-days N --rotate --dry-run, --json, --format FORMAT,
 Sync/reconcile: --ready-only and --execution-profile free for bounded provider requests.
 --out FILE (exclusive private output), --input FILE, --port N.
 Review record: --expected-revision SHA256 guards the current evidence cited by MCP.
 Operator commands may use --remote-d1 with account/database/token environment settings;
 this reads the hosted configuration and cannot combine with --config or --db.
 Serve only: --host 127.0.0.1|0.0.0.0 and --public-origin https://HOST for a trusted TLS reverse proxy.
Credentials are read from environment variables named by connections.
No command creates a visitor tracker or publishes your collected data.
`;
const numeric = (v: string | undefined, fallback: number) => {
  const n = v === undefined ? fallback : Number(v);
  if (!Number.isSafeInteger(n) || n < 1)
    throw new PulseError('CONFIG', 'Numeric option must be a positive integer.');
  return n;
};
async function configFrom(path: string): Promise<Config> {
  try {
    return parseConfig(JSON.parse(await readFile(path, 'utf8')));
  } catch (error) {
    if (error instanceof PulseError) throw error;
    throw new PulseError(
      'CONFIG',
      'Cannot read configuration. Run riscontro init or pass --config.',
    );
  }
}
export async function main(argv = process.argv.slice(2)): Promise<number> {
  const {
    values: v,
    positionals,
    tokens,
  } = parseArgs({
    args: argv,
    allowPositionals: true,
    tokens: true,
    options: {
      config: { type: 'string' },
      project: { type: 'string' },
      package: { type: 'string' },
      repository: { type: 'string' },
      'npm-versions': { type: 'boolean' },
      'helm-chart': { type: 'string' },
      dockerhub: { type: 'string' },
      artifacthub: { type: 'string' },
      pypi: { type: 'string' },
      gsc: { type: 'string' },
      'google-ai': { type: 'boolean' },
      bing: { type: 'string' },
      'bing-timezone': { type: 'string' },
      'bing-crawl': { type: 'boolean' },
      db: { type: 'string' },
      demo: { type: 'boolean' },
      'remote-d1': { type: 'boolean' },
      'review-id': { type: 'string' },
      'expected-revision': { type: 'string' },
      limit: { type: 'string' },
      json: { type: 'boolean' },
      provider: { type: 'string' },
      resource: { type: 'string' },
      group: { type: 'string' },
      from: { type: 'string' },
      to: { type: 'string' },
      days: { type: 'string' },
      'max-jobs': { type: 'string' },
      rotate: { type: 'boolean' },
      'due-only': { type: 'boolean' },
      'ready-only': { type: 'boolean' },
      'execution-profile': { type: 'string' },
      'dry-run': { type: 'boolean' },
      'chunk-days': { type: 'string' },
      format: { type: 'string' },
      out: { type: 'string' },
      input: { type: 'string' },
      suite: { type: 'string' },
      session: { type: 'string' },
      port: { type: 'string' },
      host: { type: 'string' },
      'public-origin': { type: 'string' },
      title: { type: 'string' },
      date: { type: 'string' },
      metric: { type: 'string' },
      serve: { type: 'boolean' },
      scenario: { type: 'string' },
      help: { type: 'boolean' },
      version: { type: 'boolean' },
    },
  });
  const command = positionals[0] ?? 'help';
  if (v.version) {
    console.log(VERSION);
    return 0;
  }
  if (v.help || command === 'help') {
    console.log(HELP);
    return 0;
  }
  if (v.format && !['json', 'markdown', 'csv'].includes(v.format))
    throw new PulseError('CONFIG', 'Output format must be json, markdown or csv.');
  if (v.json && v.format && v.format !== 'json')
    throw new PulseError('CONFIG', '--json conflicts with the selected output format.');
  if (v.format && !['report', 'brief', 'review'].includes(command))
    throw new PulseError('CONFIG', '--format applies only to report, brief or review.');
  if (['brief', 'review'].includes(command) && v.format === 'csv')
    throw new PulseError(
      'CONFIG',
      'Brief and review support json or markdown. Use report --format csv for metric rows.',
    );
  if (v.scenario && command !== 'demo')
    throw new PulseError('CONFIG', '--scenario applies only to the synthetic demo.');
  if (command === 'demo' && v.scenario && !['portfolio', 'evidence'].includes(v.scenario))
    throw new PulseError('CONFIG', 'Unknown demo scenario; use portfolio or evidence.');
  if (v['due-only'] && (command !== 'sync' || v.rotate || v.from || v.to || v.days || v['dry-run']))
    throw new PulseError(
      'CONFIG',
      'Due-only selection requires sync without rotation, explicit dates or offline dry-run.',
    );
  if (v['dry-run'] && (v['ready-only'] || v['execution-profile'] !== undefined))
    throw new PulseError(
      'CONFIG',
      'Offline dry-run cannot apply credential readiness or execution profiles.',
    );
  if (v['dry-run'] && !['sync', 'backfill'].includes(command))
    throw new PulseError(
      'CONFIG',
      '--dry-run applies to sync or backfill; plan is always read-only.',
    );
  if (v['chunk-days'] && !['plan', 'backfill'].includes(command))
    throw new PulseError('CONFIG', '--chunk-days applies only to plan or backfill.');
  if (command === 'probe') {
    if (v.days !== undefined || v.rotate)
      throw new PulseError(
        'CONFIG',
        'Probe uses a source-local day or explicit --from and --to; --days and --rotate do not apply.',
      );
    if ((v.from === undefined) !== (v.to === undefined))
      throw new PulseError('CONFIG', 'A dated probe requires both --from and --to.');
  }
  if (v.out && !['report', 'brief', 'review', 'export', 'inspect', 'visibility'].includes(command))
    throw new PulseError(
      'CONFIG',
      '--out applies to report, brief, review, export, inspect or visibility.',
    );
  validateCliInput(
    command,
    positionals.slice(1),
    v,
    tokens.flatMap((token) => (token.kind === 'option' ? [token.name] : [])),
  );
  if (v['execution-profile'] !== undefined && v['execution-profile'] !== 'free')
    throw new PulseError('CONFIG', 'Invalid execution profile; supported value is free.');
  if (
    v['execution-profile'] === 'free' &&
    v['max-jobs'] !== undefined &&
    Number(v['max-jobs']) !== 1
  )
    throw new PulseError('CONFIG', 'The Free execution profile requires exactly one job.');
  const collectionBounds =
    v['remote-d1'] || v['execution-profile'] === 'free'
      ? { maximumRequests: 8, maximumBytes: 262144, maximumRows: 250, retryRateLimits: false }
      : {};
  const probeWindow =
    command === 'probe' && v.from !== undefined && v.to !== undefined
      ? range(v.from, v.to, MAX_PROBE_DAYS)
      : undefined;
  const now = new Date();
  // Installation-owned capability for self-hosted analytics instances (ADR
  // 0004). Only this Node entry point creates it; no flag or config selects it.
  const bindings = { selfHosted: nodeSelfHosted(process.env) };
  const selection = {
    provider: v.provider as Provider | undefined,
    resourceId: v.resource,
    group: v.group,
  };
  const planOptions = {
    ...selection,
    now,
    window:
      v.from || v.to
        ? reportRange({ from: v.from, to: v.to, days: numeric(v.days, 14) }, now)
        : undefined,
    chunkDays: v['chunk-days'] ? numeric(v['chunk-days'], 7) : undefined,
    maxJobs: v['max-jobs'] ? numeric(v['max-jobs'], 64) : undefined,
  };
  const plannedOptions = (config: Config) => ({
    ...planOptions,
    window:
      v.from || v.to || v.days
        ? reportRange(
            { from: v.from, to: v.to, days: numeric(v.days, config.settings.lookbackDays) },
            now,
          )
        : undefined,
  });
  if (command === 'visibility') return visibilityCli(positionals[1], v);
  if (command === 'connectors') {
    if (
      positionals.length !== 1 ||
      v.config ||
      v.db ||
      v.input ||
      v.provider ||
      v.resource ||
      v.group
    )
      throw new PulseError(
        'CONFIG',
        'Connector discovery accepts no installation or source selection.',
      );
    console.log(JSON.stringify({ schemaVersion: 1, connectors: connectorCatalog() }, null, 2));
    return 0;
  }
  if (v['remote-d1'] && (v.config !== undefined || v.db !== undefined))
    throw new PulseError(
      'CONFIG',
      'Remote D1 reads its authoritative configuration; omit --config and --db.',
    );
  if (
    v['remote-d1'] &&
    command === 'sync' &&
    (!v.resource ||
      !v.group ||
      !v.from ||
      v.to !== v.from ||
      v.rotate ||
      v['due-only'] ||
      (v['max-jobs'] !== undefined && v['max-jobs'] !== '1'))
  )
    throw new PulseError(
      'CONFIG',
      'Remote sync requires one explicit resource, group and source day (--from equals --to), with one job.',
    );
  if (v.limit !== undefined && Number(v.limit) > 100)
    throw new PulseError('CONFIG', 'Review history limit must be between 1 and 100.');
  const configPath = resolve(v.config ?? 'pulse.config.json');
  if (command === 'graph') {
    if (positionals.length !== 2 || Object.keys(v).some((key) => !['config', 'json'].includes(key)))
      throw new PulseError(
        'CONFIG',
        'Use riscontro graph PROJECT --config FILE --json; graph reads configuration only.',
      );
    const config = await configFrom(configPath);
    console.log(JSON.stringify(projectGraph(config, positionals[1]!), null, 2));
    return 0;
  }
  if (command === 'coverage') {
    if (!v.input || positionals.length !== 1)
      throw new PulseError('CONFIG', 'Use riscontro coverage --input inventory.json.');
    const config = await configFrom(configPath);
    const input = await privateJson(resolve(v.input), 256 * 1024);
    const result = auditCoverage(config, input);
    console.log(JSON.stringify(result, null, 2));
    return result.configured ? 0 : 2;
  }
  if (command === 'probe') {
    const config = await configFrom(configPath);
    const result = await probe(config, process.env, {
      ...selection,
      now,
      maxJobs: planOptions.maxJobs,
      bindings,
      window: probeWindow,
    });
    console.log(JSON.stringify(result, null, 2));
    return result.omittedJobs || result.results.some((x) => x.status === 'unavailable') ? 2 : 0;
  }

  if (command === 'plan' || command === 'validate' || v['dry-run']) {
    const config = await configFrom(configPath);
    if (v.rotate && v['dry-run'])
      throw new PulseError(
        'CONFIG',
        'Offline planning does not read the rotation cursor. Omit --rotate to preview date jobs.',
      );
    const result =
      command === 'validate'
        ? { valid: true, projects: config.projects.length, resources: config.resources.length }
        : planCollection(config, {
            ...plannedOptions(config),
            chunkDays: command === 'sync' ? 366 : planOptions.chunkDays,
          });
    console.log(
      v.json
        ? JSON.stringify(result, null, 2)
        : 'jobs' in result
          ? markdownPlan(result)
          : 'Configuration is valid; no database or provider connection was opened.',
    );
    return 0;
  }

  if (command === 'init') {
    let example: string;
    if (v['npm-versions'] && !v.package)
      throw new PulseError('CONFIG', '--npm-versions requires --package.');
    if (v['helm-chart'] && !v.repository)
      throw new PulseError('CONFIG', '--helm-chart requires --repository.');
    if (v['google-ai'] && !v.gsc) throw new PulseError('CONFIG', '--google-ai requires --gsc.');
    if (Boolean(v.bing) !== Boolean(v['bing-timezone']) || (v['bing-crawl'] && !v.bing))
      throw new PulseError(
        'CONFIG',
        'Use --bing and --bing-timezone together for Bing statistics.',
      );
    const sources = [
      v.package,
      v.repository,
      v.artifacthub,
      v.pypi,
      v.dockerhub,
      v.gsc,
      v.bing,
    ].some(Boolean);
    if (v.project || sources) {
      if (!v.project || !sources)
        throw new PulseError(
          'CONFIG',
          'Supply --project ID and at least one source, such as --package NAME or --repository OWNER/REPO.',
        );
      const resources = [
        ...(v.package
          ? [
              {
                id: 'package',
                provider: 'npm',
                package: v.package,
                collectVersions: v['npm-versions'],
              },
            ]
          : []),
        ...(v.repository
          ? [
              {
                id: 'repository',
                provider: 'github',
                repository: v.repository,
                helmChart: v['helm-chart'],
                connection: 'github',
                groups: ['repository', 'releases'],
              },
            ]
          : []),
        ...(v.artifacthub
          ? [{ id: 'artifacthub', provider: 'artifacthub', packageId: v.artifacthub }]
          : []),
        ...(v.pypi ? [{ id: 'pypi', provider: 'pypi', package: v.pypi }] : []),
        ...(v.dockerhub
          ? [{ id: 'dockerhub', provider: 'dockerhub', repository: v.dockerhub }]
          : []),
        ...(v.gsc
          ? [
              {
                id: 'google',
                provider: 'gsc',
                siteUrl: v.gsc,
                connection: 'gsc',
                collectQueries: false,
              },
            ]
          : []),
        ...(v['google-ai']
          ? [
              {
                id: 'google-ai',
                provider: 'gsc',
                siteUrl: v.gsc,
                connection: 'gsc',
                searchScope: 'generativeAi',
                collectQueries: false,
              },
            ]
          : []),
        ...(v.bing
          ? [
              {
                id: 'bing',
                provider: 'bing',
                siteUrl: v.bing,
                timezone: v['bing-timezone'],
                connection: 'bing',
                collectQueries: false,
                collectCrawlStats: v['bing-crawl'],
              },
            ]
          : []),
      ];
      const config = {
        version: 1,
        connections: [
          ...(v.repository ? [{ id: 'github', provider: 'github', tokenEnv: 'GITHUB_TOKEN' }] : []),
          ...(v.gsc
            ? [{ id: 'gsc', provider: 'gsc', serviceAccountJsonEnv: 'GSC_SERVICE_ACCOUNT_JSON' }]
            : []),
          ...(v.bing
            ? [{ id: 'bing', provider: 'bing', apiKeyEnv: 'BING_WEBMASTER_API_KEY' }]
            : []),
        ],
        resources,
        projects: [
          {
            id: v.project,
            label: v.project,
            resources: resources.map(({ id }) => ({ resource: id })),
          },
        ],
      };
      parseConfig(config);
      example = JSON.stringify(config, null, 2) + '\n';
    } else
      example = await readFile(
        fileURLToPath(new URL('../examples/quickstart.json', import.meta.url)),
        'utf8',
      );
    try {
      await writeFile(configPath, example, { flag: 'wx', mode: 0o600 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST')
        throw new PulseError(
          'CONFIG',
          'Configuration already exists. Review it or choose a new --config path.',
        );
      throw error;
    }
    console.log(
      `Created ${configPath}. Review projects, sources and credential references before sync.`,
    );
    return 0;
  }
  const isDemo = command === 'demo';
  const scenario: DemoScenario = v.scenario === 'evidence' ? 'evidence' : 'portfolio';
  const dbPath = resolve(
    v.db ??
      (isDemo
        ? scenario === 'evidence'
          ? '.pulse/demo-evidence.db'
          : '.pulse/demo.db'
        : '.pulse/pulse.db'),
  );
  // Read bounded bytes and parse before creating a restore destination. An invalid
  // private JSON file must not create a database or echo its contents.
  const archive = command === 'import' ? await privateJson(v.input, 100 * 1024 * 1024) : undefined;
  let inspectionInput: string[] | undefined;
  if (command === 'inspect') {
    const input = await privateJson(v.input, 65536);
    if (!Array.isArray(input) || input.some((url) => typeof url !== 'string'))
      throw new PulseError('CONFIG', 'Inspection input must be a JSON array of URL strings.');
    inspectionInput = input;
  }
  if (command === 'coverage-report') {
    const input = await privateJson(v.input, 256 * 1024);
    const store = new Store(
      v['remote-d1'] ? d1OperatorDriver(process.env) : new SqliteDriver(dbPath, { readOnly: true }),
    );
    try {
      if ((await store.getSetting('schema_version')) !== '1')
        throw new PulseError('SCHEMA', 'Coverage requires an existing supported database.');
      const config = await store.getConfig();
      if (!config)
        throw new PulseError('CONFIG', 'Coverage requires an existing registered database.');
      if (v.config && JSON.stringify(await configFrom(configPath)) !== JSON.stringify(config))
        throw new PulseError(
          'CONFLICT',
          'Coverage configuration differs from the registered database. Reconcile it explicitly before reading evidence.',
        );
      const result = await observedCoverage(config, store, input, now);
      console.log(JSON.stringify(result, null, 2));
      return result.configurationAudit.configured ? 0 : 2;
    } finally {
      store.driver.close?.();
    }
  }
  if (
    command === 'mcp' ||
    command === 'mcp-config' ||
    command === 'release-review' ||
    command === 'channels'
  ) {
    if (command === 'release-review' && v.date) day(v.date);
    let driver: SqliteDriver;
    try {
      driver = v.demo ? new SqliteDriver(':memory:') : new SqliteDriver(dbPath, { readOnly: true });
    } catch {
      throw new PulseError(
        'UNAVAILABLE',
        v.demo
          ? 'Could not start the in-memory demo.'
          : `Cannot open the Riscontro database read-only. Check --db and file permissions. Run riscontro sync separately to collect data, or try riscontro ${command} --demo without an account.`,
      );
    }
    const store = new Store(driver);
    try {
      if (v.demo) {
        await store.migrate();
        await seedDemo(store, now, 'evidence');
        driver.database.exec('PRAGMA query_only=ON');
      }
      if ((await store.getSetting('schema_version')) !== '1')
        throw new PulseError('SCHEMA', 'Read-only access requires an existing supported database.');
      const config = await store.getConfig();
      if (!config)
        throw new PulseError(
          'CONFIG',
          'Read-only access requires an existing registered database. Run an explicit setup or collection first.',
        );
      if (v.config && JSON.stringify(await configFrom(configPath)) !== JSON.stringify(config))
        throw new PulseError(
          'CONFLICT',
          'Configuration differs from the registered database. Reconcile it explicitly before reading evidence.',
        );
      if (command === 'channels') {
        const result = await channelReview(
          config,
          store,
          positionals[1]!,
          numeric(v.days, 28),
          now,
        );
        driver.close();
        console.log(v.json ? JSON.stringify(result, null, 2) : formatChannels(result));
        return 0;
      }
      if (command === 'release-review') {
        const projectId = positionals[1] ?? 'bronto-ui';
        const result = await releaseReview(
          { config, store, now },
          {
            projectId,
            releaseDate: v.date ?? demoReleaseDate(now),
            days: numeric(v.days, 7),
            metric: v.metric,
            resourceId: v.resource,
            limit: Number.MAX_SAFE_INTEGER,
          },
        );
        driver.close();
        if (v.json) console.log(JSON.stringify(result, null, 2));
        else {
          console.log(
            `${result.demo ? 'SYNTHETIC DEMO · ' : ''}${projectId} · release ${result.releaseDate}`,
          );
          console.log(
            `${result.before.from} to ${result.before.to}  →  ${result.after.from} to ${result.after.to}`,
          );
          if (!result.comparisons.total) console.log('No series matched this selection.');
          for (const row of result.comparisons.items) {
            const change = row.absoluteChange;
            const delta = change === null ? row.reason : `${change > 0 ? '+' : ''}${change}`;
            console.log(
              `${row.resourceId} / ${row.metric}  ${row.before.value ?? '—'} → ${row.after.value ?? '—'}  (${delta})`,
            );
          }
          console.log(result.guidance);
        }
        return 0;
      }
      if (command === 'mcp-config') {
        const cli = fileURLToPath(import.meta.url);
        if (!cli.endsWith('.js'))
          throw new PulseError(
            'CONFIG',
            'Run the installed riscontro binary or build first and run node dist/cli.js mcp-config.',
          );
        const args = v.demo
          ? ['--demo']
          : ['--db', dbPath, ...(v.config ? ['--config', configPath] : [])];
        console.log(
          JSON.stringify(
            {
              mcpServers: {
                riscontro: {
                  type: 'stdio',
                  command: process.execPath,
                  args: [cli, 'mcp', ...args],
                },
              },
            },
            null,
            2,
          ),
        );
        driver.close();
        return 0;
      }
      const { startPulseMcpStdio } = await import('./mcp/stdio.js');
      await startPulseMcpStdio(
        { config, store, ...(v.demo ? { now } : { secrets: process.env, bindings }) },
        {
          version: VERSION,
          onClose: () => store.driver.close?.(),
        },
      );
      return 0;
    } catch (error) {
      store.driver.close?.();
      if (error instanceof McpReadError)
        throw new PulseError(error.code === 'NOT_FOUND' ? 'NOT_FOUND' : 'CONFIG', error.message);
      if (error instanceof PulseError) throw error;
      throw new PulseError(
        'UNAVAILABLE',
        `Check the Riscontro SQLite database and schema with riscontro doctor, or try riscontro ${command} --demo. No provider data was fetched.`,
      );
    }
  }
  const reviewInput =
    command === 'review-record'
      ? validateReviewInput(await privateJson(v.input, 65536))
      : undefined;
  const store = new Store(
    v['remote-d1'] ? d1OperatorDriver(process.env) : new SqliteDriver(dbPath),
  );
  if (v['remote-d1']) {
    if ((await store.getSetting('schema_version')) !== '1')
      throw new PulseError('SCHEMA', 'Remote database requires the supported operator migrations.');
  } else await store.migrate();
  let hold = false;
  try {
    if (command === 'import') {
      await store.import(archive);
      console.log('Import completed atomically into the empty database.');
      return 0;
    }
    let config: Config;
    if (isDemo) {
      config = await seedDemo(store, now, scenario);
      const path = resolve(
        scenario === 'evidence' ? '.pulse/demo-evidence.config.json' : '.pulse/demo.config.json',
      );
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await writeFile(path, JSON.stringify(config, null, 2) + '\n', { mode: 0o600 });
      console.log(`SYNTHETIC demo data seeded in ${dbPath}. No provider requests were made.`);
      if (!v.serve) {
        console.log(`Open it: riscontro serve --config ${path} --db ${dbPath}`);
        return 0;
      }
    } else if (v['remote-d1']) {
      const registered = await store.getConfig();
      if (!registered)
        throw new PulseError('CONFIG', 'The remote database has no registered configuration.');
      config = registered;
    } else config = await configFrom(configPath);
    if (!v['remote-d1']) await store.register(config);
    if (command === 'review-record') {
      const record = await recordReview(config, store, reviewInput, now, v['expected-revision']);
      console.log(JSON.stringify(reviewSummary(record), null, 2));
      return 0;
    }
    if (command === 'review-history') {
      const projectId = positionals[1]!;
      const result = v['review-id']
        ? await readReviewRecord(config, store, projectId, v['review-id'])
        : {
            schemaVersion: 1,
            projectId,
            reviews: (await readReviewHistory(config, store, projectId, numeric(v.limit, 20))).map(
              reviewSummary,
            ),
          };
      console.log(JSON.stringify(result, null, 2));
      return 0;
    }
    if (command === 'inspect') {
      if (!v.resource)
        throw new PulseError('CONFIG', 'Inspection requires --resource ID and --input FILE.');
      const results = await inspectUrls(config, v.resource, inspectionInput!, process.env);
      await store.addInspections(results);
      const output =
        JSON.stringify({ schemaVersion: 1, resourceId: v.resource, results }, null, 2) + '\n';
      if (v.out) await writeFile(v.out, output, { flag: 'wx', mode: 0o600 });
      else console.log(output);
      return results.some((row) => row.status !== 'observed') ? 2 : 0;
    }
    const today = dateInZone(now),
      period = reportRange({ from: v.from, to: v.to, days: numeric(v.days, 30) }, now);
    const emit = async (value: unknown, text: string, format = 'markdown') => {
      const output =
        v.json || v.format === 'json' || format === 'json'
          ? JSON.stringify(value, null, 2) + '\n'
          : text;
      if (v.out) {
        await writeFile(v.out, output, { flag: 'wx', mode: 0o600 });
        console.log('Private report written without overwriting any existing file.');
      } else console.log(output);
    };
    const print = (value: unknown, text?: string) =>
      console.log(v.json || !text ? JSON.stringify(value, null, 2) : text);
    if (command === 'reconcile') {
      const key = 'reconciliation-scheduler';
      const owner = crypto.randomUUID();
      if (!(await store.acquire(key, owner)))
        throw new PulseError('CONFLICT', 'Another collector holds the reconciliation scheduler.');
      try {
        const result = await collectReconciliation(config, store, process.env, {
          ...selection,
          ...collectionBounds,
          readyOnly: v['ready-only'],
          now,
          bindings,
        });
        print(result);
        return result.results.some((row) => row.status === 'failed') ? 2 : 0;
      } finally {
        await store.release(key, owner);
      }
    }
    if (command === 'sync') {
      if (v.provider && !hasConnector(v.provider))
        throw new PulseError('CONFIG', 'Unknown provider.');
      const results = await sync(config, store, process.env, {
        provider: v.provider as Provider | undefined,
        resourceId: v.resource,
        group: v.group,
        window: plannedOptions(config).window,
        maxJobs: v['max-jobs']
          ? numeric(v['max-jobs'], 1)
          : v['due-only'] || v['remote-d1'] || v['execution-profile'] === 'free'
            ? 1
            : undefined,
        ...collectionBounds,
        readyOnly: v['ready-only'],
        rotate: v.rotate,
        dueOnly: v['due-only'],
        bindings,
      });
      print(
        results,
        results
          .map(
            (x) =>
              `${x.status.padEnd(7)} ${x.resourceId}/${x.group}: ${x.rows} rows, ${x.requests} requests${x.code ? ' · ' + x.code + ': ' + x.message : ''}`,
          )
          .join('\n'),
      );
      return results.some((x) => x.status === 'failed') ? 2 : 0;
    }
    if (command === 'backfill') {
      if (!v.from || !v.to)
        throw new PulseError(
          'CONFIG',
          'Backfill requires both --from and --to. Review riscontro plan first.',
        );
      const plan = planCollection(config, plannedOptions(config));
      if (plan.omittedJobs)
        throw new PulseError(
          'ROW_LIMIT',
          'Backfill plan exceeds the job budget. Narrow the selection or explicitly raise --max-jobs; no provider requests were made.',
        );
      if (!plan.jobs.length)
        throw new PulseError('UNAVAILABLE', 'No provider-retrievable dates remain in this plan.');
      const results = [];
      for (const job of plan.jobs)
        results.push(
          ...(await sync(config, store, process.env, {
            resourceId: job.resourceId,
            group: job.group,
            window: job.window,
            now,
            bindings,
          })),
        );
      print({ plan, results });
      return results.some((r) => r.status === 'failed') ? 2 : 0;
    }
    if (command === 'doctor') {
      const result = await doctor(config, store, process.env, undefined, bindings);
      print(
        result,
        result.resources
          .map(
            (x) =>
              `${x.status.padEnd(20)} ${x.resourceId}/${x.group}${x.lastSuccess ? ' last success ' + x.lastSuccess : ''}`,
          )
          .join('\n'),
      );
      return result.healthy ? 0 : 2;
    }
    if (command === 'report') {
      const id = positionals[1];
      if (!id) throw new PulseError('CONFIG', 'Pass a project ID.');
      const result = await projectReport(config, store, id, period);
      await emit(result, v.format === 'csv' ? csvReport(result) : markdownReport(result));
      return 0;
    }
    if (command === 'brief') {
      const ids = positionals[1] ? [positionals[1]] : config.projects.map((p) => p.id);
      const briefs = [];
      for (const id of ids) {
        const report = await projectReport(config, store, id, period, now);
        briefs.push(projectBrief(report, 20, report.resources));
      }
      await emit(
        positionals[1]
          ? briefs[0]
          : { schemaVersion: 1, demo: config.demo, window: period, briefs },
        briefs.map(markdownBrief).join('\n---\n'),
      );
      return 0;
    }
    if (command === 'review') {
      const result = ownerReview(await portfolio(config, store, period, now));
      await emit(result, markdownReview(result));
      return 0;
    }
    if (command === 'compare') {
      const ids = positionals.slice(1);
      if (ids.length < 2) throw new PulseError('CONFIG', 'Choose at least two project IDs.');
      const reports = [];
      for (const id of ids) reports.push(await projectReport(config, store, id, period));
      print(
        {
          window: period,
          reports,
          warning: 'Independent source metrics, not an attributed conversion funnel.',
        },
        reports.map(markdownReport).join('\n\n---\n\n'),
      );
      return 0;
    }
    if (command === 'portfolio') {
      print(await portfolio(config, store, period));
      return 0;
    }
    if (command === 'export') {
      if (!v.out)
        throw new PulseError(
          'CONFIG',
          'Use --out FILE for the private export. Store it outside the public repository.',
        );
      await writeFile(v.out, JSON.stringify(await store.export()), { flag: 'wx', mode: 0o600 });
      console.log(
        `Private export written to ${v.out}. It contains collected analytics; it is not a public report.`,
      );
      return 0;
    }
    if (command === 'annotate') {
      if (!v.resource || !v.title)
        throw new PulseError('CONFIG', 'Annotations require --resource and --title.');
      await store.addAnnotation({
        id: crypto.randomUUID(),
        resourceId: v.resource,
        title: v.title,
        date: v.date ?? today,
        kind: 'note',
      });
      console.log('Annotation stored. This marks context, not causal attribution.');
      return 0;
    }
    if (command === 'compact') {
      await store.compact();
      console.log('Unreachable staging rows compacted; active history was not pruned.');
      return 0;
    }
    if (command === 'serve' || (isDemo && v.serve)) {
      const configuredToken = process.env.PULSE_API_TOKEN;
      const host = v.host ?? '127.0.0.1';
      const publicOrigin = v['public-origin'];
      if (!['127.0.0.1', '::1', 'localhost'].includes(host) && !configuredToken)
        throw new PulseError(
          'AUTH',
          'Non-loopback serving requires an explicitly configured strong PULSE_API_TOKEN.',
        );
      // Keep the displayable, newly generated local token separate from the
      // operator-provided secret. Never send configured credentials to output.
      const localToken =
        configuredToken === undefined ? randomBytes(32).toString('hex') : undefined;
      const token = configuredToken ?? localToken!;
      const server = await startServer(config, store, process.env, {
        port: numeric(v.port, 4177),
        host,
        publicOrigin,
        token,
        bindings,
      });
      hold = true;
      if (localToken !== undefined) console.log(`One-session local access token: ${localToken}`);
      console.log(
        `Private ${config.demo ? 'SYNTHETIC demo' : 'project'} dashboard: ${publicOrigin ?? `http://${host}:${numeric(v.port, 4177)}`}`,
      );
      const stop = () =>
        server.close(() => {
          store.driver.close?.();
          process.exit(0);
        });
      process.once('SIGTERM', stop);
      process.once('SIGINT', stop);
      return 0;
    }
    throw new PulseError('CONFIG', 'Unknown command. Run riscontro --help.');
  } finally {
    if (!hold) store.driver.close?.();
  }
}
// npm installs the CLI as a node_modules/.bin symlink, so compare real paths:
// a resolved symlink path never equals this module and the CLI would exit silently.
const invokedDirectly = (argv1: string | undefined): boolean => {
  if (!argv1) return false;
  try {
    return realpathSync(argv1) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
};
if (invokedDirectly(process.argv[1])) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      const clean = safeError(error);
      console.error(`${clean.code}: ${clean.message}`);
      process.exitCode = 1;
    });
}
