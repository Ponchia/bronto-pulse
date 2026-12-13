# Website register, Bing and restricted audience reports

Lifecycle: current

Riscontro keeps website coverage separate from repositories, packages and product
counters. A project can now declare a public, draft, redirect or retired website
before any collector is available. This makes an unconnected website visible
without manufacturing a repository, provider identity, zero visits or a successful
connection.

## Website declarations

Add a `registration` object to the existing `project.websites` entry. It records
a human label, publication state, indexing intention, registration effective date,
owner and data-controller status, and separate Google, Bing and audience connection
declarations. Each connection is `pending`, `connected`, `blocked` or `excluded`,
with an optional exact property URL, source reference, short explanation and `checkedAt` calendar date.
Confirmed responsibility requires a named party; unknown responsibility stays
pending. A redirect requires its destination.

A connected search declaration must reference a matching configured resource
bound to that project. A connected audience declaration needs a declared website
source. These declarations describe operator evidence; they do not prove fresh
data. Collection health, latest source dates, missing dates and metric coverage
remain independently visible.

Draft and excluded indexing states are descriptive. Riscontro does not publish a site,
remove noindex, submit URLs, change ownership or create search accounts.

`pathPrefix` on a website is an exact shared-host identity. Its analytics bindings
must use the same hostname and path. Broad search properties require an explicit
path binding. Path-attributed rows cannot become authoritative whole-site
pageview totals. Historical mappings and dated pageview preferences retain their
existing safeguards.

The authenticated projects API, project graph and report dashboard expose this
register. Empty source lists are allowed only with registration metadata. A
project with neither a source nor a website is rejected.

## Bing Webmaster Tools

The adapter uses the supported REST JSON interface, never the retired SOAP/POX
interfaces. Its only statistics methods are:

| Group   | Method                 | Interpretation                                    |
| ------- | ---------------------- | ------------------------------------------------- |
| totals  | GetRankAndTrafficStats | Available property traffic dates, refreshed daily |
| pages   | GetPageStats           | Top page statistics, refreshed weekly             |
| queries | GetQueryStats          | Opt-in top query statistics, refreshed weekly     |
| crawl   | GetCrawlStats          | Opt-in native daily crawl/index observations      |

Configure an exact verified HTTPS `siteUrl`, explicit IANA `timezone`, and a
selected connection. Use `apiKeyEnv` for the documented API-key method or
`tokenEnv` / OAuth refresh environment references. The API key belongs to the
Bing account and may authorize all of its properties; Riscontro limits its requests
to these read methods and configured properties. It does not assert that the
provider key itself has read-only privileges.

API-key reads use `https://ssl.bing.com/webmaster/api.svc/json/`; OAuth reads use
the documented `www.bing.com` origin. API keys appear only in the outgoing
provider-required query parameter. Requests never follow redirects, and provider
URLs, bodies and exception text are excluded from persisted errors. OAuth
refresh uses the fixed `/webmasters/oauth/token` endpoint with a form POST.

Bing returns its available window rather than accepting a date range on these
methods. Riscontro filters those native source dates to the requested window. It
accepts an explicit offset with a matching native midnight in the configured
timezone. The API also returns offset-free `/Date(epoch)/` UTC-midnight labels;
those are admitted only for an explicitly verified `UTC` source calendar. A
mismatch or non-midnight period fails collection. Do not use the operator's
local timezone or copy one from an example without checking the actual property
response and provider date labels.

No absent day is converted to zero. Page/query detail remains provider-limited.
URL query strings and fragments are removed before storage; collapsed page
variants merge clicks and impressions before recalculating CTR and
impression-weighted position. Daily refresh and weekly detail freshness have
different lag guidance.

Bing traffic can include web, chat and other verticals. These endpoints do not
provide a separate AI-answer citation count, visibility score or attributable
human audience. Google search and generative-AI scopes remain separate resources.

Set `collectCrawlStats: true` to opt into the `crawl` group. It reads only
`GetCrawlStats` and keeps the available native dates within the requested range.
The provider documents up to six months of daily history. Indexed pages and
inbound links are inventory gauges: a report shows the latest returned inventory
within its selected range, never a sum across dates. Other crawl/status counts
remain source-day observations with no period sum because categories can persist
between days. They are maintenance evidence, separate from search performance
and visitor measurement. Missing optional fields are unavailable rather than zero;
a malformed, duplicate or unbounded response fails without replacing good history.
Whole-property crawl inventory is not attributed to a shared-host path binding.

