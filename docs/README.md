# Documentation router

Lifecycle: current

| Document                                                            | Purpose                                                                  |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| [Public preview](public-preview.md)                                 | Source publication, privacy boundaries and maturity                      |
| [Quickstart](quickstart.md)                                         | Demo, private setup, offline planning and first reports                  |
| [Project reviews](project-reviews.md)                               | Repository/package/site first review and optional conclusions            |
| [Agent review](agent-review.md)                                     | Codex/Claude plugin, local and private hosted MCP setup                  |
| [MCP protocol](mcp-protocol.md)                                     | Read tool schemas, bounded evidence and private transports               |
| [Independent pilot evaluation](pilot-evaluation.md)                 | Proposed customer-value checks, baseline and paid experiments            |
| [Evidence demo](evidence-demo.md)                                   | Credential-free cross-source website reconciliation scenario             |
| [Configuration](configuration.md)                                   | Connections, resources, scopes and historical changes                    |
| [Coverage](coverage.md)                                             | Offline inventory gaps, permissions and collection boundaries            |
| [Public-site audit](site-audit.md)                                  | Free, bounded SEO checks without credentials or paid APIs                |
| [Reporting](reporting.md)                                           | Evidence briefings, quality rules and private exports                    |
| [Adoption quality](adoption-quality.md)                             | Interpretation limits, review signals and external evidence              |
| [Investigation leads](investigation-leads.md)                       | Reason catalogue, next checks and the project resource map               |
| [Releasing](releasing.md)                                           | Maintainer gates, clean consumers and CI trust                           |
| [Architecture](architecture.md)                                     | Data flow, transaction model, portable boundaries                        |
| [Metric contracts](metrics.md)                                      | Aggregation semantics, attribution, coverage                             |
| [Website register, Bing and Matomo](website-register-and-search.md) | Website coverage, native search dates and restricted audience aggregates |
| [Connectors](connectors.md)                                         | Curated source catalog and Plausible/Umami reference adapters            |
| [Self-hosted analytics sources](self-hosted-provider-adapters.md)   | Plausible CE and Umami instances: setup, limits, maturity                |
| [ADR 0004](adr/0004-self-hosted-connector-egress.md)                | SSRF, DNS/TLS pinning, private-network trust boundaries                  |
| [Product direction](product-strategy.md)                            | Competitive niche and staged roadmap (proposal)                          |
| [ADR 0002](adr/0002-curated-connectors-and-provider-semantics.md)   | Fixed egress and source-native metrics                                   |
| [Providers](providers.md)                                           | API permissions, configuration and limitations                           |
| [AI visibility](visibility.md)                                      | Offline prompts and private evidence                                     |
| [Portable self-hosting](self-hosted-compose.md)                     | Docker Compose, SQLite, TLS proxy, recovery and limitations              |
| [Scheduling](scheduling.md)                                         | Optional due-time selection, intervals and retry bounds                  |
| [Deployment](deployment.md)                                         | Local, container and Cloudflare Workers/D1                               |
| [API](api.md)                                                       | Read-only endpoint and agent interface                                   |
| [D1 to SQLite recovery](d1-to-sqlite-recovery.md)                   | Offline private D1 archive restore and report-parity drill               |
| [Operations](operations.md)                                         | Repair, backup, restore, retention, rollback                             |
| [Validation](validation.md)                                         | Evidence levels, tests and account checks                                |
| [ADR 0001](adr/0001-private-source-aware-history.md)                | Durable product boundary                                                 |
| [Roadmap](roadmap.md)                                               | Explicitly unimplemented future work                                     |

Archived implementation review: [operator workflow refinement](validation-operator-refinement-2026-10-14.md).

Maintained documentation is checked by `npm run docs:check`. API capabilities
come from code and tests, not marketing claims. Private deployment evidence
belongs outside Git. Historical research is not a current operational contract.

- [Source comparison](source-comparison.md): read-only investigation of overlapping website analytics.

- [Website identity and authority](website-authority.md) — explicit site relationships, effective-dated pageview preferences and no cross-source totals.

- [Private pilot acceptance](pilot-acceptance.md) — consented real-source checks, comparable windows, independent-host recovery and operator usefulness; separate from fixture success.

- [Upstream provider acceptance](upstream-provider-acceptance.md) — opt-in official Umami runtime with a disposable synthetic installation; separate from real-account validation.
