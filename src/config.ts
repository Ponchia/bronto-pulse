import * as z from 'zod/mini';
import { groups, isCurrentOnly } from './collectors/context.js';
import { PulseError } from './errors.js';
import { day, addDays } from './time.js';
import {
  PRIVATE_ADMISSION_SETTING,
  isInstanceHostname,
  isInstancePort,
} from './selfhost/policy.js';
z.config(z.locales.en());
const id = z.string().check(z.regex(/^[a-z][a-z0-9_-]{0,63}$/));
const envName = z.string().check(z.regex(/^[A-Z][A-Z0-9_]{0,127}$/));
const date = z.string().check(
  z.refine((v) => {
    try {
      day(v);
      return true;
    } catch {
      return false;
    }
  }, 'Invalid date'),
);
const hash = z.string().check(z.regex(/^[a-f0-9]{32}$/i));
const host = z.string().check(z.regex(/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/));
// A self-hosted analytics instance (ADR 0004). The hostname serves TLS and
// Host only; the destination address is a separate deployment setting named
// by addressEnv. There is no URL, path or scheme field by design.
const instanceHost = z
  .string()
  .check(
    z.regex(
      /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/,
    ),
  );
const selfHosted = z.strictObject({
  instance: id,
  hostname: instanceHost,
  port: z._default(z.int().check(z.gte(443), z.lte(65535)), 443),
  addressEnv: envName,
});
const connection = z.strictObject({
  id,
  provider: z.enum(['github', 'cloudflare', 'gsc', 'plausible', 'umami', 'matomo', 'bing']),
  selfHosted: z.optional(selfHosted),
  tokenEnv: z.optional(envName),
  apiKeyEnv: z.optional(envName),
  clientIdEnv: z.optional(envName),
  clientSecretEnv: z.optional(envName),
  refreshTokenEnv: z.optional(envName),
  serviceAccountJsonEnv: z.optional(envName),
  appIdEnv: z.optional(envName),
  privateKeyEnv: z.optional(envName),
  installationIdEnv: z.optional(envName),
});
const common = {
  id,
  label: z.optional(z.string().check(z.minLength(1), z.maxLength(120))),
  connection: z.optional(id),
  enabled: z._default(z.boolean(), true),
  refreshHours: z.optional(z.int().check(z.gte(1), z.lte(720))),
  // Due-time only: a per-group minimum gap that overrides refreshHours.
  refreshHoursByGroup: z.optional(z.record(id, z.int().check(z.gte(1), z.lte(720)))),
  // Opt-in implicit sync windows; explicit date ranges and history remain unchanged.
  lookbackDaysByGroup: z.optional(z.record(id, z.int().check(z.gte(1), z.lte(366)))),
};
// Older dates a history schedule may collect, one bounded chunk per invocation.
// Only daily sources whose provider serves past dates on request accept it.
const history = z.optional(
  z.strictObject({
    from: date,
    chunkDays: z._default(z.int().check(z.gte(1), z.lte(366)), 7),
  }),
);
const siteDomain = z
  .string()
  .check(z.maxLength(253), z.regex(/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/));
const analyticsZone = z.string().check(
  z.maxLength(64),
  z.refine((value) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, 'Invalid IANA timezone'),
);
const publicSiteUrl = z.string().check(
  z.maxLength(500),
  z.refine((value) => {
    try {
      const u = new URL(value);
      return u.protocol === 'https:' && !u.username && !u.password && !u.search && !u.hash;
    } catch {
      return false;
    }
  }),
);
export const artifactPackageId = z
  .string()
  .check(z.regex(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/));
export const pypiName = z.string().check(z.maxLength(128), z.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/));
export const dockerRepository = z
  .string()
  .check(z.maxLength(255), z.regex(/^[a-z0-9]+(?:[._-][a-z0-9]+)*\/[a-z0-9]+(?:[._-][a-z0-9]+)*$/));
