import { readFile, mkdir, writeFile, copyFile, rm } from 'node:fs/promises';
import { examples } from './example.mjs';
import { chart } from './figure.mjs';

const read = (file) => readFile(new URL(file, import.meta.url), 'utf8');
const pkg = JSON.parse(await read('../package.json'));
const server = JSON.parse(await read('../server.json'));
const root = pkg.homepage;
const published = JSON.parse(await read('published.json'));
const base = new URL(root).pathname;
const repo = server.repository.url;
const npm = `https://www.npmjs.com/package/${pkg.name}`;
const registry = 'https://registry.modelcontextprotocol.io/?q=riscontro';
const record =
  'https://registry.modelcontextprotocol.io/v0.1/servers/io.github.Ponchia%2Friscontro/versions/latest';
const portfolio = 'https://zeno.observer/projects/riscontro/';
const release = `${pkg.name}@${published.version}`;
const bin = `npx -y ${release}`;
const demo = bin + ' demo --scenario evidence --serve';
const mcp = JSON.stringify(
  { mcpServers: { riscontro: { command: 'npx', args: ['-y', release, 'mcp', '--demo'] } } },
  null,
  2,
);
const out = new URL('../artifacts/riscontro/', import.meta.url);
const reports = await examples();
const esc = (s) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const arrow = '<span aria-hidden="true">↗</span>';
const code = (s) =>
  `<div class="snippet"><button type="button" class="copy" aria-live="polite" hidden>Copy</button><pre><code>${esc(s)}</code></pre></div>`;
const nav = [
  ['', 'Overview'],
  ['cli/', 'CLI'],
  ['mcp/', 'MCP server'],
  ['release-review/', 'Release review'],
];
const logo = `<a class="brand" href="${base}"><img width="34" height="34" src="${base}mark.svg" alt="">Riscontro</a>`;
const guide = (topic, title, intro, body) =>
  `<article class="guide"><a class="back" href="${base}">← Overview</a><p class="eyebrow">${topic}</p><h1>${title}</h1><p class="lede">${intro}</p>${body}</article>`;
