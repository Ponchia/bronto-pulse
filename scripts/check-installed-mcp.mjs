import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFile, readdir, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

// Use the manifest and executable from the installed archive. No provider
// credentials or working-copy assets are needed for either session.
export async function checkMcp(dir, installed) {
  const json = async (name) => JSON.parse(await readFile(join(installed, name), 'utf8'));
  const pkg = await json('package.json'),
    server = await json('server.json');
  assert.equal(server.name, 'io.github.Ponchia/riscontro');
  assert.equal(server.name, pkg.mcpName);
  assert.equal(server.version, pkg.version);
  assert.equal(pkg.name, '@ponchia/riscontro');
  assert.deepEqual(Object.keys(pkg.bin), ['riscontro']);
  assert.equal(server.remotes, undefined);
  assert.deepEqual(server.packages, [
    {
      registryType: 'npm',
      identifier: pkg.name,
      version: pkg.version,
      transport: { type: 'stdio' },
      packageArguments: [
        { type: 'positional', value: 'mcp' },
        { type: 'positional', value: '--demo' },
      ],
    },
  ]);
  const cwd = join(dir, 'new user');
  await mkdir(cwd);
  const bin = join(dir, 'node_modules', '.bin', 'riscontro');
  const env = { PATH: process.env.PATH, HOME: cwd };
  const run = (...args) => execFileSync(bin, args, { cwd, env, encoding: 'utf8', timeout: 15000 });
  const session = async (command, args) => {
    const transport = new StdioClientTransport({ command, args, cwd, env, stderr: 'pipe' });
    const client = new Client({ name: 'riscontro-package-check', version: pkg.version });
    try {
      await client.connect(transport);
      const tools = (await client.listTools()).tools;
      assert.equal(tools.length, 8);
      assert.ok(tools.every((tool) => tool.annotations.readOnlyHint === true));
      const call = async (name, input) => {
        const response = await client.callTool({ name, arguments: input });
        assert.ok(!response.isError);
        assert.equal(response.structuredContent.demo, true);
        return response.structuredContent;
      };
      const catalog = await call('list_projects', {});
      assert.equal(catalog.projects.total, 4);
      const brief = await call('get_project_brief', {
        projectId: 'sense6',
        view: 'compact',
        days: 28,
      });
      const ref = brief.leads[0].evidenceRef;
      const evidence = await call(ref.tool, ref.arguments);
      assert.equal(evidence.finding.id, ref.arguments.findingId);
    } finally {
      await client.close();
    }
  };
  await session(
    bin,
    server.packages[0].packageArguments.map((arg) => arg.value),
  );
  const generated = JSON.parse(run('mcp-config', '--demo')).mcpServers['riscontro'];
  const report = JSON.parse(run('release-review', '--demo', '--metric', 'github.views', '--json'));
  assert.equal(report.demo, true);
  assert.equal(report.daysPerSide, 7);
  const missing = JSON.parse(
    run(
      'release-review',
      'bronto-annotations',
      '--demo',
      '--date',
      new Date(Date.parse(report.releaseDate) + 11 * 86400000).toISOString().slice(0, 10),
      '--metric',
      'github.views',
      '--json',
    ),
  );
  assert.equal(missing.comparisons.items[0].absoluteChange, null);
  assert.match(missing.comparisons.items[0].reason, /coverage/);
  const [views] = report.comparisons.items;
  assert.deepEqual([views.before.value, views.after.value, views.absoluteChange], [167, 266, 99]);
  assert.equal(report.after.evidenceRef.tool, 'get_project_evidence');
  assert.match(run('release-review', '--demo', '--metric', 'npm.downloads'), /1483 → 2155/);
  assert.deepEqual(generated.args.slice(1), ['mcp', '--demo']);
  for (const args of [
    ['mcp'],
    ['mcp', '--demo', '--db', 'other.db'],
    ['mcp-config', '--demo', '--config', 'other.json'],
  ]) {
    const failure = spawnSync(bin, args, { cwd, env, encoding: 'utf8', timeout: 10000 });
    assert.equal(failure.status, 1);
    assert.equal(failure.stdout, '');
    assert.match(failure.stderr, /demo/i);
  }
  assert.deepEqual(await readdir(cwd), []);
  run('init', '--project', 'example', '--package', '@example/ui', '--repository', 'example/ui');
  const setup = JSON.parse(await readFile(join(cwd, 'pulse.config.json'), 'utf8'));
  assert.deepEqual(setup.projects[0].resources, [
    { resource: 'package' },
    { resource: 'repository' },
  ]);
  assert.deepEqual(setup.resources[1].groups, ['repository', 'releases']);
  assert.equal(JSON.parse(run('validate', '--json')).valid, true);
  assert.ok(JSON.parse(run('plan', '--json')).jobs.length);
  const again = spawnSync(bin, ['init'], { cwd, env, encoding: 'utf8' });
  assert.equal(again.status, 1);
  assert.match(again.stderr, /already exists/);
  assert.deepEqual(await readdir(cwd), ['pulse.config.json']);
  const inventory = join(cwd, 'channels.json');
  run(
    'init',
    '--project',
    'demo',
    '--repository',
    'example/tool',
    '--package',
    '@example/tool',
    '--npm-versions',
    '--helm-chart',
    'tool',
    '--artifacthub',
    '00000000-0000-4000-8000-000000000033',
    '--dockerhub',
    'example/tool',
    '--pypi',
    'example-tool',
    '--gsc',
    'https://example.org/',
    '--google-ai',
    '--bing',
    'https://example.org/',
    '--bing-timezone',
    'Europe/Zurich',
    '--bing-crawl',
    '--config',
    inventory,
  );
  const plan = JSON.parse(run('plan', '--config', inventory, '--json'));
  for (const [provider, group] of [
    ['npm', 'versions'],
    ['artifacthub', 'views'],
    ['artifacthub', 'stars'],
    ['dockerhub', 'repository'],
    ['pypi', 'downloads'],
    ['bing', 'crawl'],
    ['gsc', 'totals'],
  ]) {
    assert.ok(
      plan.jobs.some((job) => job.provider === provider && job.group === group),
      provider + '/' + group,
    );
  }
  assert.ok(!plan.jobs.some((job) => job.group === 'queries'));
  const search = JSON.parse(run('channels', 'personal', '--demo', '--json'));
  assert.equal(search.demo, true);
  assert.ok(
    search.search.some(
      (item) => item.metric === 'gsc.clicks' && item.timezone === 'America/Los_Angeles',
    ),
  );
  run('demo', '--scenario', 'evidence');
  const db = join(cwd, '.pulse', 'demo-evidence.db');
  const before = await readFile(db);
  const local = JSON.parse(run('mcp-config', '--db', db)).mcpServers['riscontro'];
  assert.deepEqual(local.args.slice(1), ['mcp', '--db', db]);
  await session(local.command, local.args);
  const channel = JSON.parse(run('channels', 'bronto-ui', '--db', db, '--json'));
  assert.ok(channel.distribution.some((item) => item.metric === 'npm.downloads'));
  assert.ok(
    channel.repository.some((item) => item.metric === 'github.stars' && item.kind === 'snapshot'),
  );
  const readOnly = JSON.parse(
    run(
      'release-review',
      'bronto-ui',
      '--date',
      report.releaseDate,
      '--db',
      db,
      '--metric',
      'github.views',
      '--json',
    ),
  );
  assert.equal(readOnly.comparisons.items[0].absoluteChange, 99);
  for (const args of [
    ['--demo', '--db', db],
    ['--demo', '--days', '91'],
    ['--demo', '--date', '2026-02-29'],
    ['bronto-ui', '--db', db],
    ['--date', report.releaseDate, '--db', db],
  ]) {
    const invalid = spawnSync(bin, ['release-review', ...args], {
      cwd,
      env,
      encoding: 'utf8',
      timeout: 10000,
    });
    assert.equal(invalid.status, 1);
    assert.equal(invalid.stdout, '');
  }
  assert.deepEqual(await readFile(db), before);
  console.log(
    'Verified eight installed MCP tools, synthetic stdio startup, configuration and evidence readback.',
  );
}
