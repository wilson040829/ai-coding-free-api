import { probeNewApi } from './newapi.mjs';
import { probeVibeCode } from './vibecode.mjs';
import { probeMatrix } from './matrix.mjs';
import { probeRelay } from './relay.mjs';
import { probeSub2Api } from './sub2api.mjs';

export const PANELS = {
  newapi: probeNewApi,
  vibecode: probeVibeCode,
  matrix: probeMatrix,
  relay: probeRelay,
  sub2api: probeSub2Api,
};

export const DEFAULT_PANEL = 'newapi';

export function probeSite(site, get) {
  const probe = PANELS[site.panel ?? DEFAULT_PANEL];
  if (!probe) throw new Error(`${site.id}: 未知的面板类型 ${site.panel}（可选 ${Object.keys(PANELS).join(' / ')}）`);
  return get ? probe(site, get) : probe(site);
}
