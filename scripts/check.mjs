#!/usr/bin/env node
/**
 * 健康检查：确认每个启用站点的首页、推广邀请链接、状态接口是否可用，同时检查是否漏填邀请参数。
 */
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadCatalog } from './lib/catalog.mjs';
import { looksFiltered, probeUrl, PROJECT_URL } from './lib/newapi.mjs';
import { activeSites } from './lib/archived.mjs';
import { signupProbeUrl } from './lib/signup.mjs';
import { auditReferrals } from './lib/referrals.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { sites: allSites } = await loadCatalog(ROOT);
const sites = activeSites(allSites);

const HEALTH_UA = `ai-coding-free-api/1.0 health-check (+${PROJECT_URL})`;
const probe = async (url) => (await probeUrl(url, { ua: HEALTH_UA })) ?? { ok: false, status: 0, ms: 0, error: 'no url' };

const refWarnings = auditReferrals(sites);
if (refWarnings.length) {
  console.log('ℹ 邀请链接审计提醒：');
  for (const w of refWarnings) console.log(`  - ${w}`);
  console.log('');
}

const targets = [];
for (const s of sites) {
  targets.push({ site: s.name, kind: s.signupProbeUrl ? '公开入口' : '注册链接', url: signupProbeUrl(s), critical: true });
  targets.push({ site: s.name, kind: '站点首页', url: s.homeUrl, critical: true });
  if (s.statusApi) {
    targets.push({ site: s.name, kind: '状态接口', url: s.statusApi, critical: false, expect401: s.panel === 'relay' });
  }
  if (s.docsUrl) targets.push({ site: s.name, kind: '文档', url: s.docsUrl, critical: false });
  for (const m of s.mirrors ?? []) {
    targets.push({ site: s.name, kind: '备用注册', url: m.signupUrl, critical: false });
  }
}

const results = await Promise.all(targets.map(async (t) => ({ ...t, res: await probe(t.url) })));

let failed = 0;
let warned = 0;
let blocked = 0;
for (const r of results) {
  const needsKey = r.expect401 && r.res.status === 401;
  const alive = r.res.ok || needsKey;
  const filtered = !alive && looksFiltered(r.res);
  const mark = alive ? '✔' : filtered ? '≡' : r.critical ? '✖' : '!';
  if (!alive) {
    if (filtered) blocked += 1;
    else if (r.critical) failed += 1;
    else warned += 1;
  }
  console.log(
    `${mark} ${r.site.padEnd(13)} ${r.kind.padEnd(8)} HTTP ${String(r.res.status).padEnd(4)} ` +
      `${String(r.res.ms).padStart(5)}ms  ${r.url}${r.res.error ? `  (${r.res.error})` : ''}`,
  );
}

console.log(`\n共 ${results.length} 项：失败 ${failed}，告警 ${warned}，被拦 ${blocked}`);
if (failed) {
  console.error('\n关键链接不可用，请核对 data/sites.json 与 data/referrals.json。');
  process.exit(1);
}