const home = `<section class="hero">
  <div class="intro">
  <a class="eyebrow version" href="${npm}"><b></b> Open source <span> / </span> v${published.version}</a>
  <h1>What changed <br><em>after you shipped?</em></h1>
  <p class="lede">Riscontro is a local analytics tool for maintainers. Compare GitHub views, npm downloads and website traffic around a release. Trace each change back to the days behind it.</p>
  <div class="actions"><a class="button" href="${base}cli/">Run the demo <span aria-hidden="true">→</span></a><a href="${base}mcp/">Set up MCP <span aria-hidden="true">↗</span></a></div>
  <p class="meta">Node.js 24.15+ <span>·</span> SQLite <span>·</span> MIT license</p>
  </div>
  ${chart(reports)}
</section>
<section class="reading">
  <div><p class="eyebrow">Reading the example</p><h2>One release.<br>Two different counts.</h2></div>
  <div><p>In this synthetic project, GitHub views rose from <strong>167 to 266</strong> in the week after a release. npm downloads climbed from <strong>1,483 to 2,155</strong>. Neither tells you how many people adopted the project.</p>
  <p>Switch to <strong>Missing days</strong> for a second project. Three dates have no observations. Riscontro leaves the change blank until the comparison is complete.</p>
  <a href="${base}release-review/">How the comparison works →</a></div>
</section>
<section class="routes"><p class="eyebrow">Use Riscontro</p><h2>Start with a question.</h2>
<a href="${base}cli/"><small>01 / CLI</small><span><strong>What can I see locally?</strong>Explore a dashboard with four sample projects.</span><span>↗</span></a>
<a href="${base}mcp/"><small>02 / MCP</small><span><strong>Can my assistant check a finding?</strong>Connect a read-only server and follow the evidence.</span><span>↗</span></a>
<a href="${base}release-review/"><small>03 / Method</small><span><strong>Are these weeks comparable?</strong>Check dates, missing days and source calendars.</span><span>↗</span></a>
<a href="${base}sources/"><small>04 / Sources</small><span><strong>Where did people find the project?</strong>Compare search results, listing views, package downloads and registry pulls.</span><span>↗</span></a>
</section>
<section class="faq"><p class="eyebrow">Questions</p>
<details open><summary>Where does the data live?</summary><p>The local CLI stores your history in SQLite. You choose which providers to connect and when to collect. The demo uses synthetic data. This public site runs without a visitor tracker.</p></details>
<details><summary>Can I use it for search and AI visibility?</summary><p>Riscontro can read configured Google Search Console and Bing Webmaster reports. Its <a href="${repo}/blob/main/docs/visibility.md">offline benchmark</a> scores answers you supply for mentions, links and citations. Search traffic, citations and visits measure different things.</p></details>
<details><summary>Is this the project formerly called Bronto Pulse?</summary><p>Yes. Zeno Trevisan maintains Riscontro under the MIT license. Switch to <code>@ponchia/riscontro</code> and keep your existing database and configuration. See the <a href="${base}cli/#upgrade">migration steps</a>.</p></details>
</section>`;
const cli = guide(
  'Command line',
  'Run Riscontro locally',
  'Try the dashboard with synthetic data, then set up a project of your own.',
  `
<h2>1. Open a sample dashboard</h2>
<p>Use Node.js 24.15 or newer. In an empty directory, run the pinned public beta. The first run downloads the package and creates local demo files in <code>.pulse/</code>.</p>
${code(demo)}
<p>Open the loopback address printed in the terminal and enter the one-session token there. Keep it private. Select <strong>Sense6</strong> to see why different providers report different pageview totals. Press Ctrl+C in the terminal to stop the server.</p>
<h2>2. Inspect a project from the terminal</h2>
<p>From the same directory, read the synthetic database. The example uses explicit paths so the command can’t select a production database by default.</p>
${code(bin + ' brief bronto-ui --days 28 --db .pulse/demo-evidence.db --config .pulse/demo-evidence.config.json')}
<p>Read one finding, then look for missing dates and the source calendar before interpreting a trend. <a href="${base}release-review/">See a worked comparison</a>.</p>
<h2>3. Start with a public npm package</h2>
<p>In a separate empty directory, install the CLI and create a project for Riscontro itself. The first three CLI commands work offline. Inspect <code>pulse.config.json</code> and the collection plan before proceeding.</p>
${code(`npm install --save-exact ${release}
npx riscontro init --project riscontro --package @ponchia/riscontro
npx riscontro validate
npx riscontro plan`)}
<p>When ready, fetch the package’s public download counts and read the local brief. A new package may have very little history.</p>
${code('npx riscontro sync --provider npm\nnpx riscontro brief riscontro')}
<h2 id="upgrade">Moving from Bronto Pulse</h2><p>Keep <code>.pulse/</code>, <code>pulse.config.json</code>, backups and <code>PULSE_*</code> variables. Replace the old package with <code>@ponchia/riscontro</code> and invoke <code>riscontro</code>. Keep separate analytics histories for different npm names.</p>
<p><a href="${repo}/blob/main/docs/quickstart.md">Configuration and permissions ${arrow}</a></p>`,
);
const assistant = guide(
  'Model Context Protocol',
  'Connect a read-only MCP server',
  'Start an in-memory demo over stdio. No account, API keys or existing database are needed.',
  `
<h2>Client configuration</h2>
<p>Install Node.js 24.15 or newer. In an MCP client that accepts <code>mcpServers</code>, merge this entry with your current configuration. Restart the client if needed.</p>
${code(mcp)}
<p>The first run downloads the pinned npm package. <code>mcp --demo</code> then runs locally with synthetic data. There is no public HTTP endpoint. Check the <a href="${registry}">official MCP Registry listing ${arrow}</a>.</p>
<h2>Try a question</h2>
<blockquote>Open the synthetic Bronto UI project. Find its release date. Compare seven days of GitHub views on each side, exclude release day and show the daily observations. What would you check before attributing the change to the release?</blockquote>
<p>The sample uses dates relative to startup. The <a href="${base}release-review/">worked example</a> freezes those dates so you can verify the arithmetic.</p>
<h2>Eight read-only tools</h2>
<dl>${Object.entries({
    list_projects: 'Find project identifiers and labels.',
    get_portfolio_review: 'Choose which project to investigate.',
    get_project_brief: 'Read findings and follow the linked observations.',
    get_release_review: 'Compare completed windows around a release date.',
    get_project_evidence: 'Inspect daily points and source coverage.',
    get_collection_health: 'Check stored outcomes, lag and missing inputs.',
    get_project_map: 'See the declared relationships between resources.',
    get_review_history: 'Reopen saved reviews and their frozen evidence.',
  })
    .map(([name, label]) => `<div><dt><code>${name}</code></dt><dd>${label}</dd></div>`)
    .join('')}</dl>
<h2>Connecting a real database</h2>
<p>Install Riscontro in your project and run this command with an existing database. It prints configuration with absolute paths without editing client settings.</p>
${code('npx riscontro mcp-config --db .pulse/pulse.db')}
<p>A connected assistant can read across the entire installation. Its model provider may receive results. Review the client’s data policy before sharing private history, and keep paths and provider credentials out of public configuration.</p>
<p><a href="${repo}/blob/main/docs/agent-review.md">Read the setup and privacy guide ${arrow}</a></p>`,
);
const method = guide(
  'Worked example',
  'Compare two release windows',
  'Use complete days from one source at a time. Leave out release day so a partial day cannot distort either window.',
  `
<h2>Which days count?</h2>
<p>Take a synthetic release on <strong>16 May 2026</strong>. For GitHub views, compare 9–15 May with 17–23 May in UTC. These are two seven-day windows with the same mix of weekdays. Select a metric and open Daily data to check each observation.</p>
${chart(reports)}
<h2>How much changed?</h2>
<p>GitHub views increased by 99. Divide 99 by the earlier total of 167 to get a 59.3% increase. npm downloads rose by 672, or 45.3%. Keep those results separate. A view and a download can come from the same person or from automation.</p>
<p>The <code>get_release_review</code> tool exposes the windows and evidence references. Ask <code>get_project_evidence</code> for the daily points using each reference and the matching series key.</p>
<h2>When is a comparison withheld?</h2>
<p>The missing-days example uses a different project and a comparison date of 27 May. Its first week has 134 GitHub views, but the second week is missing 29–31 May. Four observed dates cannot stand in for seven. A recorded zero would count as an observation.</p>
<p>Riscontro checks the source, scope, units, method and calendar. It withholds changes for unfinished windows or incomplete daily counts. If the earlier total is zero, the absolute change can still be useful, but a percentage change is undefined.</p>
<h2>Did the release cause the increase?</h2>
<p>These observations alone cannot tell you. Check for an announcement, referral spike or collection change on the same dates. Compare with another ordinary week before making a decision.</p>
<p><a href="${base}mcp/">Ask an assistant to check the evidence →</a></p>`,
);

