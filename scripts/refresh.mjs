#!/usr/bin/env node
/**
 * 拉取启用站点的实时状态，写入 data/live.json。
 */
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadCatalog, readJson } from './lib/catalog.mjs';
import { fetchJson, probeUrl } from './lib/newapi.mjs';
import { probeSite } from './lib/panels.mjs';
import { mergeSnapshot } from './lib/merge.mjs';
import { activeSites } from './lib/archived.mjs';
import { signupProbeUrl } from './lib/signup.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIVE = path.join(ROOT, 'data', 'live.json');

const { sites: allSites } = await loadCatalog(ROOT);
const sites = activeSites(allSites);
const previous = await readJson(LIVE, null);

const snapshots = await Promise.all(
  sites.map(async (site) => {
    const [snap, signup] = await Promise.all([probeSite(site), probeUrl(signupProbeUrl(site))]);
    const mirrors = await Promise.all(
      (site.mirrors ?? []).map(async (m) => ({
        homeUrl: m.homeUrl,
        online: (await fetchJson(`${m.homeUrl.replace(/\/$/, '')}/api/status`)).ok,
      })),
    );
    return { ...snap, signup: { ...signup, url: signupProbeUrl(site) }, mirrors };
  }),
);

const merged = snapshots.map((fresh) => mergeSnapshot(fresh, previous?.sites?.find((s) => s.id === fresh.id)));

const out = {
  generatedAt: new Date().toISOString(),
  sites: merged,
};

await writeFile(LIVE, `${JSON.stringify(out, null, 2)}\n`, 'utf8');

for (const s of merged) {
  const bonus = s.inviteeBonusUsd ? `邀请 $${s.inviteeBonusUsd}` : '额度未公开';
  const signup = s.signup ? `入口 HTTP ${s.signup.status}` : '入口未检查';
  const stale = s.dataStale ? `  ⚠ 沿用旧数据(${s.staleFields.length}字段)` : '';
  console.log(
    `${s.online ? (s.probeBlocked ? 'WAF ' : 'OK  ') : 'DOWN'} ${s.id.padEnd(13)} ${String(s.systemName ?? '-').padEnd(14)} ${bonus.padEnd(12)} 模型 ${String(s.models.length).padStart(2)} 项  ${signup}${stale}`,
  );
}
console.log(`\n已写入 ${path.relative(ROOT, LIVE)}`);