const resource = z.discriminatedUnion('provider', [
  z.strictObject({
    ...common,
    provider: z.literal('github'),
    repository: z.string().check(z.regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/)),
    repositoryId: z.optional(z.int().check(z.gt(0))),
    helmChart: z.optional(
      z.string().check(z.maxLength(100), z.regex(/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/)),
    ),
    groups: z._default(
      z
        .array(z.enum(['repository', 'views', 'clones', 'referrers', 'paths', 'releases']))
        .check(z.minLength(1)),
      ['repository', 'views', 'clones', 'referrers', 'paths', 'releases'],
    ),
  }),
  z.strictObject({
    ...common,
    provider: z.literal('npm'),
    package: z.string().check(z.maxLength(214), z.regex(/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/)),
    collectVersions: z.optional(z.boolean()),
    history,
  }),
  z.strictObject({
    ...common,
    provider: z.literal('artifacthub'),
    packageId: artifactPackageId,
    groups: z._default(z.array(z.enum(['views', 'stars'])).check(z.minLength(1), z.maxLength(2)), [
      'views',
      'stars',
    ]),
  }),
  z.strictObject({ ...common, provider: z.literal('dockerhub'), repository: dockerRepository }),
  z.strictObject({
    ...common,
    provider: z.literal('pypi'),
    package: pypiName,
    refreshHours: z._default(z.int().check(z.gte(24), z.lte(720)), 24),
  }),
  z.strictObject({
    ...common,
    provider: z.literal('cloudflare'),
    accountId: hash,
    siteTag: hash,
    hostname: z.optional(host),
    groups: z._default(
      z
        .array(z.enum(['totals', 'pages', 'referrers', 'performance', 'vitals']))
        .check(z.minLength(1)),
      ['totals', 'pages'],
    ),
    durationUnit: z._default(z.enum(['microseconds', 'milliseconds']), 'microseconds'),
  }),
  z.strictObject({
    ...common,
    provider: z.literal('gsc'),
    siteUrl: z.string().check(
      z.maxLength(500),
      z.refine((s) => {
        if (s.startsWith('sc-domain:')) return /^[a-z0-9.-]+$/.test(s.slice(10));
        try {
          const u = new URL(s);
          return u.protocol === 'https:' && !u.username && !u.password && !u.search && !u.hash;
        } catch {
          return false;
        }
      }),
    ),
    searchType: z._default(
      z.enum(['web', 'image', 'video', 'news', 'discover', 'googleNews']),
      'web',
    ),
    // Omission preserves the established overall identity and observations.
    searchScope: z.optional(z.enum(['overall', 'generativeAi'])),
    collectPages: z._default(z.boolean(), true),
    collectQueries: z._default(z.boolean(), false),
    // Opt-in recent-date corrections, one source day per separate invocation.
    reconcileDaysByGroup: z.optional(z.record(id, z.int().check(z.gte(1), z.lte(366)))),
    history,
  }),
  z.strictObject({
    ...common,
    provider: z.literal('plausible'),
    siteId: siteDomain,
    // Query buckets use the site's reporting timezone; never assume UTC.
    timezone: analyticsZone,
    // Names the self-hosted instance this site lives on; absent means hosted.
    instance: z.optional(id),
  }),
  z.strictObject({
    ...common,
    provider: z.literal('umami'),
    websiteId: z.string().check(z.maxLength(128), z.regex(/^[A-Za-z0-9_-]+$/)),
    instance: z.optional(id),
  }),
  z.strictObject({
    ...common,
    provider: z.literal('matomo'),
    pathPrefix: z.optional(z.string().check(z.maxLength(500), z.regex(/^\/(?!\/)[^?#]*$/))),
    siteId: z.int().check(z.gt(0)),
    hostname: siteDomain,
    timezone: analyticsZone,
    instance: id,
    groups: z._default(
      z.array(z.enum(['traffic', 'pages', 'referrers', 'events'])).check(z.minLength(1)),
      ['traffic', 'pages'],
    ),
    eventNames: z._default(
      z.array(z.string().check(z.regex(/^[a-z][a-z0-9_]{0,63}$/))).check(z.maxLength(32)),
      [],
    ),
    pagePaths: z._default(
      z
        .array(z.string().check(z.maxLength(500), z.regex(/^\/(?!\/)[^?#]*$/)))
        .check(z.maxLength(2000)),
      [],
    ),
  }),
  z.strictObject({
    ...common,
    provider: z.literal('bing'),
    siteUrl: publicSiteUrl,
    timezone: analyticsZone,
    collectPages: z._default(z.boolean(), true),
    collectQueries: z._default(z.boolean(), false),
    collectCrawlStats: z._default(z.boolean(), false),
  }),
  z.strictObject({
    ...common,
    provider: z.literal('sense6'),
    accountId: hash,
    databaseId: z.uuid(),
    history,
  }),
]);
const scope = z.strictObject({
  hostname: z.optional(host),
  pathPrefix: z.optional(z.string().check(z.maxLength(500), z.regex(/^\/[^?#]*$/))),
});
const binding = z.strictObject({
  resource: id,
  scope: z.optional(scope),
  effectiveFrom: z.optional(date),
  effectiveTo: z.optional(date),
  allowShared: z._default(z.boolean(), false),
});
// Explicit operator assertions about website identity are kept separate
// from provider-native analytics, and do not create combined visitor counts.
const websiteHost = z
  .string()
  .check(
    z.maxLength(253),
    z.regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/),
  );
const connectionDeclaration = z.strictObject({
  status: z.enum(['pending', 'connected', 'blocked', 'excluded']),
  resource: z.optional(id),
  note: z.optional(z.string().check(z.minLength(1), z.maxLength(500))),
  checkedAt: z.optional(date),
  property: z.optional(z.string().check(z.maxLength(500))),
});
const partyDeclaration = z.strictObject({
  status: z.enum(['pending', 'confirmed']),
  label: z.optional(z.string().check(z.minLength(1), z.maxLength(160))),
  country: z.optional(z.string().check(z.regex(/^[A-Z]{2}$/))),
});
const websiteRegistration = z.strictObject({
  label: z.string().check(z.minLength(1), z.maxLength(120)),
  publication: z.enum(['public', 'draft', 'redirect', 'retired']),
  effectiveFrom: date,
  indexing: z.enum(['intended', 'excluded', 'redirect']),
  owner: partyDeclaration,
  controller: partyDeclaration,
  repository: z.optional(z.string().check(z.regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/))),
  languages: z.optional(
    z.array(z.string().check(z.regex(/^[a-z]{2}(?:-[A-Z]{2})?$/))).check(z.maxLength(24)),
  ),
  google: connectionDeclaration,
  bing: connectionDeclaration,
  audience: connectionDeclaration,
  excludedRegions: z.optional(
    z.array(z.string().check(z.regex(/^[A-Z]{2,3}$/))).check(z.maxLength(100)),
  ),
  redirectTo: z.optional(publicSiteUrl),
});
const websitePolicy = z.strictObject({
  id,
  hostname: websiteHost,
  pathPrefix: z.optional(z.string().check(z.maxLength(500), z.regex(/^\/[^?#]*$/))),
  sources: z._default(z.array(id).check(z.maxLength(12)), []),
  registration: z.optional(websiteRegistration),
  pageviewsAuthority: z.optional(
    z
      .array(
        z.strictObject({
          resource: id,
          effectiveFrom: date,
        }),
      )
      .check(z.minLength(1), z.maxLength(32)),
  ),
});
export const configSchema = z.strictObject({
  version: z.literal(1),
  name: z._default(z.string().check(z.maxLength(120)), 'Project portfolio'),
  demo: z._default(z.boolean(), false),
  connections: z._default(z.array(connection), []),
  resources: z.array(resource).check(z.minLength(1), z.maxLength(500)),
  projects: z
    .array(
      z.strictObject({
        id,
        label: z.string().check(z.minLength(1), z.maxLength(120)),
        description: z._default(z.string().check(z.maxLength(500)), ''),
        resources: z.array(binding).check(z.maxLength(50)),
        websites: z.optional(z.array(websitePolicy).check(z.maxLength(24))),
      }),
    )
    .check(z.minLength(1), z.maxLength(200)),
  settings: z._default(
    z.strictObject({
      lookbackDays: z._default(z.int().check(z.gte(1), z.lte(366)), 14),
      maxRows: z._default(z.int().check(z.gte(10), z.lte(50000)), 5000),
      requestTimeoutMs: z._default(z.int().check(z.gte(100), z.lte(60000)), 20000),
      staleAfterHours: z._default(z.number().check(z.gte(1), z.lte(720)), 48),
    }),
    { lookbackDays: 14, maxRows: 5000, requestTimeoutMs: 20000, staleAfterHours: 48 },
  ),
});
export type Config = z.infer<typeof configSchema>;
export type Resource = Config['resources'][number];
export type Connection = Config['connections'][number];
export type Project = Config['projects'][number];
export type Binding = Project['resources'][number];
export type WebsitePolicy = NonNullable<Project['websites']>[number];
export type Provider = Resource['provider'];
/** Linear trimming also protects direct library callers outside config size limits. */
function stripTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value.charCodeAt(end - 1) === 47) end--;
  return value.slice(0, end);
}
export function pathMatches(path: string, prefix: string): boolean {
  const normalized = prefix === '/' ? '/' : stripTrailingSlashes(prefix);
  return normalized === '/' || path === normalized || path.startsWith(normalized + '/');
}
function scopesOverlap(a: Binding, b: Binding): boolean {
  if (
    (a.effectiveTo && b.effectiveFrom && a.effectiveTo < b.effectiveFrom) ||
    (b.effectiveTo && a.effectiveFrom && b.effectiveTo < a.effectiveFrom)
  )
    return false;
  if (a.scope?.hostname && b.scope?.hostname && a.scope.hostname !== b.scope.hostname) return false;
  const ap = a.scope?.pathPrefix ?? '/',
    bp = b.scope?.pathPrefix ?? '/';
  return pathMatches(ap, bp) || pathMatches(bp, ap);
}
export function parseConfig(input: unknown): Config {
  const result = configSchema.safeParse(input);
  if (!result.success)
    throw new PulseError(
      'CONFIG',
      'Invalid project configuration: ' +
        result.error.issues
          .map((e) => `${e.path.join('.')}: ${e.message}`)
          .slice(0, 5)
          .join('; '),
    );
  const c = result.data;
  for (const conn of c.connections) {
    if (['plausible', 'umami', 'matomo'].includes(conn.provider) && !conn.tokenEnv)
      throw new PulseError(
        'AUTH',
        'Website provider credentials require a token environment variable.',
      );
    if (conn.apiKeyEnv && conn.provider !== 'bing')
      throw new PulseError('CONFIG', 'API-key authentication is only supported for Bing.');
    if (
      conn.apiKeyEnv &&
      (conn.tokenEnv || conn.clientIdEnv || conn.clientSecretEnv || conn.refreshTokenEnv)
    )
      throw new PulseError('CONFIG', 'Choose one Bing API-key or OAuth authentication method.');
    if (conn.provider === 'matomo' && !conn.selfHosted)
      throw new PulseError('CONFIG', 'Matomo requires an explicitly pinned instance.');
    if (conn.serviceAccountJsonEnv && conn.provider !== 'gsc')
      throw new PulseError('CONFIG', 'Service-account JSON authentication requires GSC.');
    if (conn.selfHosted) {
      if (!['plausible', 'umami', 'matomo'].includes(conn.provider))
        throw new PulseError(
          'CONFIG',
          'Only audience-provider connections may declare a self-hosted instance.',
        );
      if (!isInstanceHostname(conn.selfHosted.hostname) || !isInstancePort(conn.selfHosted.port))
        throw new PulseError(
          'CONFIG',
          'Self-hosted instance needs an exact lower-case hostname and port 443 or an unprivileged port.',
        );
      if (
        conn.selfHosted.addressEnv === conn.tokenEnv ||
        conn.selfHosted.addressEnv === PRIVATE_ADMISSION_SETTING
      )
        throw new PulseError(
          'CONFIG',
          'The pinned address needs its own deployment setting, separate from the credential.',
        );
    }
    if (
      conn.serviceAccountJsonEnv &&
      (conn.clientIdEnv || conn.clientSecretEnv || conn.refreshTokenEnv)
    )
      throw new PulseError(
        'CONFIG',
        'Choose service-account JSON or refresh OAuth for a GSC connection.',
      );
  }
  for (const list of [c.connections, c.resources, c.projects]) {
    const ids = list.map((x) => x.id);
    if (new Set(ids).size !== ids.length)
      throw new PulseError('CONFIG', 'Duplicate identifier in configuration.');
  }
  // One label names one installation; one installation carries one label.
  const instances = c.connections.flatMap((x) => (x.selfHosted ? [x.selfHosted] : []));
  for (const [index, one] of instances.entries())
    for (const other of instances.slice(index + 1)) {
      const sameLabel = one.instance === other.instance,
        sameOrigin = one.hostname === other.hostname && one.port === other.port;
      if (sameLabel !== sameOrigin || (sameLabel && one.addressEnv !== other.addressEnv))
        throw new PulseError(
          'CONFIG',
          'A self-hosted instance label must map to exactly one hostname, port and address setting.',
        );
    }
  for (const r of c.resources) {
    if (r.provider === 'github' && r.helmChart && !r.groups.includes('releases'))
      throw new PulseError('CONFIG', 'A Helm chart requires GitHub release assets.');
    if (r.provider === 'pypi' && (r.refreshHoursByGroup?.downloads ?? 24) < 24)
      throw new PulseError(
        'CONFIG',
        'PyPI Stats updates daily. Use at least 24 hours between scheduled reads.',
      );
    if (r.provider === 'gsc' && r.searchScope === 'generativeAi') {
      if (!['web', 'discover'].includes(r.searchType))
        throw new PulseError('CONFIG', 'Generative AI scope requires web or discover search.');
      if (r.collectQueries)
        throw new PulseError('CONFIG', 'Generative AI scope does not support query collection.');
    }
    if (['npm', 'artifacthub', 'pypi', 'dockerhub'].includes(r.provider) && r.connection)
      throw new PulseError(
        'CONFIG',
        'Public package sources must not receive private credentials.',
      );
    if (['plausible', 'umami', 'matomo', 'bing'].includes(r.provider) && !r.connection)
      throw new PulseError(
        'AUTH',
        'Website analytics sources require a selected token connection.',
      );
    if (r.connection) {
      const conn = c.connections.find((x) => x.id === r.connection);
      if (!conn || conn.provider !== (r.provider === 'sense6' ? 'cloudflare' : r.provider))
        throw new PulseError(
          'CONFIG',
          'Resource connection is absent or belongs to another provider.',
        );
      // The site names its instance and the connection names its own. Both
      // must agree, so repointing either one alone is a configuration error.
      if (
        (r.provider === 'plausible' || r.provider === 'umami' || r.provider === 'matomo') &&
        r.instance !== conn.selfHosted?.instance
      )
        throw new PulseError(
          'CONFIG',
          'A website source and its connection must name the same self-hosted instance, or neither.',
        );
    }
    if (
      r.provider === 'gsc' &&
      Object.keys(r.reconcileDaysByGroup ?? {}).some((name) => !groups(r).includes(name))
    )
      throw new PulseError(
        'CONFIG',
        'Reconciliation horizons must name collected Search Console groups.',
      );
    if (
      r.provider === 'matomo' &&
      (new Set(r.eventNames).size !== r.eventNames.length ||
        (r.groups.includes('events') && !r.eventNames.length))
    )
      throw new PulseError(
        'CONFIG',
        'Matomo event reporting requires a distinct explicit event-name allowlist.',
      );
    if (
      r.provider === 'matomo' &&
      r.pathPrefix &&
      r.pagePaths.some((path) => !pathMatches(path, r.pathPrefix!))
    )
      throw new PulseError(
        'CONFIG',
        'Matomo public paths must remain inside the declared site path boundary.',
      );
    if (
      r.provider === 'matomo' &&
      (new Set(r.pagePaths).size !== r.pagePaths.length ||
        (r.groups.includes('pages') && !r.pagePaths.length))
    )
      throw new PulseError(
        'CONFIG',
        'Matomo page reports require a distinct public-page path allowlist.',
      );
    if ('groups' in r && new Set(r.groups).size !== r.groups.length)
      throw new PulseError('CONFIG', 'Duplicate collection group.');
    // A misspelt or uncollected group would otherwise be silently ignored.
    if (Object.keys(r.refreshHoursByGroup ?? {}).some((name) => !groups(r).includes(name)))
      throw new PulseError(
        'CONFIG',
        'Per-group refresh intervals must name groups this resource collects.',
      );
    if (
      Object.keys(r.lookbackDaysByGroup ?? {}).some(
        (name) => !groups(r).includes(name) || isCurrentOnly(r, name),
      )
    )
      throw new PulseError(
        'CONFIG',
        'Per-group lookback days must name a collected daily dataset.',
      );
  }
  const bindings: { project: string; b: Binding }[] = [];
  for (const p of c.projects) {
    if (!p.resources.length && !p.websites?.length)
      throw new PulseError('CONFIG', 'A project requires a source or a registered website.');
    const siteIds = new Set<string>();
    const siteHostnames = new Set<string>();
    const assignedSources = new Set<string>();
    for (const website of p.websites ?? []) {
      if (
        siteIds.has(website.id) ||
        siteHostnames.has(website.hostname + (website.pathPrefix ?? ''))
      )
        throw new PulseError(
          'CONFIG',
          'Website IDs and hostnames must be distinct within each project.',
        );
      siteIds.add(website.id);
      siteHostnames.add(website.hostname + (website.pathPrefix ?? ''));
      if (!website.sources.length && !website.registration)
        throw new PulseError(
          'CONFIG',
          'An uninstrumented website requires an explicit registration.',
        );
      if (website.pathPrefix && website.pageviewsAuthority?.length)
        throw new PulseError(
          'CONFIG',
          'A path-scoped website cannot declare whole-site authority.',
        );
      if (website.registration) {
        const registration = website.registration;
        for (const party of [registration.owner, registration.controller])
          if (party.status === 'confirmed' && !party.label)
            throw new PulseError(
              'CONFIG',
              'Confirmed website responsibility requires a named party.',
            );
        if (registration.publication === 'redirect' && !registration.redirectTo)
          throw new PulseError('CONFIG', 'A redirect registration requires its target URL.');
        for (const [provider, declaration] of [
          ['gsc', registration.google],
          ['bing', registration.bing],
        ] as const) {
          if (declaration.property) {
            const property = declaration.property;
            const domain =
              provider === 'gsc' && property.startsWith('sc-domain:')
                ? property.slice(10)
                : undefined;
            try {
              if (domain) {
                if (website.hostname !== domain && !website.hostname.endsWith('.' + domain))
                  throw new Error();
              } else {
                const url = new URL(property);
                if (
                  url.protocol !== 'https:' ||
                  url.username ||
                  url.password ||
                  url.search ||
                  url.hash ||
                  url.hostname !== website.hostname ||
                  (website.pathPrefix && !pathMatches(website.pathPrefix, url.pathname))
                )
                  throw new Error();
              }
            } catch {
              throw new PulseError(
                'CONFIG',
                'Declared search property must cover its website without URL credentials or query data.',
              );
            }
          }
          if (declaration.status === 'connected' && !declaration.resource)
            throw new PulseError(
              'CONFIG',
              'A connected search declaration requires its bound resource.',
            );
          if (declaration.resource) {
            const linked = c.resources.find((r) => r.id === declaration.resource);
            if (
              !linked ||
              linked.provider !== provider ||
              !p.resources.some((b) => b.resource === linked.id)
            )
              throw new PulseError(
                'CONFIG',
                'Search declarations must name a matching project-bound source.',
              );
            if (linked.provider === 'gsc' || linked.provider === 'bing') {
              if (declaration.property && declaration.property !== linked.siteUrl)
                throw new PulseError(
                  'CONFIG',
                  'Search declaration and resource property identities disagree.',
                );
              const domain = linked.siteUrl.startsWith('sc-domain:')
                ? linked.siteUrl.slice(10)
                : undefined;
              const url = domain ? undefined : new URL(linked.siteUrl);
              const host = domain ?? url!.hostname;
              if (website.hostname !== host && !(domain && website.hostname.endsWith('.' + domain)))
                throw new PulseError(
                  'CONFIG',
                  'Search property does not cover the declared website hostname.',
                );
              const relevant = p.resources.filter((b) => b.resource === linked.id);
              if (relevant.some((b) => b.scope?.hostname && b.scope?.hostname !== website.hostname))
                throw new PulseError('CONFIG', 'Search binding and website hostname differ.');
              if (website.pathPrefix && url && !pathMatches(website.pathPrefix, url.pathname))
                throw new PulseError('CONFIG', 'Search property does not cover the website path.');
              if (
                website.pathPrefix &&
                (domain || url!.pathname === '/') &&
                relevant.some(
                  (b) =>
                    b.scope?.pathPrefix !== website.pathPrefix ||
                    b.scope?.hostname !== website.hostname,
                )
              )
                throw new PulseError(
                  'CONFIG',
                  'Shared-host search properties require an exact website path binding.',
                );
            }
          }
        }
        if (
          registration.audience.resource &&
          !website.sources.includes(registration.audience.resource)
        )
          throw new PulseError(
            'CONFIG',
            'Audience registration must name a declared website source.',
          );
        if (registration.audience.status === 'connected' && !website.sources.length)
          throw new PulseError(
            'CONFIG',
            'Connected audience measurement requires a configured source.',
          );
      }
      if (new Set(website.sources).size !== website.sources.length)
        throw new PulseError('CONFIG', 'Duplicate source within a website declaration.');
      for (const id of website.sources) {
        if (assignedSources.has(id))
          throw new PulseError(
            'CONFIG',
            'A website analytics resource cannot claim multiple website identities.',
          );
        assignedSources.add(id);
        const resource = c.resources.find((r) => r.id === id);
        if (
          !resource ||
          !['cloudflare', 'plausible', 'umami', 'matomo'].includes(resource.provider)
        )
          throw new PulseError(
            'CONFIG',
            'Website source must be a configured website analytics provider.',
          );
        const matching = p.resources.filter((b) => b.resource === id);
        if (!matching.length)
          throw new PulseError('CONFIG', 'Website sources must be bound to their parent project.');
        if (matching.some((b) => b.scope?.pathPrefix) && !website.pathPrefix)
          throw new PulseError('CONFIG', 'Whole-site authority cannot use a path-scoped source.');
        if (matching.some((b) => b.scope?.hostname && b.scope?.hostname !== website.hostname))
          throw new PulseError('CONFIG', 'Website source binding has a different hostname.');
        if (
          website.pathPrefix &&
          matching.some(
            (b) =>
              b.scope?.pathPrefix !== website.pathPrefix || b.scope?.hostname !== website.hostname,
          )
        )
          throw new PulseError(
            'CONFIG',
            'Path website sources require the same exact host/path binding.',
          );
        if (
          resource.provider === 'matomo' &&
          resource.pathPrefix &&
          (!website.pathPrefix ||
            stripTrailingSlashes(resource.pathPrefix) !== stripTrailingSlashes(website.pathPrefix))
        )
          throw new PulseError('CONFIG', 'Matomo source and website path identities disagree.');
        if (resource.provider === 'matomo' && resource.hostname !== website.hostname)
          throw new PulseError('CONFIG', 'Matomo source has a different measured hostname.');
        if (resource.provider === 'plausible' && resource.siteId !== website.hostname)
          throw new PulseError(
            'CONFIG',
            'Plausible site domain does not match the declared website identity.',
          );
        if (resource.provider === 'cloudflare' && !website.pathPrefix) {
          // A scoped Cloudflare project binding uses page attribution rather
          // than whole-site totals; it cannot establish an authoritative site
          // total even when the hostname happens to match.
          if (resource.hostname !== website.hostname || matching.some((b) => b.scope))
            throw new PulseError(
              'CONFIG',
              'Cloudflare whole-site authority requires a pinned hostname and an unscoped binding.',
            );
          if (!resource.groups.includes('totals'))
            throw new PulseError(
              'CONFIG',
              'Website authority requires Cloudflare whole-site totals.',
            );
        }
      }
      let previousStart = '';
      let previousResource = '';
      for (const selection of website.pageviewsAuthority ?? []) {
        if (!website.sources.includes(selection.resource))
          throw new PulseError('CONFIG', 'Website authority must select one declared source.');
        if (previousStart && selection.effectiveFrom <= previousStart)
          throw new PulseError(
            'CONFIG',
            'Website authority changes require increasing effective dates.',
          );
        if (previousResource === selection.resource)
          throw new PulseError(
            'CONFIG',
            'Consecutive website authority entries must represent a source change.',
          );
        previousStart = selection.effectiveFrom;
        previousResource = selection.resource;
      }
    }
    for (const b of p.resources) {
      const r = c.resources.find((x) => x.id === b.resource);
      if (!r) throw new PulseError('CONFIG', 'Project references an unknown resource.');
      if (b.scope && !['cloudflare', 'gsc', 'bing', 'matomo'].includes(r.provider))
        throw new PulseError('CONFIG', 'Page scopes require a website or search resource.');
      if (b.effectiveFrom && b.effectiveTo && b.effectiveFrom > b.effectiveTo)
        throw new PulseError('CONFIG', 'Reversed mapping effective dates.');
      for (const existing of bindings) {
        if (
          existing.b.resource === b.resource &&
          scopesOverlap(existing.b, b) &&
          !(b.allowShared && existing.b.allowShared && existing.project !== p.id)
        )
          throw new PulseError(
            'CONFIG',
            'Overlapping project mappings require explicit allowShared on both projects; duplicate mappings in one project are forbidden.',
          );
      }
      bindings.push({ project: p.id, b });
    }
  }
  return c;
}
/**
 * Durable identity of a self-hosted provider installation: its label and its
 * canonical origin. Relabelling it or moving it to another hostname or port
 * both yield another identity. The pinned address is a deployment detail
 * that TLS already authenticates, so it stays outside.
 */
function instanceIdentity(
  r: Extract<Resource, { provider: 'plausible' | 'umami' | 'matomo' }>,
  connections: readonly Connection[] | undefined,
): string {
  const declared = connections?.find((c) => c.id === r.connection)?.selfHosted;
  if (!declared || declared.instance !== r.instance)
    throw new PulseError(
      'CONFIG',
      'Self-hosted resource identity requires its declared instance connection.',
    );
  return `selfhosted:${declared.instance}@${declared.hostname}:${declared.port}`;
}
/** Identity does not include labels or auth. A stable provider ID survives a display rename. */
export function resourceIdentity(r: Resource, connections?: readonly Connection[]): string {
  switch (r.provider) {
    case 'github':
      return `github:${r.repositoryId ?? r.repository.toLowerCase()}`;
    case 'npm':
      return `npm:${r.package}`;
    case 'pypi':
      return `pypi:${r.package}`;
    case 'dockerhub':
      return `dockerhub:${r.repository}`;
    case 'artifacthub':
      return `artifacthub:${r.packageId}`;
    case 'cloudflare':
      return `cloudflare:${r.accountId}:${r.siteTag}`;
    case 'gsc':
      return `gsc:${r.siteUrl}:${r.searchType}${r.searchScope === 'generativeAi' ? ':generativeAi' : ''}`;
    // The provider instance is identity, distinct from the measured site.
    // Hosted identities are unchanged; a self-hosted one fails closed
    // without its connection rather than passing for the hosted dataset.
    case 'plausible':
      return r.instance
        ? `plausible:${instanceIdentity(r, connections)}:${r.siteId.toLowerCase()}:${r.timezone}`
        : `plausible:${r.siteId.toLowerCase()}:${r.timezone}`;
    case 'umami':
      return r.instance
        ? `umami:${instanceIdentity(r, connections)}:${r.websiteId}`
        : `umami:${r.websiteId}`;
    case 'matomo':
      return `matomo:${instanceIdentity(r, connections)}:${r.siteId}:${r.hostname}:${r.pathPrefix ?? '/'}:${r.timezone}`;
    case 'bing':
      return `bing:${r.siteUrl}:${r.timezone}`;
    case 'sense6':
      return `sense6:${r.accountId}:${r.databaseId}`;
  }
}
export function configWarnings(c: Config): string[] {
  return c.projects.flatMap((p) =>
    p.resources
      .filter((b) => b.allowShared)
      .map(() => `${p.id}: shared resources are not additive in a portfolio total.`),
  );
}

/** New search history may inherit only an already proven property/project scope. */
function provenOverallBindings(
  previous: Config,
  next: Config,
  project: Config['projects'][number],
  resourceId: string,
): Binding[] {
  const source = previous.resources.find((r) => r.id === resourceId);
  const updated = next.resources.find((r) => r.id === resourceId);
  if (source?.provider === 'bing') {
    if (updated?.provider !== 'bing' || resourceIdentity(source) !== resourceIdentity(updated))
      return [];
    const site = new URL(source.siteUrl);
    const sameProperty = (r: Resource): boolean => {
      if (r.provider !== 'gsc' || r.searchScope === 'generativeAi' || r.searchType !== 'web')
        return false;
      if (r.siteUrl.startsWith('sc-domain:'))
        return r.siteUrl.slice(10) === site.hostname && site.pathname === '/' && !site.port;
      return new URL(r.siteUrl).href === site.href;
    };
    const proven = new Set(previous.resources.filter(sameProperty).map((r) => r.id));
    return project.resources
      .filter((binding) => proven.has(binding.resource))
      .map((binding) => ({ ...binding, resource: resourceId }));
  }
  if (
    source?.provider !== 'gsc' ||
    source.searchScope !== 'generativeAi' ||
    updated?.provider !== 'gsc' ||
    updated.searchScope !== 'generativeAi' ||
    updated.siteUrl !== source.siteUrl ||
    updated.searchType !== source.searchType
  )
    return [];
  const overall = new Set(
    previous.resources
      .filter(
        (r) =>
          r.provider === 'gsc' &&
          r.searchScope !== 'generativeAi' &&
          r.siteUrl === source.siteUrl &&
          r.searchType === source.searchType,
      )
      .map((r) => r.id),
  );
  return project.resources
    .filter((binding) => overall.has(binding.resource))
    .map((binding) => ({ ...binding, resource: resourceId }));
}

/** Preserve historical project/source scopes when installing a new configuration. */
export function assertHistoricalMappings(previous: Config, next: Config, changeDate: string): void {
  day(changeDate);
  const normalize = (b: Binding) =>
    JSON.stringify({
      resource: b.resource,
      scoped: Boolean(b.scope),
      hostname: b.scope?.hostname ?? null,
      pathPrefix: (b.scope?.pathPrefix ? stripTrailingSlashes(b.scope.pathPrefix) : '') || '/',
    });
  for (const project of previous.projects) {
    const replacement = next.projects.find((p) => p.id === project.id);
    if (!replacement)
      throw new PulseError(
        'CONFLICT',
        `Project ${project.id} owns historical mappings; retain its stable ID.`,
      );
    // A newly asserted site may group existing providers, but it cannot
    // retroactively choose a source of truth for past published observations.
    for (const website of replacement.websites ?? []) {
      const existed = project.websites?.some((old) => old.id === website.id);
      if (!existed && website.pageviewsAuthority?.some((entry) => entry.effectiveFrom < changeDate))
        throw new PulseError(
          'CONFLICT',
          'New website pageview authority must begin on or after the configuration change date.',
        );
    }
    for (const website of project.websites ?? []) {
      const updated = replacement.websites?.find((item) => item.id === website.id);
      if (
        !updated ||
        updated.hostname !== website.hostname ||
        updated.pathPrefix !== website.pathPrefix
      )
        throw new PulseError(
          'CONFLICT',
          'Previously declared website identity must remain stable.',
        );
      if (website.sources.some((source) => !updated.sources.includes(source)))
        throw new PulseError(
          'CONFLICT',
          'Historical website source membership must remain available.',
        );
      const authorityAt = (item: WebsitePolicy, at: string): string | null =>
        item.pageviewsAuthority?.filter((x) => x.effectiveFrom <= at).at(-1)?.resource ?? null;
      const cuts = new Set(['0001-01-01']);
      for (const selected of [
        ...(website.pageviewsAuthority ?? []),
        ...(updated.pageviewsAuthority ?? []),
      ]) {
        if (selected.effectiveFrom < changeDate) cuts.add(selected.effectiveFrom);
      }
      if (
        [...cuts].some(
          (at) => at < changeDate && authorityAt(website, at) !== authorityAt(updated, at),
        )
      )
        throw new PulseError(
          'CONFLICT',
          'Website pageview authority must not be changed retroactively; add an effective date.',
        );
    }
    for (const resourceId of new Set(project.resources.map((b) => b.resource))) {
      const before = project.resources.filter((b) => b.resource === resourceId),
        after = replacement.resources.filter((b) => b.resource === resourceId);
      const proven = provenOverallBindings(previous, next, project, resourceId);
      const cuts = new Set(['0001-01-01']);
      for (const b of [...before, ...after, ...proven]) {
        if (b.effectiveFrom && b.effectiveFrom < changeDate) cuts.add(b.effectiveFrom);
        if (b.effectiveTo && b.effectiveTo < changeDate) cuts.add(addDays(b.effectiveTo, 1));
      }
      const active = (bindings: Binding[], date: string) =>
        bindings
          .filter(
            (b) =>
              (!b.effectiveFrom || date >= b.effectiveFrom) &&
              (!b.effectiveTo || date <= b.effectiveTo),
          )
          .map(normalize)
          .sort()
          .join('|');
      if (
        [...cuts].some((date) => {
          if (date >= changeDate) return false;
          const oldScope = active(before, date);
          const nextScope = active(after, date);
          if (oldScope === nextScope) return false;
          // Only add previously unattributed search dates whose exact project
          // scope was proven by the same property's overall source. Existing
          // attribution, gaps and different properties remain immutable.
          return oldScope !== '' || nextScope !== active(proven, date);
        })
      )
        throw new PulseError(
          'CONFLICT',
          `Historical mapping for ${project.id}/${resourceId} would change. Preserve the old binding through yesterday and add a new effective-dated segment.`,
        );
    }
  }
}
