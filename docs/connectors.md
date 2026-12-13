# Built-in connector catalog

Lifecycle: current

`riscontro connectors --json` lists supported built-in sources, metric names,
group capabilities, auth modes and fixed endpoints **without loading a
configuration, opening the database or making network requests**. A connected
private dashboard can read `GET /api/v1/connectors` with the same access
controls as the other reporting APIs. Listing a connector is not evidence that
account access has been granted or a collector run succeeded.

## Package, chart and search review

Install the CLI from the [beta.5 release archive](https://github.com/Ponchia/riscontro/releases/tag/v0.2.0-beta.5).
In a new directory with that CLI on your path, select only sources you
manage. This example uses placeholders. Replace the Artifact Hub package UUID
with the `package_id` of the exact chart listing, and use the exact verified URL
prefix or domain property in Search Console.

```sh
riscontro init --project example --package @example/cli --npm-versions \
  --repository example/cli --helm-chart example-chart \
  --pypi example-cli --dockerhub example/cli \
  --artifacthub 00000000-0000-4000-8000-000000000033 \
  --gsc https://example.org/ --google-ai \
  --bing https://example.org/ --bing-timezone Europe/Zurich --bing-crawl
riscontro validate
riscontro plan --json
```

Review `pulse.config.json` and the plan before requesting any data. The
generated Google and Bing connections reference `GSC_SERVICE_ACCOUNT_JSON` and
`BING_WEBMASTER_API_KEY`. Grant the Google service account read access to that
property. Keep API keys in the environment. Search query collection is off by
default. Bing needs its reporting timezone and a verified HTTPS site.

```sh
riscontro sync --ready-only
riscontro channels example --days 28
riscontro channels example --json
```

`channels` uses local read-only SQLite access. It shows the completed UTC date
range requested, each source calendar, the days actually observed and counters
through today. Coverage gaps remain visible. Add a separate AI resource only
if the property supports it. Its clicks overlap overall Google traffic. The
review omits raw queries, paths and referrers.

### Public distribution sources

| Resource     | Collection and limits                                                                                                                                                                                                                                                                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GitHub       | `--repository` starts with repository metadata and release assets. [Watchers](https://docs.github.com/en/rest/activity/watching) use `subscribers_count`. A missing field stays unavailable. Traffic groups require separate access.                                                                                                                                           |
| Helm         | `--helm-chart example-chart` labels matching `example-chart-VERSION.tgz` files in the GitHub releases group. It leaves the original asset ID and one cumulative download counter per file. Detached signatures, other archives and OCI pulls are separate. A match is based on the configured name and filename, without inspecting archive contents.                          |
| npm          | `collectVersions: true` opts into the [weekly version endpoint](https://github.com/npm/registry/blob/main/docs/download-counts.md). Each version is a snapshot as observed on the collection date. There is no arbitrary version-history backfill. Overlapping snapshots must never be added together or combined with daily package totals.                                   |
| Artifact Hub | `provider: artifacthub` and a public `packageId` use the [views and stars endpoints](https://github.com/artifacthub/hub/blob/master/docs/api/openapi.yaml). Views are summed across versions once per reported UTC date. The adapter limits reads to 28 completed dates within the provider’s calendar month. Stars are snapshots. A listing view cannot establish an install. |
| Docker Hub   | `provider: dockerhub` uses a lowercase `namespace/repository` and the [public repository counters](https://docs.docker.com/reference/api/hub/latest/schemas/repository_info/) across tags. Treat changes as differences between snapshots. They cannot identify individual deployments.                                                                                        |
| PyPI Stats   | `provider: pypi` uses the normalized lowercase package name, with separator runs replaced by hyphens. The [overall API](https://pypistats.org/api/) supplies up to 180 days excluding known mirrors. Use a daily schedule. Repeated manual syncs can hit rate limits.                                                                                                          |

These public registry adapters use fixed HTTPS reads and receive no private
provider credentials. The collectors reject invalid identities, excessive
rows and malformed observations. Empty feeds preserve earlier observations.
For sparse Artifact Hub and PyPI dates, only dates explicitly supplied can
replace a published day. Explicit zero and missing data remain distinct.

## Plausible Stats API v2 (initial reference adapter)

Add an explicit, least-privilege team Stats API token to the server environment,
configured through a `tokenEnv` reference. On hosted Plausible, **Stats API
availability is plan-restricted**; check your plan and team access. Source
configuration:

```json
{
  "id": "analytics-plausible",
  "provider": "plausible",
  "siteId": "example.org",
  "timezone": "Europe/Madrid",
  "connection": "plausible-token"
}
```

The adapter queries `https://plausible.io/api/v2/query` using daily
`pageviews` and `visitors`, with `include.imports=false`. Configure a
timezone matching the Plausible site's reporting timezone. Imported GA4
or other imported history is omitted in this first version, not
silently deduplicated or assumed to be native. Daily visitors have
aggregation `none` and cannot be summed into monthly unique people.

## Umami Cloud v3 (initial reference adapter)

Use an Umami Cloud API key through an env reference and the website's
reported ID:

```json
{
  "id": "analytics-umami",
  "provider": "umami",
  "websiteId": "website-123",
  "connection": "umami-token"
}
```

The adapter queries only
`https://api.umami.is/v1/websites/{websiteId}/pageviews` in UTC day
buckets. The native response distinguishes daily pageviews and sessions.
Umami sessions cannot be summed to infer distinct monthly people. Provider
response dates, integer counts, request bounds and duplicates are checked.
No unsupported chart fields or private event detail are requested.

## Shared project mapping

Both resources may be bound to the same project as **separate** sources,
alongside Search Console, GitHub and npm:

```json
{
  "version": 1,
  "connections": [
    { "id": "plausible-token", "provider": "plausible", "tokenEnv": "PLAUSIBLE_STATS_TOKEN" },
    { "id": "umami-token", "provider": "umami", "tokenEnv": "UMAMI_CLOUD_KEY" }
  ],
  "resources": [
    {
      "id": "analytics-plausible",
      "provider": "plausible",
      "siteId": "example.org",
      "timezone": "Europe/Madrid",
      "connection": "plausible-token"
    },
    {
      "id": "analytics-umami",
      "provider": "umami",
      "websiteId": "website-123",
      "connection": "umami-token"
    }
  ],
  "projects": [
    {
      "id": "example",
      "label": "Example website",
      "resources": [{ "resource": "analytics-plausible" }, { "resource": "analytics-umami" }]
    }
  ]
}
```

This example creates neither a provider credential nor a scheduled job.
Run offline `riscontro validate` and `riscontro plan`; then account-specific
`riscontro probe --resource ...` before a bounded `riscontro sync`.
Do not share private configuration files, runtime secrets, source responses,
or query text in public issues/CI.

A Plausible Community Edition or Umami instance you run yourself is reached
through a separate pinned transport in the Node and OCI runtime, never by
changing a URL. See [self-hosted analytics source connectors](self-hosted-provider-adapters.md)
for its configuration and [ADR 0004](adr/0004-self-hosted-connector-egress.md)
for the threat model. A Worker refuses those sources.

**Maturity:** the hosted and the self-hosted variants are synthetic-tested.
No live account or installation was probed while authoring these adapters.
Their validation stays synthetic until a consenting operator connects a
matching account or instance.

See [providers](providers.md), [metric contracts](metrics.md) and
[product direction](product-strategy.md).

## Provider contract checks

Daily Umami requests are sliced at 31 UTC days to avoid upstream time-unit
coarsening. The `sessions` field represents distinct visitor/session identifiers,
not Umami visits; the existing non-additive metric key is retained. Plausible
executed-query echoes and supplied result-count metadata are checked before
publication. See [provider contract verification](provider-contract-verification.md)
for pinned sources, calendar checks, compatibility limits and test evidence.

## Bing and Matomo

See [Website register, Bing and restricted audience reports](website-register-and-search.md) for the Bing REST JSON connector, the pinned Matomo aggregate adapter, native calendars, credential custody and per-website connection states.
