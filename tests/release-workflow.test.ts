import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const read = (path: string) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const release = read('.github/workflows/release.yml');
const ci = read('.github/workflows/ci.yml');
const registry = read('.github/workflows/mcp-registry.yml');
const docs = read('docs/releasing.md');
const pkg = JSON.parse(read('package.json'));
test('registry dispatch verifies the public artifact and uses only the reviewed manifest', () => {
  assert.match(registry, /workflow_dispatch:/);
  assert.match(registry, /github\.ref == 'refs\/heads\/main'/);
  assert.match(registry, /id-token: write/);
  assert.match(registry, /sparse-checkout: \|\s*\/server\.json\n/);
  assert.match(registry, /sha256sum .*pulse\.tgz.*ARCHIVE_SHA256/);
  assert.match(registry, /package\/server.json \| cmp server.json -/);
  assert.match(registry, /sha256sum --check/);
  assert.match(
    registry,
    /mcp-publisher validate\s+\.\/mcp-publisher login github-oidc\s+\.\/mcp-publisher publish/,
  );
  assert.doesNotMatch(registry, /npm (?:install|ci|publish)|secrets\.|contents: write/);
  assert.match(release, /x\.path !== launcher/);
  assert.match(release, /plugins\/riscontro-review\/scripts\/start-mcp\.mjs/);
});
const slice = (workflow: string, name: string, next?: string) =>
  workflow.slice(
    workflow.indexOf(`  ${name}:\n`),
    next ? workflow.indexOf(`  ${next}:\n`) : undefined,
  );
const job = (name: string, next?: string) => slice(release, name, next);
const sparse = (block: string) =>
  [...block.matchAll(/sparse-checkout: \|\n((?: {12}\S[^\n]*\n)+)/g)].map((m) =>
    m[1]!.trim().split(/\s+/),
  );
const publisherFiles = [
  '/scripts/source-publisher.mjs',
  '/scripts/extract-publisher-source.py',
  '/scripts/audit-publishing-tooling.mjs',
  '/tooling/publisher/',
];

test('npm releases start only from a beta tag on main after the full CI', () => {
  assert.match(release, /on:\n {2}push:\n {4}tags:\n {6}- 'v\*-beta\.\*'\n/);
  assert.doesNotMatch(release, /pull_request|workflow_dispatch|branches:/);
  assert.match(ci, /\n {2}workflow_call:\n/);
  assert.match(job('verify', 'preflight'), /uses: \.\/\.github\/workflows\/ci\.yml/);
  const preflight = job('preflight', 'publish-npm');
  assert.match(preflight, /needs: verify\n/);
  assert.match(
    preflight,
    /git merge-base --is-ancestor "\$GITHUB_SHA" refs\/remotes\/origin\/main/,
  );
  assert.match(preflight, /This version already exists in npm/);
  assert.match(preflight, /is not bootstrapped on npm/);
  assert.match(preflight, /npm run package:check/);
  assert.match(preflight, /npm ci --ignore-scripts/);
});

test('every CI run audits the publisher read-only, before any release reaches OIDC', () => {
  const audit = slice(ci, 'publisher');
  assert.match(ci, /^permissions:\n {2}contents: read\n/m);
  assert.doesNotMatch(audit, /\n {4}(?:if|needs|permissions|environment):/);
  assert.doesNotMatch(audit, /id-token|secrets\.|\bnpm (?:install|ci|publish)\b/);
  assert.deepEqual(sparse(audit), [publisherFiles]);
  assert.match(audit, /source-publisher\.mjs prepare "\$RUNNER_TEMP\/pulse-publisher"/);
  assert.match(audit, /source-publisher\.mjs audit "\$RUNNER_TEMP\/pulse-publisher"/);
  assert.match(audit, /source-publisher\.mjs compatibility "\$RUNNER_TEMP\/pulse-publisher"/);
});

test('only the audited source-locked publisher reaches OIDC, never the runner npm', () => {
  assert.doesNotMatch(release, /publisher-readiness:/);
  const publish = job('publish-npm', 'verify-registry');
  assert.match(publish, /needs: preflight\n/);
  assert.match(publish, /environment: npm-publish\n/);
  assert.match(publish, /permissions:\n\s+contents: read\n\s+id-token: write\n/);
  assert.deepEqual(
    sparse(publish),
    [publisherFiles],
    'The OIDC job checks out publisher tooling only',
  );
  assert.equal(publish.match(/actions\/checkout@/g)?.length, 1);
  assert.ok(
    publish.indexOf('source-publisher.mjs compatibility') <
      publish.indexOf('publisher-cli.cjs" publish'),
  );
  assert.ok(
    publish.indexOf('source-publisher.mjs audit') < publish.indexOf('publisher-cli.cjs" publish'),
  );
  assert.match(
    publish,
    /node "\$RUNNER_TEMP\/pulse-publisher\/publisher-cli\.cjs" publish "\.\/\$TARBALL" --ignore-scripts --provenance --access public --tag beta/,
  );
  assert.doesNotMatch(
    publish,
    /^\s*npm (?:publish|ci|install)\b|node scripts\/|if:|continue-on-error:/m,
  );
  const verify = job('verify-registry', 'sync-dist-tags');
  assert.doesNotMatch(verify, /id-token:|environment:|npm-cli\.js|npm publish/);
  assert.match(verify, /dist\?\.integrity !== integrity/);
  assert.match(verify, /dist\?\.attestations\?\.provenance/);
});

