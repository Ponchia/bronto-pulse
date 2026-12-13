# Maintainer release and repository operations

Lifecycle: current

## Current release boundary

The GitHub repository is public and MIT-licensed as a **source preview**. Public
source, npm distribution and a hosted analytics deployment are three independent
decisions. The maintainer decided npm distribution on 30 October 2026: betas only,
as `@ponchia/riscontro` under the `beta` dist-tag, through the reviewed release
workflow below. Since 6 November 2026 the workflow also owns the dist-tags,
including `latest` (see [dist-tags](#dist-tags)); nobody moves them by hand.

Collected analytics, credentials, backup archives and local deployment settings
are never public release material. The checked-in Worker configuration disables
public preview URLs and cron triggers. GitHub Pages publishes a separate
static website from synthetic data. The release workflow never deploys a
private collector.

## Review gates

From a fresh checkout with the locked dependencies:

```sh
npm ci
npm run check
npm run test:d1
npm run test:worker
npm run worker:check
npm run test:browser
npm audit
```

`check` covers formatting, strict TypeScript, unit/CLI/API regressions, documentation,
compilation, generated schema consistency, installed-package verification and
repository policy. `package:check` packs a tarball into temporary storage,
rejects unexpected/private entries, installs it in a clean **offline** consumer
and exercises imports plus CLI initialization. It removes its temporary files.
No registry write occurs. A generated consumer lockfile reuses the runtime
tarball URLs and integrity hashes from the repository lock. `npm ci --offline`
therefore needs only tarballs already fetched by the main install, not a previously
warmed registry-metadata cache.

D1 tests exercise an actual local D1-compatible runtime rather than just a mock.
Browser tests use only synthetic data and cover narrow widths, downloads,
read-only planning, refresh failure, login and storage boundaries.

## CI trust

All CI and CodeQL jobs use the standard GitHub-hosted `ubuntu-24.04` label.
There is no repository-variable or self-hosted fallback. Actions are pinned to
immutable commits; checkout credentials are not retained. Validation has
`contents: read` only. CodeQL has the additional `security-events: write` permission
needed to publish its analysis, but receives no provider secrets.

Dependency Review checks every pull request for newly introduced high- and
critical-severity advisories, including development dependencies. CodeQL analyzes
source and workflow definitions on changes and weekly, so an idle repository is
also checked against updated queries. These security checks do not execute
project installation hooks or grant access to a live installation.

Fork contributions use `pull_request`, never elevated `pull_request_target`.
CI uses synthetic fixtures only and cannot read or synchronize a live installation.
There are no recurring collection workflows. The release workflow's one artifact
is the checked package archive handed to its publish job. Dependency
caching uses the normal bounded GitHub cache; do not opt into paid cache capacity
or larger runners without an explicit maintainer decision.

Standard hosted-runner execution is free for public repositories; larger runners
and separate storage products have different billing rules. See
[GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions).
Old private-repository jobs that never started are historical failures, not evidence
of either a source defect or a passing check. Do not bypass a required check.

## Container deployment artifacts

`container.yml` is an explicit manual workflow on reviewed `main`. It first
runs the complete reusable CI, then builds the pinned Dockerfile once on a
standard GitHub-hosted runner. The existing synthetic OCI acceptance checks
that exact local image, including authentication, Host/Origin rejection,
Secure login cookies and SQLite persistence after a restart. The workflow then
pushes the same image to `ghcr.io/ponchia/bronto-pulse:sha-<commit>` and pulls
its registry digest back, comparing both image identity and source revision.

The built-in job token receives `packages: write` only in the publication job.
No provider credentials, private configuration, live analytics or cluster
credentials enter the build or smoke test. There is no automatic deployment,
version bump, npm publication or moving `latest` image tag. GitOps deployments
must pin the reported `ghcr.io/ponchia/bronto-pulse@sha256:...` digest; a source
commit tag is a convenience, not an immutable identity.

Start it with `gh workflow run container.yml --ref main` after the reviewed
source has merged. Read its completed run and digest summary before updating
an installation. A successful registry push is a publication even if a later
readback fails: inspect that exact digest rather than publishing again to
recover a verification result. Rebuilding the same source does not prove
byte-identical images.

A first GHCR package defaults to private even when the linked source repository
is public. Check access explicitly and use an already authorized pull identity
or a separately reviewed visibility change. Do not broaden a registry token to
work around a failed pull. Container registry storage and bandwidth are currently
free according to [GitHub Packages billing](https://docs.github.com/en/billing/concepts/product-billing/github-packages);
recheck that policy before changing the distribution approach.

For a locally built image, `PULSE_SMOKE_IMAGE=<local-image> bash scripts/oci-smoke.sh`
runs the same acceptance without rebuilding or deleting the supplied image.
Without that variable, the script retains its disposable build-and-cleanup flow.
Only synthetic data is used in either mode.

## npm beta releases

A tag `v<version>-beta.<n>` on reviewed main, matching `package.json`, starts
`release.yml`:

1. `verify` reruns the complete CI unchanged, including its read-only audit of
   the source-locked npm publisher (which also runs on every push and pull request).
2. `preflight` refuses an unbootstrapped package or an existing version, builds
   with lifecycle scripts disabled, runs `package:check` and `publication:check`,
   packs one archive, checks its identity and contents, and records its SHA-256.
3. `publish-npm` runs in the protected `npm-publish` environment. It checks out
   only the publisher files, prepares and audits them again, verifies the archive
   hash and identity, and publishes those bytes with npm OIDC and provenance.
4. `verify-registry` (read-only) waits up to 20 minutes for both the version
   metadata and the downloadable archive. [npm's publication scan](https://github.blog/changelog/2026-07-28-npm-publish-time-malware-scanning-and-dual-use-metadata/)
   can delay either read. The job compares the registry's integrity and bytes
   with the archive and checks the `beta` tag and provenance. If propagation
   takes longer, rerun only this job. Never publish a version twice.
5. `sync-dist-tags` runs in the `npm-publish` environment after its own
   approval and applies the [dist-tag policy](#dist-tags). It never publishes.

Riscontro's publisher preserves the unchanged npm 11.21.1 source, including its
original identity and every file hash, pinned in `tooling/publisher/source.json`.
Its separately locked dependencies use `undici` 6.29.1, `ip-address` 10.7.4,
`glob` 14.0.9, `minimatch` 11.0.12 and `tar` 8.1.7. Each reviewed direct major
replacement records the original source range, exact version and GHSA. All
installed packages and the original npm source node remain in the full audit;
no advisory, bundled dependency or failing gate is omitted. The tar replacement
addresses [GHSA-mhqm-9wj8-w7r4](https://github.com/advisories/GHSA-mhqm-9wj8-w7r4).

Tar 8 uses different stream APIs. A separately hash-pinned `publisher-cli.cjs`
entry point beside the upstream source adapts only the pinned npm/pacote archive
calls: bounded creation, synchronous listing and validated extraction. It admits
`--version`, packing the current directory and publishing one local `.tgz`, with
scripts disabled and explicit public beta registry options. It does not claim
compatibility for installation, execution, workspaces or arbitrary tar APIs.
The original audited CLI remains the entry point for account login and the
existing dist-tag workflow; neither operation loads the archive adapter.

Every CI publisher job audits the complete graph, then exercises the real CLI
against synthetic files: actual packing, exact archive integrity and file/mode
checks, and credential-free offline publish dry-run. Malformed, truncated,
duplicate, linked, oversized and escaping entries must fail before extraction
writes. Extraction accepts only package-rooted regular files/directories, with
32 MiB compressed, 128 MiB expanded and 10,000-entry limits. The release publish
job repeats the audit and compatibility gate before using its checked artifact.

`npm run publisher:readiness` performs the same preparation, audit and runtime
compatibility checks, then dry-runs packing this package. It retains evidence
and removes the candidate runtime. Passing this proves the bounded local archive
path; it does not prove registry publication, OIDC or provenance. The protected
release workflow and its approvals remain required.

Before a release: update `package.json`, the lockfile and the changelog together,
review the exact package contents, and keep live-account validation (issue #1)
separate from package publication.

### npm prerequisites (maintainer actions)

1. Create the `npm-publish` GitHub environment with required reviewers and a
   deployment policy limited to `v*-beta.*` tags.
2. Bootstrap the first version (below). npm only trusts OIDC for an existing package.
3. Configure the GitHub Actions publisher in the package settings when the next
   reviewed beta is ready. [npm expires an unused configuration after 48 hours](https://docs.npmjs.com/trusted-publishers/).
   The initial manual release does not validate it. Select both permissions
   below in the website form. The CLI's `--allow-publish` alone leaves the
   separate tag job without permission.

| Setting           | Value                                 |
| ----------------- | ------------------------------------- |
| Provider          | GitHub Actions                        |
| Organization/user | `Ponchia`                             |
| Repository        | `riscontro`                           |
| Workflow          | `release.yml`                         |
| Environment       | `npm-publish`                         |
| Allowed actions   | Allow npm publish, Allow npm dist-tag |

### Dist-tags

The maintainer decided on 6 November 2026 that the release workflow owns the
dist-tags. After `verify-registry`, the `sync-dist-tags` job runs
`scripts/sync-dist-tags.mjs` with the same audited publisher, authenticated by
the trusted publisher's **Allow npm dist-tag** permission. It applies one policy:

- While the package has no stable version, `latest` follows the newest beta, so
  `npm install @ponchia/riscontro` receives it.
- `latest` never moves backwards, and never to a prerelease once a stable
  version exists.
- A prerelease channel tag (`next`, `beta`, `rc`, `alpha`, `canary`) that points
  below `latest` is removed. Other tags are never touched.

The job refuses a registry read that does not yet include the released version
and confirms the resulting tags before it succeeds. Rerun it alone to reapply the
policy; with nothing to change it is a no-op. `--dry-run` prints the plan without
changing anything.

### Recovering a previously published version

A successful immutable package upload, registry verification, and channel
reconciliation are separate outcomes. Inspect the **actual jobs in that release
run** before retrying. A rerun uses the workflow from its original commit;
changes later merged to `main` do not add jobs to a historical run.

Historical npm channel recovery for the predecessor package is tracked in
[issue #71](https://github.com/Ponchia/riscontro/issues/71). Its package identity,
publisher settings and dist-tags are separate. Never move a previous version's
tag to bootstrap a different package.

### Registry listing for the local server

The [public website](https://ponchia.github.io/riscontro/) pins the last
verified public release in `site/published.json`. Update that pin and the npm
install examples in the README, quickstart and agent guide **after**
checking both registries. A source version bump alone must never advertise
an unavailable package. Run `npm run build && npm run site:check` to generate
and check the static artifact. Serve `artifacts/` locally and visit
`/riscontro/`. The public build uses only in-memory synthetic data.

The official MCP Registry publishes a package reference. The installation runs
`riscontro mcp --demo` over stdio. Keep the public manifest free of deployment
URLs, private paths, headers and credentials. Before release, keep the server
name in `server.json` and `package.json` identical. Update both manifest versions,
the npm package, the root lockfile entries and the pinned setup examples.
Run `mcp-publisher validate` and `npm run package:check` before publication.

After npm serves the reviewed bytes, install the exact version in an empty
directory and try the documented client session. Confirm the SHA-256 from the
original archive. Check the [registry](https://registry.modelcontextprotocol.io/)
for the exact name and version before starting the separate, manual registry
workflow on reviewed main.

```sh
gh workflow run mcp-registry.yml --ref main -f archive_sha256="$SHA256"
```

The job compares npm integrity and the reviewed archive digest, checks the
embedded manifest byte for byte and validates it using a checksum-pinned
publisher. It uses GitHub OIDC scoped to the publisher namespace. It has no
npm credentials and never runs repository code. Read back the exact server
version and launch arguments. If a response is lost, check that same version
before any retry. Published version metadata is immutable. Use a new version
for corrections. See the [publisher guide](https://modelcontextprotocol.io/registry/github-actions)
and [registry version policy](https://modelcontextprotocol.io/registry/versioning).

### First npm publication

A new npm name needs its own first publication. Bootstrap once, verify the registry archive and configure the new
package's trusted publisher before using the protected tag workflow for
subsequent versions. Use the version from the reviewed checkout.

Pack the first beta from reviewed main after `npm ci && npm run check`, then
publish that exact archive with the source-locked publisher, never a locally
installed npm. Keep its login in a throwaway config:

```sh
mkdir -p "$PWD/.release"
npm pack --ignore-scripts --pack-destination "$PWD/.release"
VERSION="$(node -p 'require("./package.json").version')"
TARBALL="$PWD/.release/ponchia-riscontro-$VERSION.tgz"
sha256sum "$TARBALL"
PUBLISHER="$(mktemp -d)"
node scripts/source-publisher.mjs prepare "$PUBLISHER/npm"
node scripts/source-publisher.mjs audit "$PUBLISHER/npm" "$PUBLISHER/audit.json"
node scripts/source-publisher.mjs compatibility "$PUBLISHER/npm" "$PUBLISHER/compatibility.tap"
NPM_CLI="$PUBLISHER/npm/publisher-cli.cjs"
NPM_ACCOUNT_CLI="$PUBLISHER/npm/source/bin/npm-cli.js"
export npm_config_userconfig="$PUBLISHER/npmrc"
node "$NPM_ACCOUNT_CLI" login --auth-type=web --registry=https://registry.npmjs.org
node "$NPM_ACCOUNT_CLI" whoami --registry=https://registry.npmjs.org
node "$NPM_CLI" publish "$TARBALL" --ignore-scripts --access public --tag beta \
  --provenance=false --registry https://registry.npmjs.org
node "$NPM_ACCOUNT_CLI" logout --registry=https://registry.npmjs.org
rm -rf "$PUBLISHER"
```

Complete browser and 2FA challenges interactively; never paste a password or token
into an issue, transcript or repository. A local bootstrap has no hosted
provenance; do not claim it does. Verify the public archive's SHA-256 matches
before announcing it.

Do not describe a dry-run bundle or fixture-tested connector as an operational
production installation. Security reports must follow [SECURITY.md](../SECURITY.md)
and must never include real credentials in an issue template.

An external contributor can reproduce source checks using Node, npm and the
locked browser; maintainer-only workspace tools are optional.

Primary guidance: [GitHub Actions security](https://docs.github.com/en/actions/reference/security/secure-use).
