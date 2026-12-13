# Changelog

## Unreleased

## 0.2.0-beta.5 — Distribution and search

- Add Artifact Hub listing views and stars, Docker Hub pulls and stars, and
  daily PyPI Stats downloads excluding known mirrors.
- Show GitHub watchers separately from stars, label configured Helm archives
  and optionally collect npm downloads by version.
- Use `init` for Google Search Console, its optional AI scope, and Bing search
  and crawl statistics. Review observed days and current counters with `channels`.

- Compare complete before/after windows from the CLI with `release-review`.
  The in-memory demo needs no database file or provider credentials.
- Add the [public guides](https://ponchia.github.io/riscontro/), an interactive
  release example built from synthetic data, and updated package metadata.

## 0.2.0-beta.4 — Riscontro

- Install `@ponchia/riscontro` and use the `riscontro` command. The new
  package keeps existing configuration, SQLite data, backups, environment
  names and HTTP clients compatible. Previous releases of `@ponchia/pulse`
  remain separate packages.
- Start the synthetic MCP demo in memory, generate client settings for
  local data, or initialize a single project from npm and GitHub identifiers.
- Follow compact findings to exact evidence. Compare observed daily counts
  before and after a release with a separate reason for each withheld delta.
- Include the local plugin, client launcher, review skill and MCP Registry
  manifest. Verify the installed archive with an isolated MCP client.
- Read Matomo aggregates and Bing Webmaster reports alongside existing
  sources, keeping native reporting calendars separate.

- Add opt-in Google generative AI Search Console resources with separate source
  identities, finalized totals and page breakdowns. Preserve overall history,
  explicit zeros and missing data; omit unavailable position/query metrics and
  warn that AI performance is a subset of overall search.

- Add bounded read-only MCP tools for project reviews, exact evidence, collection
  health and resource relationships, with local stdio and authenticated hosted
  transports. Include a source plugin and review skill for Codex and Claude.
- Save explicit project conclusions with verified frozen evidence, optional action
  links and follow-up records. Read saved history and selected URL inspections in
  the dashboard; reopen frozen evidence through private saved-review links, with
  explicit navigation to preceding reviews or current evidence for the same dates.
  Include review records in bounded portable recovery archives.
- Report observed collection coverage against an explicit intended inventory,
  preserving missing datasets, independent source attempts, publication recency
  and source-data lag. The new CLI reads existing storage without changing it.
- Revisit configured Search Console datasets one source day per reconciliation
  trigger, with durable progress, fair dataset rotation and existing Free-profile
  publication limits. Add a bounded administrative D1 path for selected owner
  operations without exposing SQL or writes through the browser or agent API.
- Document first project reviews, private agent setup, independent pilot criteria
  and the proposed SaaS direction, keeping pricing and naming hypotheses explicit.

## 0.2.0-beta.3 — 2026-11-15

- Expand investigation leads in the dashboard, preserving keyboard focus, evidence
  limits and explicit truncation counts. Improve Back/Forward navigation, current
  view and period accessibility, and readable proxy-error states.
- Preserve Umami daily granularity through bounded date slices and check Plausible
  executed-query semantics before publication. Refuse mismatched dates, scope,
  metric ordering and page limits; retain prior observations when a slice fails.

- Reject ignored, repeated and incomplete CLI/API selectors before private-state
  access; expose the same bounded `days` report window through the API. Authentication
  still precedes query diagnostics, and no new collection endpoint is introduced.
- Preserve source dimensions, comparison baseline dates, synthetic/collected labels
  and report warnings in append-only CSV provenance columns.
- Read bounded private import JSON before creating a destination; the recovery
  script uses the archive configuration instead of a silently ignored override.

- Preserve very large provider waits without an early in-job retry, recognize
  GitHub HTTP-date quota waits, and apply configured per-job request/response
  budgets to self-hosted transports as well as hosted providers.

- Require the independent hostile-transport and evidence-browser acceptance
  suites in PR, main and release CI; regression tests reject optional or
  failure-suppressed execution.
- Parse zero-padded retry delays and GitHub reset timestamps by their numeric
  value rather than raw header length, avoiding accidental indefinite holds.

- Share strict daily-count evidence validation between website comparisons and
  preferred-source reporting, including contradictory coverage and numeric
  overflow rejection without changing underlying observations.
- Add deterministic investigation leads with source references, interpretation
  limits and bounded next checks to reports, briefs and the dashboard. Preserve
  original metric findings and never execute a suggested check automatically.
- Expose explicit resource relationships through `pulse graph PROJECT` and the
  private graph API, without inferring ownership or package-to-repository links.
  Add mobile and text-escaping acceptance tests and a private live-pilot runbook. See
  [investigation leads](docs/investigation-leads.md).
- Due-time scheduling accepts `refreshHoursByGroup`, a per-group minimum
  refresh gap that falls back to the resource's `refreshHours` and then to 24
  hours. A key that is not a group the resource collects is a configuration
  error. Configurations without it parse and schedule as before.
- Add an opt-in `lookbackDaysByGroup` for regular collection of high-cardinality
  daily datasets, such as Search Console queries. Implicit rotation and due-time
  windows use the selected group's source-local calendar; explicit dates and
  historical backfill remain unchanged. Unknown, disabled and non-daily groups
  are rejected, and the Free observation cap is never relaxed. Narrower windows
  require an operator decision about late provider corrections.
- A due-time run that hits a rate limit keeps the provider's stated wait
  (`Retry-After`, or GitHub's quota reset) for that dataset and never
  shortens it. It can only lengthen the fixed 60-minute delay, and it does
  not defer other datasets of the same provider. `pulse doctor` shows it as
  `retryNotBefore`; an explicit sync of the dataset lifts it. No schema
  change; rotation, history and explicit windows write nothing new.
  `pulse export` carries the wait with its failed run in a new optional
  archive field, checked on import.
- A `Retry-After` given as an HTTP date now ends the job like a numeric wait
  above ten seconds, instead of being retried inside it.
- Fix due-time selection for Search Console and Plausible: a newer explicit
  window ending one or two days back could hide the last regular run, so the
  dataset was collected again as if never collected. Selection now applies
  the exact source calendar over a bounded read and reports a dataset it
  cannot decide as skipped instead of collecting it.
  See [scheduling](docs/scheduling.md).
- Read a Plausible Community Edition or Umami instance you run yourself, in
  the Node and OCI runtime only. A connection declares the instance's exact
  hostname and the deployment environment pins its IPv4 address; Pulse
  connects to that address without DNS, verifies the certificate for the
  hostname, sends one fixed read and follows no redirect. Private addresses
  need exact admission in `PULSE_SELFHOSTED_PRIVATE_ADDRESSES`; loopback,
  metadata and link-local addresses are always refused. A Worker refuses
  these sources. The stored identity binds the instance label, hostname and
  port, so a source cannot move between instances under one resource ID.
  This is synthetic-tested and has not yet read a real installation. Hosted
  Plausible and Umami Cloud sources and existing configurations are
  unchanged. See [self-hosted analytics sources](docs/self-hosted-provider-adapters.md).
- The release workflow now owns the npm dist-tags. A separately approved
  `sync-dist-tags` job runs after registry verification, through the trusted
  publisher's new "Allow npm dist-tag" permission and the same audited
  publisher. While no stable version exists, `latest` follows the newest beta;
  `latest` never moves backwards; a `next`, `beta`, `rc`, `alpha` or `canary` tag
  below `latest` is removed. Rerunning the job reapplies the policy.

## 0.2.0-beta.2 — 2026-11-05

- Keep distribution, discovery, activity and interest distinct in reports,
  briefings, CSV and the dashboard. Independent adoption, human audience and
  automated share remain explicitly unmeasured. Add source-local concentration
  and referrer-review signals without deleting counts or classifying requests.
- Add `pulse coverage --input inventory.json`, an offline check of an explicit
  GitHub and npm inventory against the selected configuration. It reports
  missing, disabled, unbound and partially collected resources, naming the
  requested GitHub groups that are not collected, without a database,
  credentials or provider requests. Inventories are bounded to 500 resources
  and a 256 KiB read. See [coverage](docs/coverage.md).
- Update the runtime `jose` dependency to 6.2.14 and the development Wrangler
  and Workers types, and refresh the pinned Node 24.22.1 container base image.

## 0.2.0-beta.1 — 2026-10-30

- Run the installed `pulse` command. npm links it as `node_modules/.bin/pulse`, and
  the entry check compared that link's path with the module's real path, so in
  0.2.0-beta.0 the command exited successfully without doing anything. On
  0.2.0-beta.0, run `node node_modules/@ponchia/pulse/dist/cli.js` instead. The
  package check now runs the installed bin.

## 0.2.0-beta.0 — 2026-10-30

First npm prerelease. The maintainer bootstrapped it without provenance, because
npm trusts OIDC only for existing packages. It contains everything since 0.1.0.

### npm, Worker and collection

- Prepare npm distribution as `@ponchia/pulse` 0.2.0-beta.0: betas only, under the
  `beta` dist-tag, through a tag workflow that reruns CI, packs one checked
  archive and publishes it with npm OIDC, provenance and the source-locked npm
  publisher Bronto UI and Annotations use. CI audits that publisher on every push
  and pull request. `pulse --version` now reads the package manifest. The first
  registry version is bootstrapped by an owner.
- Collect older npm, Search Console and Sense6 history from a Worker: a resource's
  `history` start and a dedicated `PULSE_HISTORY_CRON` trigger publish one older
  chunk per invocation through the regular leases, budgets and publication path,
  without delaying the regular rotation.
- Keep per-group collection failures visible even after more than 100 subsequent
  runs in other groups; read only latest warning evidence and report model fields.
- Defer HTTP 429 in the Free execution profile after one request, preserving
  existing history and the portable CLI retry policy.
- Enforce the Free profile's 250 normalized-observation bound before staging,
  including provider rows that expand into several metrics.

- Use Zod's lightweight schema API for Worker configuration and normalized URL
  inspection validation while retaining identical generated configuration schema,
  defaults, strict object boundaries and semantic validation.

- Batch small-portfolio report reads into one request-scoped SQL snapshot,
  retaining the same coverage semantics and avoiding repeated D1 round trips.

- Add an explicit private D1 backup helper with bounded exports, verified SQLite
  restore, private gzip archives, safe retention and no off-box custody claims.

- Avoid duplicate catalog registration on cold scheduled collection and locale
  collation for fixed-format ISO report dates without changing data boundaries.
- Classify documented GitHub quota HTTP 403 responses as rate limits, avoid
  immediate quota retries and release response streams before long retry waits.

- Collect approved Sense6 daily counters through an explicitly pinned native D1
  binding, using the existing fixed aggregate-only query and row budgets. This
  avoids an account API token for same-account installations.

- Integrate bounded read-only Search Console URL inspection, service-account
  support and offline visibility benchmarks with Free-profile execution and
  owner-verified Access authentication. Require the additive inspection migration
  before starting a Free-profile Worker; no provider grant or model traffic is
  created by the source changes.
- Avoid repeated ICU initialization for UTC report and provider dates; cache a
  bounded set of non-UTC calendar formatters and enumerate date ranges once.

- Add explicit owner-only Cloudflare Access authentication with signed JWT
  verification, issuer/audience/hostname pinning and a bounded cached key set.
- Preserve token authentication by default; Access mode rejects spoofed identity
  headers and never falls back to bearer credentials or initializes private data
  for an unverified identity.

- Add an explicit bounded Free execution profile and ready-only collection rotation.
- Avoid rewriting unchanged catalogs, and publish release annotations in one
  fenced SQL statement rather than one statement per release.
- Keep missing private grants visible while public GitHub datasets refresh.

- Fix native Cloudflare Workers fetch receiver: wrap global fetch in a bare call
  rather than invoking its unbound reference as an HttpClient method. Add a
  runtime regression using a receiver-sensitive fetch implementation.

- Preserve bounded, secret-safe connection failure categories across retries so
  production Worker errors distinguish timeouts, runtime rejections and transport
  disconnections without persisting provider exception messages or URLs.

- Use Workers-compatible manual redirects and reject every provider 3xx response
  without following it, retrying it or exposing upstream URLs and response bodies.
- Reject scheduled invocations after failed collection jobs, while preserving
  successful independent jobs and releasing scheduler leases.
- Exercise the bundled scheduled handler, native Request and D1 inside workerd
  in CI, including failure preservation and a successful recovery collection.

- Authenticate Worker requests before initializing D1; serve login/static assets
  and liveness independently, retaining fail-closed private data access.
- Preserve redacted configuration failures and HEAD/security headers; keep failed
  initialization from clearing a newer cached context.

### Public source preview

- Public MIT repository with standard GitHub-hosted CI and pinned CodeQL analysis.
- Clear separation between public source, unpublished npm distribution and private deployments.
- Publication checks for tracked private artifacts, deployment defaults and secret-free workflows.
- Anonymous cloning, contributor guidance, private vulnerability reporting and public-release documentation.
- GitHub no-reply author metadata before publication; code history preserved.

### Added

- Deterministic project/portfolio briefings with traceable evidence and explicit omissions.
- Offline collection planning, dry-run sync and bounded date-chunk backfill.
- Private CSV and Markdown downloads, exclusive CLI output and formula-safe CSV text.
- Browser briefing/plan views, persistent view URLs, actionable health and stale-export protection.
- Clean-consumer package smoke checks, generated-schema consistency and repository quality gates.
- Configuration, reporting, quickstart and maintainer release guides; issue forms, CODEOWNERS and dependency-update configuration.

### Corrected

- Separate configured reporting secrets from generated local startup tokens; explicit tokens never enter the display path.
- Replace trailing-slash regexes with linear scanning, including direct library callers outside configuration size limits.

- Offline package verification now uses locked runtime tarballs rather than relying on a warmed registry metadata cache.

- Snapshot net-change baselines and suppression of misleading partial/estimated comparisons.
- Consistent completed-date defaults, effective-date boundary handling and weighted observation checks.
- Per-group capability probes, observed-data lag, interrupted-run health and historical run lookup.
- Lease release after run-creation failure and independently scoped rotation cursors.
- Bounded streaming login bodies, proper HEAD responses and isolated fork/public CI routing.

## 0.1.0 — initial implementation

- Portable project/resource config and effective path scopes.
- GitHub, npm, Cloudflare RUM, Google Search Console and Sense6 aggregate adapters.
- Fenced staged publication, coverage and safe failure states on SQLite/D1.
- Authenticated read-only API, CLI, private report export/import and demo UI.
- Metric arithmetic, privacy boundaries, provider contracts and browser checks.

This is the first implementation, not a claim of completed long-term production
validation or automatic credential/deployment provisioning.
