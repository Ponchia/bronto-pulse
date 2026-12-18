import assert from 'node:assert/strict';
import { readFile, readdir, lstat } from 'node:fs/promises';
import { examples } from './example.mjs';
const dir = new URL('../artifacts/riscontro/', import.meta.url);
const read = (name) => readFile(new URL(name, dir), 'utf8');
const pkg = JSON.parse(await read('../../package.json'));
const server = JSON.parse(await read('../../server.json'));
const { version } = JSON.parse(await read('../../site/published.json'));
// Source and server versions can advance before npm and the MCP Registry do.
for (const path of ['README.md', 'docs/quickstart.md', 'docs/agent-review.md']) {
  const guide = await read('../../' + path);
  const pins = [...guide.matchAll(/@ponchia\/riscontro@([\w.+-]+)/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(pins)], [version], path + ' must pin the verified npm release');
}
const root = 'https://ponchia.github.io/riscontro/';
assert.equal(pkg.homepage, root);
assert.equal(server.websiteUrl, root + 'mcp/');
const routes = ['', 'sources/', 'cli/', 'mcp/', 'release-review/'];
const canonical = routes.map((page) => root + page);
const files = routes
  .map((route) => route + 'index.html')
  .concat(['style.css', 'social.png', 'mark.svg', 'controls.js', 'llms.txt', 'sitemap.xml']);
for (const path of await readdir(dir, { recursive: true })) {
  const stat = await lstat(new URL(path, dir));
  if (!stat.isDirectory()) assert.ok(stat.isFile() && files.includes(path), path);
}
for (const path of files) assert.ok((await lstat(new URL(path, dir))).size > 0);
const png = await readFile(new URL('social.png', dir));
assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
const sitemap = await read('sitemap.xml');
assert.deepEqual(
  [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]),
  canonical,
);
const titles = new Set(),
  descriptions = new Set();
for (const slug of routes) {
  const html = await read(slug + 'index.html');
  const url = root + slug;
  assert.equal(html.match(/<h1>/g)?.length, 1);
  for (const name of ['google-site-verification', 'msvalidate.01']) {
    assert.equal(html.split(`<meta name="${name}" content="`).length - 1, slug === '' ? 1 : 0);
  }
  assert.ok(html.includes('rel="canonical" href="' + url + '"'));
  assert.ok(html.includes('property="og:url" content="' + url + '"'));
  assert.ok(html.includes('property="og:image" content="' + root + 'social.png"'));
  assert.doesNotMatch(
    html,
    /noindex|localhost|127\.0\.0\.1|api\/v1\/|https?:\/\/[^/ ]*\.brontolotto\.observer/i,
  );
  const structured = JSON.parse(
    html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1],
  )['@graph'];
  const page = structured.find((n) => n['@type'] === 'WebPage');
  const tool = structured.find((n) => n['@type'] === 'SoftwareApplication');
  assert.equal(page.url, url);
  assert.equal(page.about['@id'], root + '#software');
  assert.equal(tool['@id'], page.about['@id']);
  assert.equal(tool.softwareVersion, version);
  assert.ok(html.includes('<title>' + page.name + '</title>'));
  assert.ok(html.includes('name="description" content="' + page.description + '"'));
  titles.add(page.name);
  descriptions.add(page.description);
  for (const [, attr, link] of html.matchAll(/ (href|src)="(.*?)"/g)) {
    const target = new URL(link, url);
    if (attr === 'src') assert.equal(target.origin, new URL(root).origin);
    if (target.origin !== new URL(root).origin) continue;
    assert.ok(target.href.startsWith(root), link);
    const local = target.pathname.slice(new URL(root).pathname.length);
    assert.ok(files.includes(local) || routes.includes(local), link);
  }
  assert.ok((await read('llms.txt')).includes('(' + url + ')'));
}
assert.equal(titles.size, routes.length);
assert.equal(descriptions.size, routes.length);
const demo = await examples();
assert.deepEqual(
  demo.map((x) => [x.before.value, x.after.value, x.delta]),
  [
    [167, 266, 99],
    [1483, 2155, 672],
    [134, null, null],
  ],
);
const html = await read('mcp/index.html');
const config = JSON.parse(
  html.match(/<pre><code>(.*?)<\/code><\/pre>/s)[1].replaceAll('&quot;', '"'),
);
assert.deepEqual(config.mcpServers.riscontro, {
  command: 'npx',
  args: [
    '-y',
    pkg.name + '@' + version,
    ...server.packages[0].packageArguments.map((p) => p.value),
  ],
});
console.log(
  'Verified public files, links, canonical and social metadata, structured data, sitemap, MCP launch and release evidence.',
);
