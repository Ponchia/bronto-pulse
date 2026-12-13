import type { Resource } from '../config.js';
import type { Collected } from '../model.js';
import type { CollectContext } from './context.js';
import { collectGithub } from './github.js';
import { collectNpm } from './npm.js';
import {
  collectArtifactHub,
  collectDockerHub,
  collectPyPI,
  collectVersions,
} from './distribution.js';
import { collectCloudflare } from './cloudflare.js';
import { collectGsc } from './gsc.js';
import { collectSense6 } from './sense6.js';
import { collectPlausible } from './plausible.js';
import { collectUmami } from './umami.js';
import { collectBing } from './bing.js';
import { collectMatomo } from './matomo.js';
export { groups } from './context.js';
export { probeCloudflare } from './cloudflare.js';
export function collect(r: Resource, group: string, ctx: CollectContext): Promise<Collected> {
  switch (r.provider) {
    case 'github':
      return collectGithub(r, group, ctx);
    case 'npm':
      return group === 'versions' ? collectVersions(r, ctx) : collectNpm(r, ctx);
    case 'artifacthub':
      return collectArtifactHub(r, group, ctx);
    case 'pypi':
      return collectPyPI(r, ctx);
    case 'dockerhub':
      return collectDockerHub(r, ctx);
    case 'cloudflare':
      return collectCloudflare(r, group, ctx);
    case 'gsc':
      return collectGsc(r, group, ctx);
    case 'bing':
      return collectBing(r, group, ctx);
    case 'matomo':
      return collectMatomo(r, group, ctx);
    case 'sense6':
      return collectSense6(r, ctx);
    case 'plausible':
      return collectPlausible(r, group, ctx);
    case 'umami':
      return collectUmami(r, group, ctx);
  }
}
