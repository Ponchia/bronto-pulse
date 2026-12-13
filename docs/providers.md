# Provider setup and evidence

Lifecycle: current

Run `riscontro probe --json` before activating a source. A fixture passing is not
evidence that your account grants access. All collectors use a fixed HTTPS
origin allowlist, bounded response sizes, three-attempt retry budgets and safe
errors. Provider requests use manual redirect handling for Workers compatibility.
All 3xx responses fail with `REDIRECT`, without following the Location header,
retrying the redirect or storing upstream bodies. Credentials never move to a
redirect target. There is no dashboard scraping or access-token capture from browsers.

## GitHub

Configure a connection using `tokenEnv`, or GitHub App environment references
`appIdEnv`, `privateKeyEnv` and `installationIdEnv`. App private keys must be
unencrypted PKCS8. Convert the issued key locally if necessary; do not upload it
to source control. Install on selected repositories only. Repository traffic
requires **Administration: read**; repository metadata and release reads need
appropriate metadata/contents access. Public metadata can be queried without a
connection, while traffic cannot.

Views and clones expose the recent rolling 14-day window with UTC daily buckets.
Top referrers and paths are rolling top-ten snapshots. Repo totals are current
snapshots; releases use tag names and sanitized URLs, not author profiles or
release bodies. The REST API version is explicitly pinned in the adapter.

