import * as z from 'zod/mini';
import { groups } from './collectors/context.js';
import type { Config } from './config.js';
import { artifactPackageId, dockerRepository, pypiName } from './config.js';
import { PulseError } from './errors.js';

const githubGroups = ['repository', 'views', 'clones', 'referrers', 'paths', 'releases'] as const;
const cloudflareGroups = ['totals', 'pages', 'referrers', 'vitals', 'performance'] as const;
const gscGroups = ['totals', 'pages', 'queries'] as const;

function gscIdentity(siteUrl: string): string {
  if (siteUrl.startsWith('sc-domain:')) {
    const domain = siteUrl.slice('sc-domain:'.length).toLowerCase();
    if (!/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(domain) || domain.includes('..'))
      throw new PulseError('CONFIG', 'Coverage GSC property has an invalid domain identity.');
    return 'sc-domain:' + domain;
  }
  try {
    const url = new URL(siteUrl);
    if (
      url.protocol !== 'https:' ||
      !url.hostname ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.port
    )
      throw new Error('Invalid URL-prefix property');
    return url.href;
  } catch {
    throw new PulseError(
      'CONFIG',
      'Coverage GSC property must be an exact HTTPS URL-prefix or sc-domain identity.',
    );
  }
}
const inventorySchema = z.strictObject({
  version: z.literal(1),
  asOf: z.optional(z.iso.date()),
  resources: z
    .array(
      z.discriminatedUnion('provider', [
        z.strictObject({
          provider: z.literal('github'),
          repository: z
            .string()
            .check(z.maxLength(200), z.regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/)),
          groups: z._default(z.array(z.enum(githubGroups)).check(z.minLength(1), z.maxLength(6)), [
            ...githubGroups,
          ]),
        }),
        z.strictObject({
          provider: z.literal('npm'),
          package: z
            .string()
            .check(z.maxLength(214), z.regex(/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/)),
          groups: z._default(
            z.array(z.enum(['downloads', 'versions'])).check(z.minLength(1), z.maxLength(2)),
            ['downloads'],
          ),
        }),
        z.strictObject({ provider: z.literal('dockerhub'), repository: dockerRepository }),
        z.strictObject({
          provider: z.literal('artifacthub'),
          packageId: artifactPackageId,
          groups: z._default(
            z.array(z.enum(['views', 'stars'])).check(z.minLength(1), z.maxLength(2)),
            ['views', 'stars'],
          ),
        }),
        z.strictObject({ provider: z.literal('pypi'), package: pypiName }),
        z.strictObject({
          provider: z.literal('cloudflare'),
          hostname: z
            .string()
            .check(
              z.maxLength(253),
              z.regex(
                /^(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/,
              ),
            ),
          projectId: z.optional(
            z.string().check(z.maxLength(120), z.regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/)),
          ),
          pathPrefix: z.optional(z.string().check(z.maxLength(500), z.regex(/^\/[^?#]*$/))),
          groups: z._default(
            z.array(z.enum(cloudflareGroups)).check(z.minLength(1), z.maxLength(5)),
            [...cloudflareGroups],
          ),
        }),
        z.strictObject({
          provider: z.literal('bing'),
          siteUrl: z.string().check(z.maxLength(500)),
          groups: z._default(
            z.array(z.enum([...gscGroups, 'crawl'])).check(z.minLength(1), z.maxLength(4)),
            ['totals', 'pages'],
          ),
        }),
        z.strictObject({
          provider: z.literal('matomo'),
          hostname: z
            .string()
            .check(z.maxLength(253), z.regex(/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/)),
          projectId: z.optional(
            z.string().check(z.maxLength(120), z.regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/)),
          ),
          pathPrefix: z.optional(z.string().check(z.maxLength(500), z.regex(/^\/[^?#]*$/))),
          groups: z._default(
            z
              .array(z.enum(['traffic', 'pages', 'referrers', 'events']))
              .check(z.minLength(1), z.maxLength(4)),
            ['traffic', 'pages'],
          ),
        }),
        z.strictObject({
          provider: z.literal('gsc'),
          siteUrl: z.string().check(z.maxLength(500)),
          searchScope: z.optional(z.enum(['overall', 'generativeAi'])),
          groups: z.optional(z.array(z.enum(gscGroups)).check(z.minLength(1), z.maxLength(3))),
        }),
      ]),
    )
    .check(z.minLength(1), z.maxLength(500)),
});
export type CoverageInventory = z.infer<typeof inventorySchema>;
export interface CoverageEntry {
  provider:
    | 'github'
    | 'npm'
    | 'cloudflare'
    | 'gsc'
    | 'bing'
    | 'matomo'
    | 'pypi'
    | 'artifacthub'
    | 'dockerhub';
  identity: string;
  searchScope?: 'overall' | 'generativeAi';
  projectId?: string;
  pathPrefix?: string;
  state: 'missing' | 'disabled' | 'unbound' | 'partial' | 'configured';
  resourceIds: string[];
  projectIds: string[];
  requestedGroups: string[];
  enabledBoundResourceIds: string[];
  missingGroups: string[];
}
export interface CoverageAudit {
  schemaVersion: 1;
  configured: boolean;
  resources: CoverageEntry[];
  limitation: string;
}
/** Configuration coverage only. Never requests a provider, reads credentials or opens storage. */
export function auditCoverage(config: Config, input: unknown): CoverageAudit {
  const parsed = inventorySchema.safeParse(input);
  if (!parsed.success)
    throw new PulseError(
      'CONFIG',
      'Invalid coverage inventory. Expected version 1 and 1–500 supported resource identities.',
    );
  const seen = new Set<string>();
  const asOf = parsed.data.asOf;
  const resources: CoverageEntry[] = parsed.data.resources.map((expected) => {
    const identity =
      expected.provider === 'artifacthub'
        ? expected.packageId
        : expected.provider === 'github' || expected.provider === 'dockerhub'
          ? expected.repository.toLowerCase()
          : expected.provider === 'npm' || expected.provider === 'pypi'
            ? expected.package
            : expected.provider === 'cloudflare' || expected.provider === 'matomo'
              ? expected.hostname.toLowerCase()
              : gscIdentity(expected.siteUrl);
    if (
      (expected.provider === 'cloudflare' || expected.provider === 'matomo') &&
      expected.pathPrefix &&
      !expected.projectId
    )
      throw new PulseError('CONFIG', 'Path-scoped website inventory requires a projectId.');
    const ai = expected.provider === 'gsc' && expected.searchScope === 'generativeAi';
    const key =
      expected.provider +
      ':' +
      identity +
      (ai ? ':generativeAi' : '') +
      ((expected.provider === 'cloudflare' || expected.provider === 'matomo') && expected.projectId
        ? ':' + expected.projectId + ':' + (expected.pathPrefix ?? '')
        : '');
    if (seen.has(key))
      throw new PulseError('CONFIG', 'Coverage inventory contains duplicate resource identities.');
    seen.add(key);
    const requested =
      expected.provider === 'pypi'
        ? ['downloads']
        : expected.provider === 'dockerhub'
          ? ['repository']
          : (expected.groups ?? (ai ? ['totals', 'pages'] : [...gscGroups]));
    if (ai && (requested as string[]).includes('queries'))
      throw new PulseError('CONFIG', 'Google AI coverage does not include queries.');
    if (new Set(requested).size !== requested.length)
      throw new PulseError('CONFIG', 'Coverage inventory contains duplicate groups.');

    const matches = config.resources.filter((r) => {
      if (expected.provider === 'github')
        return r.provider === 'github' && r.repository.toLowerCase() === identity;
      if (expected.provider === 'npm') return r.provider === 'npm' && r.package === identity;
      if (expected.provider === 'artifacthub')
        return r.provider === 'artifacthub' && r.packageId === identity;
      if (expected.provider === 'pypi') return r.provider === 'pypi' && r.package === identity;
      if (expected.provider === 'dockerhub')
        return r.provider === 'dockerhub' && r.repository === identity;
      if (expected.provider === 'cloudflare' || expected.provider === 'matomo')
        return (
          r.provider === expected.provider &&
          (r.provider === 'cloudflare' || r.provider === 'matomo') &&
          r.hostname?.toLowerCase() === identity
        );
      // The overlapping AI subset can never satisfy an overall property expectation.
      return (
        r.provider === expected.provider &&
        (r.provider === 'gsc' || r.provider === 'bing') &&
        (r.provider !== 'gsc' || (r.searchScope === 'generativeAi') === ai) &&
        gscIdentity(r.siteUrl) === identity
      );
    });
    const active = matches.filter((r) => r.enabled);
    const normalizePrefix = (path: string) => (path === '/' ? '/' : path.replace(/\/+$/, ''));
    const isBoundAtDate = (
      binding: {
        resource: string;
        effectiveFrom?: string;
        effectiveTo?: string;
        scope?: { hostname?: string; pathPrefix?: string };
      },
      id: string,
      projectId: string,
    ) =>
      binding.resource === id &&
      (!asOf ||
        ((!binding.effectiveFrom || binding.effectiveFrom <= asOf) &&
          (!binding.effectiveTo || binding.effectiveTo >= asOf))) &&
      ((expected.provider !== 'cloudflare' && expected.provider !== 'matomo') ||
        ((!expected.projectId || expected.projectId === projectId) &&
          (!binding.scope?.hostname || binding.scope.hostname.toLowerCase() === identity) &&
          (!expected.pathPrefix ||
            normalizePrefix(binding.scope?.pathPrefix ?? '/') ===
              normalizePrefix(expected.pathPrefix))));
    const bound = active.filter((r) =>
      config.projects.some((p) => p.resources.some((b) => isBoundAtDate(b, r.id, p.id))),
    );
    const projectIds = config.projects
      .filter((p) => p.resources.some((b) => bound.some((r) => isBoundAtDate(b, r.id, p.id))))
      .map((p) => p.id)
      .sort();
    const present = new Set(bound.flatMap((r) => groups(r)));
    const missingGroups = requested.filter((g) => !present.has(g));
    const state = !matches.length
      ? 'missing'
      : !active.length
        ? 'disabled'
        : !bound.length
          ? 'unbound'
          : missingGroups.length
            ? 'partial'
            : 'configured';
    return {
      provider: expected.provider,
      identity,
      ...(expected.provider === 'gsc' && expected.searchScope
        ? { searchScope: expected.searchScope }
        : {}),
      ...((expected.provider === 'cloudflare' || expected.provider === 'matomo') &&
      expected.projectId
        ? {
            projectId: expected.projectId,
            ...(expected.pathPrefix ? { pathPrefix: expected.pathPrefix } : {}),
          }
        : {}),
      state,
      resourceIds: matches.map((r) => r.id).sort(),
      projectIds,
      requestedGroups: [...requested],
      enabledBoundResourceIds: bound.map((r) => r.id).sort(),
      missingGroups,
    };
  });
  return {
    schemaVersion: 1,
    configured: resources.every((r) => r.state === 'configured'),
    resources,
    limitation:
      'This compares an explicit inventory with configuration only. It does not prove provider access, current observations, historical date coverage or independent adoption. It changes no grants, configuration or schedules.',
  };
}