## Matomo aggregate adapter

This is a Node/OCI-only, self-hosted adapter using the existing pinned-address TLS
transport. It requires a `selfHosted` connection, matching resource `instance`,
positive numeric `siteId`, measured `hostname` and explicit site `timezone`.
A dedicated Matomo site for a shared-host subdirectory also declares `pathPrefix`;
that boundary forms part of its durable identity. Its public path allowlist must
stay within that prefix, and upstream ingest confinement must be qualified before
activation. Separate site totals then retain that exact path boundary in Riscontro.
The operator supplies a view-only token scoped to the intended sites.

The reporting origin stays private. TLS SNI and certificate validation use its
declared hostname; the socket connects only to its operator-pinned IP address.
An RFC1918 address additionally requires exact deployment admission through
`PULSE_SELFHOSTED_PRIVATE_ADDRESSES`. Loopback, metadata, link-local, Tailscale
shared address space, redirects, proxy fallback and disabled TLS verification
remain refused in production.

Every request is a fixed `POST /index.php` with `module=API`, `format=JSON`,
`period=day`, a single native date and finite row limits. The token is appended
as URL-encoded `token_auth` in the body after transport admission; it is never
placed in the URL or an Authorization header.

| Group     | Fixed methods                  | Stored values                                      |
| --------- | ------------------------------ | -------------------------------------------------- |
| traffic   | VisitsSummary.get, Actions.get | Visits, optional daily visitor estimate, pageviews |
| pages     | Actions.getPageUrls            | Allowlisted public paths and pageview counts       |
| referrers | Referrers.getWebsites          | Referring hostname and visits                      |
| events    | Events.getAction               | Allowlisted action name and count                  |

The `pagePaths` allowlist is mandatory when pages are enabled. The `eventNames`
allowlist is mandatory when events are enabled. Empty, unapproved and private
labels do not become evidence. Page query strings and fragments are removed.
Referrers retain hostnames only. No raw visits, User IDs, custom dimensions,
person/device segments, event values or arbitrary Matomo methods are exposed.

Daily unique visitors are estimates, may be suppressed by restricted mode and
are non-additive across dates, paths or sources. Matomo details can be rounded or
limited by archive/privacy settings; they do not replace site totals. The adapter
enforces request/row/byte budgets and does not infer a zero from an absent report.

A configured collector does not establish a legal consent exemption. Cookieless
tracking, source configuration, public-path exclusions, finite retention,
processor/controller responsibilities and the applicable jurisdiction must be
qualified independently before activating a tracker. Riscontro itself stores only
the approved aggregate reports.

## Qualification boundary

Synthetic fixtures cover Bing request/authentication contracts, native days,
missing dates, weighted page variants, Matomo report allowlists, suppressed
uniques and a real local TLS exchange proving form-only token authentication.
Actual-account credentials, authorization, privacy settings and live archive
availability remain a separate deployment acceptance step. The connector
catalogue retains `synthetic-tested-account-unverified` for self-hosted sources
until a real deployment is qualified.

## Primary contracts

- [Bing API protocols](https://learn.microsoft.com/en-us/bingwebmaster/api-protocols).
- [Bing traffic statistics](https://learn.microsoft.com/en-us/dotnet/api/microsoft.bing.webmaster.api.interfaces.iwebmasterapi.getrankandtrafficstats?view=bing-webmaster-dotnet).
- [Bing top page statistics](https://learn.microsoft.com/en-us/dotnet/api/microsoft.bing.webmaster.api.interfaces.iwebmasterapi.getpagestats?view=bing-webmaster-dotnet).
- [Bing top query statistics](https://learn.microsoft.com/en-us/dotnet/api/microsoft.bing.webmaster.api.interfaces.iwebmasterapi.getquerystats?view=bing-webmaster-dotnet).
- [Bing crawl statistics](https://learn.microsoft.com/en-us/dotnet/api/microsoft.bing.webmaster.api.interfaces.iwebmasterapi.getcrawlstats?view=bing-webmaster-dotnet).
- [Bing crawl fields](https://learn.microsoft.com/en-us/dotnet/api/microsoft.bing.webmaster.api.interfaces.crawlstats?view=bing-webmaster-dotnet).
- [Bing OAuth](https://learn.microsoft.com/en-us/bingwebmaster/oauth).
- [Matomo Reporting API](https://developer.matomo.org/guides/reporting-api).
- [Matomo API methods](https://developer.matomo.org/api-reference/reporting-api).