Source: [GitHub traffic REST reference](https://docs.github.com/en/rest/metrics/traffic).

## npm

No credential is used. Configure a scoped or unscoped package. Daily history
uses the public downloads endpoint in chunks no larger than 365 days, verifying
that returned start/end/package identity match the request. Today is excluded;
yesterday is marked provisional. Provider failures or missing dates are not
turned into zero downloads. These are distribution events, not human adoption.

Source: [npm download count reference](https://github.com/npm/registry/blob/main/docs/download-counts.md).

## Cloudflare Web Analytics

Use a read-only token authorized for the selected account's Analytics datasets.
`accountId` and **RUM siteTag** identify the resource. The siteTag is not the
public `data-cf-beacon` token. The collector never installs or changes a beacon.
RUM data already collected by the website is required.

`probe` asks for the account-specific dataset settings and tests a real query.
The `totals`, `pages` and `referrers` groups use
`rumPageloadEventsAdaptiveGroups`; `performance` uses
`rumPerformanceEventsAdaptiveGroups`. The optional `vitals` group uses
`rumWebVitalsEventsAdaptiveGroups`. Field names and permission availability
must be validated against the account schema. Unsupported fields fail the
individual group and do not fake a measurement. The default is totals/pages.

Duration normalization is explicit (`microseconds`, the default, or
`milliseconds`). Confirm the unit before relying on performance numbers.
Negative no-sample sentinel values are unavailable. Sampling flags are kept;
counts are not multiplied by a guessed sample factor. Group-limit equality
is treated as possible truncation and requires a smaller query window.

Sources: [GraphQL limits](https://developers.cloudflare.com/analytics/graphql-api/limits/),
[query basics](https://developers.cloudflare.com/analytics/graphql-api/getting-started/querying-basics/),
[Web Analytics metric meanings](https://developers.cloudflare.com/web-analytics/data-metrics/high-level-metrics/).

## Google Search Console

Use a short-lived `tokenEnv`, or OAuth `clientIdEnv`, `clientSecretEnv` and
`refreshTokenEnv` for unattended collection. Grant only
`https://www.googleapis.com/auth/webmasters.readonly`. Add the exact URL-prefix
or `sc-domain:` property to which that Google identity has access. An external
OAuth app left in Testing can lose refresh access after seven days; configure
the Google app's publishing/consent state deliberately. Credentials are never
requested through the browser reporting UI.

For a service account, set `serviceAccountJsonEnv` to the environment variable
containing its JSON credential. For example, a connection can contain
`{"id":"search","provider":"gsc","serviceAccountJsonEnv":"GSC_SERVICE_ACCOUNT_JSON"}`.
Grant that service-account identity access to the selected Search Console
property separately; possessing a key does not grant property access. Keep the
JSON in your secret manager and inject it into the process environment.

Riscontro validates the service-account type, signing email and PKCS8 RSA key
without a password. It signs an RS256 assertion with WebCrypto, requests only
`webmasters.readonly`, and exchanges it at the fixed
`https://oauth2.googleapis.com/token` endpoint. Supplied `token_uri`, scope and
delegation fields do not alter the request. Access tokens are cached in memory
with a one-minute expiry margin. Choose service-account JSON or refresh OAuth
per connection; a populated `tokenEnv` still takes precedence over both.
Credential availability checks establish presence only. Synthetic auth tests
do not establish live property access or longevity.

Totals, canonical pages and optional queries remain separate groups. Pacific
source dates are preserved. Incomplete recent dates are provisional. Pagination
is bounded and does not make Google's internally limited rows exhaustive.
Queries are disabled unless `collectQueries` is true. Page URLs have query
strings and fragments removed. No search term is logged in an operational error.

Sources: [Search Analytics query](https://developers.google.com/webmaster-tools/v1/searchanalytics/query),
[OAuth expiration](https://developers.google.com/identity/protocols/oauth2#expiration),
[service-account exchange](https://developers.google.com/identity/protocols/oauth2/service-account).

### Generative AI performance

When adding AI reporting for an established property, its historical binding may
inherit dates and the exact project scope already assigned to that same property's
overall resource. The configuration guard permits only additive AI attribution
backed by the previous overall property/search-type mapping; it preserves gaps and
rejects different sites/scopes or changes to previously attributed AI dates. Record
the AI integration's onboarding date separately in the website registration. This
does not create observations: only dates and values actually returned by Google
are collected, and overall/AI scopes remain separate and non-additive together.

Set `searchScope: "generativeAi"` on a **separate GSC resource** using `searchType: "web"`
(or `"discover"`). Keep the existing overall resource and its ID unchanged. Omitting
`searchScope`, or setting `"overall"`, preserves the established source identity,
request and series. The AI resource gets a distinct identity and methodology,
uses finalized data, and can collect daily totals plus optional page breakdowns.
`collectQueries: true` is rejected; Google supplies neither query breakdowns nor
position for this scope. Riscontro emits no position metric or unavailable-position card.

Google's AI scope is a **subset of overall performance**, so the scopes must never
be added together. It measures the selected Google search surface, not ChatGPT,
Perplexity or all AI discovery. Missing rows remain absent; explicit zero-click and
zero-impression rows are retained. The API's top-row limits still apply to pages.
History starts on 18 May 2026; select a bounded window within that history. The
existing coverage inventory describes overall property coverage and is not
satisfied by an AI-only resource.

```json
{
  "id": "search-ai",
  "provider": "gsc",
  "connection": "search",
  "siteUrl": "sc-domain:example.com",
  "searchType": "web",
  "searchScope": "generativeAi",
  "collectPages": true,
  "collectQueries": false
}
```

Bind both resources explicitly to the project. Enrolling the additional resource
and backfilling it are operator actions; no existing source is automatically
changed. Country/device and web multimodal collection are not implemented.
See Google's [scope announcement](https://developers.google.com/search/blog/2026/12/search-console-api-ai-platforms)
and [query reference](https://developers.google.com/webmaster-tools/v1/searchanalytics/query).

### Explicit URL inspection

Create a private JSON array of 1–20 HTTPS URLs and run:

```sh
riscontro inspect --resource search --input /private/urls.json --out /private/inspections.json
riscontro report PROJECT --days 30 --format json --out /private/report.json
```

Every URL must belong to the configured GSC property. URL-prefix properties
require the exact origin and a path segment match; domain properties allow
the domain and its subdomains. Credentials, nonstandard ports, queries,
fragments and encoded path separators are refused. No sitemap is fetched or
expanded. This command makes explicit read-only API requests and appends
normalized attempts to the existing private database.

Inspections retain the attempt timestamp, verdict, coverage state, declared
and Google canonicals, last crawl and sitemap association. Missing fields are
null. An unknown result or error never becomes zero or `indexed: false`.
Failed attempts remain separate from prior successful records. The command
returns exit 2 if any attempt is unknown or failed. JSON and Markdown project
reports include inspection history under the applicable date and page scopes;
CSV remains a numeric metric-card export. Database exports include inspections
and import accepts older archives without them. Existing D1 installations need
the additive `0002_url_inspections.sql` migration before inspecting or reporting
with this version; local Store migration applies it idempotently.

The only added endpoint is the exact read-only
`POST https://searchconsole.googleapis.com/v1/urlInspection/index:inspect`.
It reports Google's indexed view, not a live-page test, and submits nothing
for indexing. See [Google's inspection reference](https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect).

## Plausible Stats API v2 (hosted, reference adapter)

A selected team-scoped Stats API key is required; hosted availability can
depend on the Business plan. Riscontro accepts only the exact
`https://plausible.io/api/v2/query` POST request, with the site ID and
configured IANA reporting timezone. It reads daily pageviews and visitors
and **explicitly excludes imported data**. No arbitrary provider URL, custom
event, conversion or identity dataset is queried. Provider-reported daily
visitors are non-additive, and empty dates are unknown.

Reference: [Plausible Stats API](https://plausible.io/docs/stats-api).

## Umami Cloud v3 (hosted, reference adapter)

Use a Cloud API key for a selected website. Riscontro calls only the
read-only pageviews series under `https://api.umami.is/v1`, reporting
separate daily pageviews and sessions in UTC. Umami sessions are
provider-specific and do not identify verified independent people. It
does not read person-level events or create tracking endpoints.

References: [Umami Cloud API](https://docs.umami.is/docs/cloud/api-key),
[Umami pageviews series](https://docs.umami.is/docs/api-reference/get-website-pageviews).

Both adapters were synthetic-contract tested, not yet verified with a live
third-party account. See [Connectors](connectors.md) for configuration.

## Self-hosted Plausible Community Edition and Umami

An instance the operator runs is a separate variant of each adapter. It needs
an API key created on that instance, an exact hostname in the connection and
a pinned address in the deployment environment. Riscontro sends the same
read-only daily query as the hosted variant, to `/api/v2/query` on Plausible
Community Edition and `/api/websites/{id}/pageviews` on Umami. It performs no
password login and reads no other endpoint.

The variant runs only in the Node and OCI runtime and is synthetic-tested,
not yet verified with a real installation. See
[self-hosted analytics source connectors](self-hosted-provider-adapters.md).

## Sense6 optional counters

Configure its Cloudflare account and D1 database ID with an appropriate private
read/query permission. Only the fixed query over `daily_metrics(day,test,metric,count)`
is supported. Test/event pairs are constrained to the Sense6 allowlist. Extra
fields are rejected. This is not a general SQL endpoint and never retrieves
answers, scores, local journals, participant identities or exact event times.
The product counter is not interchangeable with Cloudflare visits/pageviews.

## Native Sense6 D1 binding

For a same-account Cloudflare deployment, the operator can bind the existing
Sense6 aggregate database as `PULSE_SENSE6_DB` and pin its public account/database
IDs in `PULSE_SENSE6_ACCOUNT_ID` and `PULSE_SENSE6_DATABASE_ID`. These identities
must match the configured Sense6 resource. Partial binding configuration fails
closed; a mismatched binding is never queried for another resource.

The native path executes exactly the same fixed, parameterized SELECT of
`day,test,metric,count` from `daily_metrics`, with the same row/date/metric limits
as the REST connector. It does not query participants, scores or events and never
writes to the source database. The binding is an installation capability, not a
SQL endpoint. The portable REST connector remains available when no matching
native binding exists. Ready-only collection and private health reports recognize
a matching native binding without requiring an account API token.