const sources = guide(
  'Source guide',
  'What does a download count?',
  'A chart can appear in search, get a view on Artifact Hub, and be downloaded from GitHub. Each source answers a different question.',
  `
<h2>Trace a Helm chart</h2>
<p>Imagine a release with a chart archive, a signature and a command-line tool. A total across those files would exaggerate chart activity. Give Riscontro the exact chart name to label matching GitHub release assets, including prerelease versions. It keeps one cumulative counter per asset.</p>
<p>If a team instead pulls the chart from an OCI registry, the GitHub file counter misses that pull. Even a recorded download could come from a build pipeline. There is no reliable installation count in these signals.</p>
<h2>Follow each distribution channel</h2>
<dl>
<div><dt>GitHub</dt><dd>Compare daily views and clones, stars, notification subscribers and release files. Traffic requires repository access.</dd></div>
<div><dt>npm</dt><dd>Read daily package totals and a separate last-seven-day snapshot by version. The windows overlap, so adding them double-counts activity.</dd></div>
<div><dt>PyPI Stats</dt><dd>Inspect daily downloads excluding known mirrors. Automated downloads can still be present.</dd></div>
<div><dt>Docker Hub</dt><dd>Check repository pulls across tags and stars at the time of collection.</dd></div>
<div><dt>Artifact Hub</dt><dd>See listing views across versions and current stars for a specific package ID.</dd></div>
</dl>
<h2>Did search visibility change?</h2>
<p>Review clicks and impressions separately for Google Search Console and Bing Webmaster Tools. Google’s AI slice overlaps overall search. Bing crawl counts can help explain missing pages. A crawl, an impression and a click describe different events.</p>
<p>For website activity, connect Cloudflare, Matomo, Plausible or Umami. Match scope, timezone and quality before comparing providers. A separate Sense6 adapter reads project-specific events.</p>
<h2>Try a read-only review</h2>
<p>Use Node.js 24.15 or newer. The first run downloads the CLI. The example runs in memory with synthetic data.</p>
${published.version === '0.2.0-beta.4' ? `<p>This command uses the <a href="${repo}/releases/tag/v0.2.0-beta.5">GitHub beta.5 archive</a>. The release includes a checksum and instructions for manual verification.</p>${code('npx -y --ignore-scripts https://github.com/Ponchia/riscontro/releases/download/v0.2.0-beta.5/ponchia-riscontro-0.2.0-beta.5.tgz channels bronto-ui --demo')}` : code(bin + ' channels bronto-ui --demo')}
<p><a href="${repo}/blob/main/docs/connectors.md">Choose your sources and permissions ${arrow}</a></p>`,
);
const pages = [
  [
    '',
    'Riscontro — Local analytics for open-source projects',
    'Compare GitHub, npm and website activity around a release with a local CLI, SQLite dashboard and read-only MCP server. Explore a synthetic example.',
    home,
  ],
  [
    'sources/',
    'Helm, npm, PyPI and Docker Hub metrics — Riscontro',
    'Understand GitHub release asset downloads, Artifact Hub views, npm version counts, PyPI Stats, Docker Hub pulls and search visibility.',
    sources,
  ],
  [
    'cli/',
    'Riscontro CLI — Install and run the local analytics demo',
    'Run Riscontro with Node.js, explore a synthetic project dashboard, collect public npm downloads and migrate from Bronto Pulse.',
    cli,
  ],
  [
    'mcp/',
    'Riscontro MCP server — Local setup and read-only tools',
    'Copy a working stdio configuration, try eight read-only analytics tools with synthetic data and learn what a connected MCP client can access.',
    assistant,
  ],
  [
    'release-review/',
    'How to compare GitHub views and npm downloads after a release — Riscontro',
    'Follow a seven-day release comparison, check the daily figures and see when missing data makes a percentage change unreliable.',
    method,
  ],
];
const software = {
  '@type': 'SoftwareApplication',
  '@id': root + '#software',
  name: 'Riscontro',
  alternateName: 'Bronto Pulse',
  url: root,
  description: pages[0][2],
  softwareVersion: published.version,
  operatingSystem: 'Cross-platform',
  runtimePlatform: 'Node.js >=24.15.0',
  applicationCategory: 'DeveloperApplication',
  license: repo + '/blob/main/LICENSE',
  author: { '@id': 'https://zeno.observer/#person' },
  sameAs: [repo, npm, record],
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
};
const links = pages.map(([slug, title]) => `- [${title}](${root}${slug})`).join('\n');
function render([slug, title, description, content]) {
  const url = root + slug;
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Person',
        '@id': 'https://zeno.observer/#person',
        name: 'Zeno Trevisan',
        url: 'https://zeno.observer/',
        sameAs: ['https://github.com/Ponchia'],
      },
      { '@type': 'WebSite', '@id': root + '#website', url: root, name: 'Riscontro' },
      software,
      {
        '@type': 'WebPage',
        '@id': url + '#webpage',
        name: title,
        url,
        description,
        inLanguage: 'en',
        isPartOf: { '@id': root + '#website' },
        about: { '@id': software['@id'] },
      },
    ],
  };
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 ${slug === '' ? '<meta name="google-site-verification" content="K-8YGp9NUB6sXf1b_h5diuvu-4erVujloeH4wL1kGfg" /><meta name="msvalidate.01" content="EBC08C0B8715398795FFEDE55C8375CA">' : ''}
 <title>${esc(title)}</title><meta name="description" content="${esc(description)}"><link rel="canonical" href="${url}">
 <meta property="og:url" content="${url}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:type" content="website"><meta property="og:site_name" content="Riscontro">
 <meta property="og:image" content="${root}social.png"><meta property="og:image:alt" content="Riscontro — compare GitHub views, npm downloads and site traffic around a release."><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">
 <link rel="icon" href="${base}mark.svg"><link rel="stylesheet" href="${base}style.css"><link rel="sitemap" href="${base}sitemap.xml" type="application/xml">
 <script type="application/ld+json">${JSON.stringify(schema).replaceAll('<', '\\u003c')}</script>
 <script defer src="${base}controls.js"></script></head><body>
 <a href="#content" class="skip">Skip to content</a>
 <header class="wrap">${logo}<nav aria-label="Main">${nav.map(([path, label]) => `<a ${path === slug ? 'aria-current="page" ' : ''}href="${base}${path}">${label}</a>`).join('')}</nav><a class="source" href="${repo}">GitHub ${arrow}</a></header>
 <main id="content" class="wrap">${content}</main>
 <footer class="wrap">${logo}<span>By <a href="${portfolio}">Zeno Trevisan</a> · <a href="${repo}/blob/main/LICENSE">MIT</a></span><nav aria-label="Resources"><a href="${npm}">npm</a><a href="${registry}">MCP Registry</a><a href="${repo}/tree/main/docs">Docs</a><a href="${repo}/issues">Issues</a></nav></footer>
 </body></html>`;
}
await rm(out, { recursive: true, force: true });
for (const page of pages) {
  await mkdir(new URL(page[0], out), { recursive: true });
  await writeFile(new URL(page[0] + 'index.html', out), render(page));
}
for (const name of ['style.css', 'mark.svg', 'social.png', 'controls.js'])
  await copyFile(new URL(name, import.meta.url), new URL(name, out));
await writeFile(
  new URL('sitemap.xml', out),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages.map(([slug]) => `<url><loc>${root}${slug}</loc></url>`).join('')}</urlset>`,
);
await writeFile(
  new URL('llms.txt', out),
  `# Riscontro

> ${pages[0][2]}

## Guides
${links}

## Sources
- [GitHub](${repo})
- [npm](${npm})
- [MCP Registry](${record})
- [Maintainer](${portfolio})

The public examples use synthetic data. No visitor counts or deployment credentials are published here.
`,
);
console.log('Built five static Riscontro pages from synthetic SQLite evidence.');