test('registry verification retries missing metadata and archive but fails on integrity errors', (t) => {
  const check = job('verify-registry', 'sync-dist-tags');
  const reads = check.match(/deadline=\$\(\(SECONDS[\s\S]*?\n +done\n/)?.[0];
  assert.ok(reads);
  const cwd = mkdtempSync(join(tmpdir(), 'riscontro-registry-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const run = (failure: string) =>
    spawnSync(
      'bash',
      [
        '-c',
        `
      set -euo pipefail
      exec 3>&1
      attempt=0
      sleep() { attempt=$((attempt + 1)); SECONDS=$((SECONDS + 600)); }
      npm() {
        echo "$1" >&3
        case "$1:$attempt" in
          view:0) echo 'npm error code E404' >&2; return 1 ;;
          view:*) echo '{}' ;;
          pack:1) echo "npm error code $FAILURE" >&2; return 1 ;;
          pack:2) return 0 ;;
          *) return 2 ;;
        esac
      }
      ${reads}
    `,
      ],
      {
        cwd,
        env: { PATH: process.env.PATH, VERSION: '0.1.0-beta.1', FAILURE: failure },
        encoding: 'utf8',
        timeout: 5000,
      },
    );
  const delayed = run('E404');
  assert.equal(delayed.status, 0, delayed.stderr);
  assert.deepEqual(delayed.stdout.match(/^(view|pack)$/gm), [
    'view',
    'view',
    'pack',
    'view',
    'pack',
  ]);
  const invalid = run('EINTEGRITY');
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /EINTEGRITY/);
});

test('dist-tags follow the policy in a separately approved OIDC job that never publishes', () => {
  const sync = job('sync-dist-tags');
  assert.match(sync, /needs: \[preflight, verify-registry\]\n/);
  assert.match(sync, /environment: npm-publish\n/);
  assert.match(sync, /permissions:\n\s+contents: read\n\s+id-token: write\n/);
  assert.deepEqual(
    sparse(sync),
    [[...publisherFiles, '/scripts/sync-dist-tags.mjs']],
    'Publisher tooling and the tag policy only',
  );
  assert.equal(sync.match(/actions\/checkout@/g)?.length, 1);
  assert.match(sync, /source-publisher\.mjs prepare "\$RUNNER_TEMP\/pulse-publisher"/);
  assert.match(sync, /source-publisher\.mjs audit "\$RUNNER_TEMP\/pulse-publisher"/);
  const audit = sync.indexOf('source-publisher.mjs audit');
  assert.ok(
    audit >= 0 && audit < sync.indexOf('sync-dist-tags.mjs --package'),
    'audit before OIDC',
  );
  assert.match(
    sync,
    /node publisher\/scripts\/sync-dist-tags\.mjs --package @ponchia\/riscontro --version "\$VERSION"/,
  );
  assert.match(sync, /--npm-cli "\$RUNNER_TEMP\/pulse-publisher\/source\/bin\/npm-cli\.js"/);
  assert.doesNotMatch(
    sync,
    /npm-cli\.js" publish|\bnpm (?:publish|install|ci)\b|if:|continue-on-error:|contents: write/,
  );
  assert.match(docs, /Allow npm dist-tag/);
});

test('the package publishes publicly under beta, with one version source', () => {
  assert.equal(pkg.private, undefined);
  assert.deepEqual(pkg.publishConfig, { access: 'public', tag: 'beta' });
  assert.match(pkg.version, /^\d+\.\d+\.\d+-beta\.\d+$/);
  assert.equal(pkg.scripts['publisher:readiness'], 'node scripts/source-publisher.mjs readiness');
  const cli = spawnSync(process.execPath, ['--import', 'tsx', 'src/cli.ts', '--version'], {
    cwd: new URL('..', import.meta.url),
    encoding: 'utf8',
  });
  assert.equal(cli.status, 0, cli.stderr);
  assert.equal(cli.stdout.trim(), pkg.version);
  assert.match(docs, /## First npm publication/);
  assert.match(docs, /"\$NPM_CLI" publish "\$TARBALL" --ignore-scripts --access public --tag beta/);
  assert.match(docs, /\| Workflow +\| `release\.yml` +\|/);
});
