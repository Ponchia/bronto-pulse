# Riscontro

[Website](https://ponchia.github.io/riscontro/) ·
[CLI guide](https://ponchia.github.io/riscontro/cli/) ·
[npm](https://www.npmjs.com/package/@ponchia/riscontro) ·
[Official MCP Registry](https://registry.modelcontextprotocol.io/?q=riscontro) ·
[Documentation](docs/README.md)

**What changed after you shipped?**

Review a release across GitHub, npm and your website from a local CLI,
dashboard or coding assistant. Keep the history in SQLite. Trace a finding
to the source dates behind it, including missing days and sampled measurements.

For example, two pageview providers may disagree and a third may use a
different calendar. Ask which numbers can be compared before deciding what
to change. The included demo lets you try that question with fictional data.

MIT licensed · Local or self-hosted · Node.js 24.15+ · Public beta

**New in [GitHub beta.5](https://github.com/Ponchia/riscontro/releases/tag/v0.2.0-beta.5)** ·
[Check package registries, Helm charts and search visibility](https://ponchia.github.io/riscontro/sources/).
Run a read-only review in memory with Node.js 24.15 or newer.

```sh
npx -y --ignore-scripts https://github.com/Ponchia/riscontro/releases/download/v0.2.0-beta.5/ponchia-riscontro-0.2.0-beta.5.tgz channels bronto-ui --demo
```

**Try the npm demo in an empty directory.** Open the
loopback URL printed by the CLI and enter its session token there.
The dashboard uses synthetic data and creates local files in `.pulse/`.

```sh
npx -y @ponchia/riscontro@0.2.0-beta.4 demo --scenario evidence --serve
```

Or [inspect the two seven-day windows online](https://ponchia.github.io/riscontro/release-review/).
The worked example shows how missing days affect a comparison.

**Upgrading from Bronto Pulse?** The new package is `@ponchia/riscontro`.
Replace the CLI command with `riscontro`. Keep your existing `pulse.config.json`,
`.pulse/` directory, environment variables and backup files. GitHub redirects the old repository address. See [migration and client setup](docs/agent-review.md#upgrading).

## Try it in an MCP client

Add this entry to a client that accepts `mcpServers`. The first run downloads
the public package. The demo then runs in memory with no account, provider
keys, database file or background collection.

```json
{
  "mcpServers": {
    "riscontro": {
      "command": "npx",
      "args": ["-y", "@ponchia/riscontro@0.2.0-beta.4", "mcp", "--demo"]
    }
  }
}
```

> Review the synthetic Sense6 project for 28 days. Why do the pageview totals
> differ? Show me the evidence and one useful next check.

Try a second question about Bronto UI. Find its synthetic release date and
compare seven days of GitHub views on each side, excluding release day.
Ask whether that change proves the release caused it.

See the [local setup and privacy guide](docs/agent-review.md) before
connecting real data. A connected client can receive private results for the
whole installation. You choose the client, database and collection schedule.

## Install

To use the CLI and library in a project, start with the pinned beta.

```sh
npm install --save-exact @ponchia/riscontro@0.2.0-beta.4
npx riscontro demo --scenario evidence
npx riscontro mcp-config --db .pulse/demo-evidence.db
```

The last command checks the database and prints client JSON for the installed
binary. Keep the paths private. It leaves client settings untouched.

### Start a project

In a new directory with the package installed, replace the example ID and
package with your own. The first three commands work offline. The last two
collect public npm history and read the local result.

```sh
npx riscontro init --project my-lib --package @example/my-lib
npx riscontro validate
npx riscontro plan
npx riscontro sync --provider npm
npx riscontro brief my-lib
```

You can add `--repository owner/repo` at initialization. See the
[quickstart](docs/quickstart.md) for permission choices, existing projects,
and how to connect an assistant after collection.

## Run the complete demo

For the beta.5 commands below, download the archive and checksum from the
[GitHub prerelease](https://github.com/Ponchia/riscontro/releases/tag/v0.2.0-beta.5)
into an empty directory. Verify and install it, then run either demo without
an MCP client or provider credentials.

```sh
sha256sum --check SHA256SUMS.txt
npm install --ignore-scripts ./ponchia-riscontro-0.2.0-beta.5.tgz
npx riscontro release-review --demo --metric github.views
npx riscontro channels bronto-ui --demo
npx riscontro channels personal --demo --json
```

For collected data use `release-review PROJECT --date YYYY-MM-DD --db FILE`.
Choose 1–90 days per side with `--days` (default 7). The report excludes
release day. JSON includes both evidence references and reasons for any
withheld results.

Requires Node.js 24.15 or newer (24.x recommended). Local storage uses
`node:sqlite`; no native npm database addon or external database is required.

```sh
git clone https://github.com/Ponchia/riscontro.git
cd riscontro
npm ci
npm run demo -- --serve
```

Open the loopback address printed by the CLI and enter its one-session token.
All demo values are **synthetic** and clearly labeled. The demo cannot be
mixed into a live database and does not make provider API requests.

Choose **Bronto UI** for a first review: it has a repository, npm package and
scoped documentation site. Ask what changed over the last 30 completed days,
inspect the cited observations and choose one useful next check. The sampled
documentation measurement must remain qualified. Then inspect **Bronto
Annotations**, whose missing repository dates deliberately prevent an
unsupported comparison. Follow the [project-review walkthrough](docs/project-reviews.md).

### Demonstrate why source-aware analytics matters

```sh
npm run demo -- --scenario evidence --serve
```

The [optional evidence-first walkthrough](docs/evidence-demo.md) adds
synthetic Cloudflare, Umami and Plausible pageviews to the Sense6
example. The dashboard keeps those providers separate, shows an
explicitly chosen pageview source, compares compatible dates and
refuses a comparison when timezone conventions differ. It uses an
independent local SQLite database with no network/API keys.

## Start a real private installation

```sh
npm run build
node dist/cli.js init
# Review pulse.config.json. It is ignored by Git.
# Create .env from .env.example and use selected-resource credentials.
node --env-file=.env dist/cli.js validate
node --env-file=.env dist/cli.js probe --json
node --env-file=.env dist/cli.js sync --provider github
node --env-file=.env dist/cli.js sync --provider npm
node --env-file=.env dist/cli.js report pulse --days 30
node --env-file=.env dist/cli.js serve
```

The quickstart deliberately uses a public TypeScript npm series and the Riscontro
repository as separate projects, not an invented shared adoption funnel.
[examples/full.json](examples/full.json) demonstrates the complete provider
configuration with placeholder account identifiers. Substitute verified IDs
before collection. Missing permissions become explicit health states, not
zeroes. `probe` is read-only; `sync` saves history.

## Deploy without Cloudflare

Riscontro can also run on your own server using Node.js, SQLite and the included
[Docker Compose single-host profile](docs/self-hosted-compose.md). The
dashboard binds only to a loopback host port behind your chosen TLS proxy;
the collector is an opt-in sidecar with a durable SQLite rotation cursor.
Cloudflare Workers/D1 remain an alternative, not a prerequisite.
A synthetic rootless Podman acceptance test is available with
`npm run test:oci` (opt-in, separate from the ordinary check).
An additional `npm run test:compose:tls` runs a synthetic Compose deployment
behind a temporary, certificate-verified local HTTPS proxy and tests restart
persistence without using real provider credentials or changing production.

## Connector discovery and external analytics

The [source guide](https://ponchia.github.io/riscontro/sources/) explains
what a listing view, archive download or registry pull can tell you. With the
[beta.5 CLI](#run-the-complete-demo), start with
`riscontro init --project my-lib --package @example/my-lib --npm-versions`
or [configure multiple registries and search properties](docs/connectors.md).
`riscontro channels my-lib` keeps daily totals, snapshots and their coverage
separate. Existing projects keep their current collection scope.

Run `riscontro connectors --json` to inspect the curated built-in source catalog.
The reference Plausible Stats v2 and Umami Cloud v3 adapters retrieve
provider-native daily aggregate measurements without adding visitor tracking.
A project with two website analytics sources can compare their pageview
observations in the private dashboard after explicitly confirming same-site
scope. Differently timed, sampled or incomplete series remain incomparable;
Riscontro never produces a combined audience total. See the
[source comparison contract](docs/source-comparison.md).
They are opt-in, and still require real account credentials and provider
validation. Source-specific visitor/session values are never summed into
monthly unique people or combined with Cloudflare counts. See the
[connector guide](docs/connectors.md) and the
[product direction](docs/product-strategy.md).

## Review in Codex or Claude

The package includes a portable **Riscontro Review** plugin, a project-review
skill and eight read-only MCP tools. They expose project briefs, release comparisons, exact evidence,
collection health, resource mappings and saved conclusions. Use local stdio
with an existing SQLite installation, or connect directly to a private hosted
`/mcp` endpoint with the owner's reporting token.

The [agent setup guide](docs/agent-review.md) covers the optional plugin and
direct MCP connections. Reading evidence never starts collection or writes a review.

## Operator workflow

Preview a bounded sync before making provider requests, then review which
published evidence deserves attention across projects before drilling into a
briefing or exporting a source-aware CSV:

```sh
node dist/cli.js plan --provider github --json
node dist/cli.js sync --provider github --dry-run --json
node dist/cli.js review --days 30
node dist/cli.js review --days 30 --json --out /private/owner-review.json
node dist/cli.js brief --days 30
node dist/cli.js report pulse --format csv --out /private/pulse-report.csv
```

The private **Owner review** dashboard uses those same source-aware
investigation contracts. It shows one bounded example of a supported change,
an interpretation to investigate and missing evidence to qualify per project,
with source-and-date-specific checks linked to existing reporting screens,
and keeps the selected context in the URL for browser navigation. It neither
starts collection, ranks incompatible metrics nor claims independent adopters. See the
[owner-review contract](docs/reporting.md#owner-review-what-deserves-attention).

For multiple source groups, an opt-in [due-time scheduler](docs/scheduling.md)
selects only refreshes whose interval or bounded retry window has elapsed.
The original rotation remains the default; neither mode invents missing
observations or bypasses provider quotas.

`plan` and `validate` never open the database or the network. Backfill supports
explicit date chunks and budgets. Briefings keep coverage problems, limited
measurements and missing baselines visible; snapshot changes are net changes,
not gross new users. No tracker or LLM service is added.

An optional `review-record` command keeps a question and conclusion with a
frozen evidence snapshot and an existing issue/PR link. Follow-ups append a new
record; “no action justified” is a valid conclusion. See
[keeping a conclusion](docs/project-reviews.md#keep-a-conclusion-when-it-helps).
This is a review history, not a task queue.

Read the [quickstart](docs/quickstart.md), [configuration guide](docs/configuration.md)
and [reporting contracts](docs/reporting.md) before connecting live sources.
The [pilot evaluation](docs/pilot-evaluation.md) describes how to test usefulness
with independent owners; the maintainer's own use is not that validation.

## Implemented capabilities

| Area                        | Behavior                                                                                                                                                                 |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GitHub                      | Views, clones, unique counts, top-ten referrals and paths, stars, forks, watchers and downloads per release asset, including named Helm charts                           |
| npm                         | Daily package downloads and optional seven-day counters per published version                                                                                            |
| Artifact Hub                | Daily listing views across versions and current package stars                                                                                                            |
| PyPI Stats                  | Daily Python package downloads excluding known mirrors                                                                                                                   |
| Docker Hub                  | Current public repository pull and star counters                                                                                                                         |
| Bing Webmaster Tools        | Search performance, optional pages and queries, crawl health and indexed inventory                                                                                       |
| Google AI                   | Optional Search Console subset with its own identity, reported separately from overall search                                                                            |
| Matomo, Plausible and Umami | Website activity with source-specific dates, access and comparison rules                                                                                                 |
| Cloudflare                  | Account RUM totals, page attribution, referrer groups, performance/CWV adapters with sampling and no-sample semantics; capabilities must be tested for your account      |
| Search Console              | Separate totals/page/query scopes, bounded pagination, Pacific dates, partial-data metadata, weighted CTR/position, OAuth refresh                                        |
| Sense6                      | Optional fixed aggregate-only D1 query; no arbitrary SQL, participant or result reads                                                                                    |
| Storage                     | SQLite and D1 drivers, fenced leases, staged atomic publication, coverage, run history, portable private export/import                                                   |
| Interfaces                  | CLI, authenticated read-only API and MCP, Codex/Claude review plugin, dashboard, portfolio review with next checks, private review history and JSON/Markdown/CSV reports |
| Deployment                  | Local process, container, or bounded scheduled Cloudflare Worker with D1 and private assets                                                                              |

Provider adapters are integration-tested with strict fixtures. Live account
validation is distinct from a passing fixture test. No provider token or Google
consent grant is invented. A configured but inaccessible dataset reports the
failure while preserving previous successful observations.

## What the numbers do not mean

Downloads and clones are not unique people. Daily uniques cannot be summed into
monthly uniques. Rolling referral windows overlap. Daily percentiles cannot be
averaged. Search Console page/query rows are not the same dataset as property
totals. Cloudflare visits are not per-project sessions. Missing data remains
missing, and a successful empty response is not automatically a confirmed zero.

The interface makes these boundaries inspectable through metric definitions,
coverage, collection health and source annotations. It reports correlations,
not reconstructed visitor journeys or causal conversions.

## Commands

Run `node dist/cli.js --help` for the current command surface.

```sh
riscontro doctor --json
riscontro sync --resource docs --group pages --from 2026-10-01 --to 2026-10-07
riscontro compare project-one project-two --days 30 --json
riscontro annotate --resource ui-repository --date 2026-10-14 --title 'Documentation release'
riscontro export --out /private/backup/pulse.json
riscontro import --db /private/restored.db --input /private/backup/pulse.json
```

`riscontro` is available after installing the package (`npx riscontro` in a project); from
a checkout use `node dist/cli.js` or `npm run riscontro --` instead. Exports contain private metrics
and may include explicitly enabled query text. Never commit them to Git.

## Quality gates

```sh
npm run check          # Source/test types, contracts, docs, schema and installed package
npm run test:browser   # Dashboard flows and 320/390/1440px layout checks
npm run test:d1        # Real local D1-compatible runtime contract (Miniflare)
npm run test:worker    # Bundled scheduled handler + native fetch contracts in workerd
npm run worker:check   # Cloudflare deployment bundle dry run; no publication
```

The [documentation router](docs/README.md) covers architecture, metric contracts,
provider permissions, private deployment, API usage, operations and limitations.
See [SECURITY.md](SECURITY.md) before exposing an installation.

## Contributing and security

Start with [CONTRIBUTING.md](CONTRIBUTING.md) and the [documentation router](docs/README.md).
CI runs on standard GitHub-hosted Ubuntu runners using synthetic fixtures; it
requires no maintainer infrastructure or live provider secrets. Source publication
does not enable recurring collection or publish your local data.

Report vulnerabilities through [private security advisories](https://github.com/Ponchia/riscontro/security/advisories/new),
not a public issue. Ordinary bugs and feature requests use the issue templates.
The project is developed with substantial AI assistance; the maintainer remains
responsible for review, tests and release decisions. See the contributor policy
for how to report limitations and supply reproducible evidence.

For explicit pageview authority by website, see [website identity](docs/website-authority.md).
