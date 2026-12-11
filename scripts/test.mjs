#!/usr/bin/env node
/**
 * 零依赖单元测试：node scripts/test.mjs
 */
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyReferrals, extractInviteParam, auditReferrals } from './lib/referrals.mjs';
import { mergeSnapshot } from './lib/merge.mjs';
import { defaultModels, pickPreferred, staleHours, STALE_WARN_HOURS, looksFiltered, isHttpsUrl } from './lib/newapi.mjs';
import { creditPlan, usd, firstDayLabel, usdTotals } from './lib/credits.mjs';
import { probeSite } from './lib/panels.mjs';
import { diffSnapshots, majorOnly } from './lib/diff.mjs';
import { appendSample, ciBaseline, uptime, byDay, EMPTY_HISTORY } from './lib/history.mjs';
import { renderReadme } from './lib/render-readme.mjs';
import { renderHtml } from './lib/render-html.mjs';
import { renderSitePage } from './lib/render-site-page.mjs';
import { renderComparePage, renderStatusPage, renderChangelogPage, estimateTurns } from './lib/render-aux-pages.mjs';
import { validateCatalog, renderLocalizedReadme, renderLocalizedHome, renderLocalizedSite } from './lib/render-localized.mjs';
import { loadCatalog, readJson } from './lib/catalog.mjs';
import { telegramText } from './lib/telegram.mjs';
import { icon } from './lib/changelog.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✔ ${name}`);
  } catch (err) {
    console.error(`  ✘ ${name}\n    ${err.stack || err.message}`);
    process.exitCode = 1;
  }
}

const HOUR = 3_600_000;
const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString();

console.log('1. referrals：集中邀请配置、过滤与插值');
await test('extractInviteParam 支持常见邀请参数与 redirect 嵌套', () => {
  assert.equal(extractInviteParam('https://agentrouter.org/register?aff=mycode'), 'aff=mycode');
  assert.equal(extractInviteParam('https://t.me/xingchi66bot?start=inv_999'), 'start=inv_999');
  assert.equal(extractInviteParam('https://agent.teleai.com.cn/s/ZQFLRTNKD5'), 's=ZQFLRTNKD5');
  assert.equal(
    extractInviteParam('https://matrix.mzsjai.com/login?redirect=%2Fapp%2Fgrowth%3FinviteCode%3DMY_CODE'),
    'inviteCode=MY_CODE',
  );
  assert.equal(extractInviteParam('https://agentrouter.org/register'), '');
});

await test('applyReferrals 正确过滤 disabled 站点并覆盖邀请链接/邀请码', () => {
  const base = {
    meta: { title: 'Test' },
    sites: [
      { id: 'a', name: 'A', signupUrl: 'https://a.com/register', mirrors: [{ label: 'm', homeUrl: 'https://m.a.com', signupUrl: 'https://m.a.com/register' }], register: { requirements: ['注册{inviteSuffix}{inviteCodeSuffix}'] } },
      { id: 'b', name: 'B', signupUrl: 'https://b.com/register' },
    ],
  };
  const refs = {
    sites: {
      a: { enabled: true, signupUrl: 'https://a.com/register?aff=XYZ', inviteCode: 'XYZ', mirrors: ['https://m.a.com/register?aff=XYZ'] },
      b: { enabled: false },
    },
  };
  const out = applyReferrals(base, refs);
  assert.equal(out.sites.length, 1);
  assert.equal(out.sites[0].signupUrl, 'https://a.com/register?aff=XYZ');
  assert.equal(out.sites[0].inviteCode, 'XYZ');
  assert.equal(out.sites[0].mirrors[0].signupUrl, 'https://m.a.com/register?aff=XYZ');
  assert.equal(out.sites[0].register.requirements[0], '注册（填码 XYZ）');
});

await test('auditReferrals 识别未填邀请参数的站点', () => {
  const warns = auditReferrals([
    { id: 'a', name: 'A', signupUrl: 'https://a.com/register' },
    { id: 'b', name: 'B', signupUrl: 'https://b.com/register?aff=123' },
    { id: 'c', name: 'C', signupUrl: 'https://c.com', noAffiliateLink: true },
  ]);
  assert.equal(warns.length, 1);
  assert.match(warns[0], /A \(a\)/);
});

console.log('\n2. mergeSnapshot & WAF 防误报');
const OLD_GOOD = {
  id: 'agentrouter',
  checkedAt: iso(6 * HOUR),
  apiOk: true,
  pricingOk: true,
  latencyMs: 320,
  error: null,
  systemName: 'Agent Router',
  version: '1.0.0',
  registerOpen: true,
  checkinEnabled: true,
  loginMethods: ['GitHub', 'LinuxDO'],
  quotaPerUnit: 500000,
  inviteeBonusUsd: 50,
  inviterBonusUsd: 150,
  announcements: [],
  models: [
    { name: 'claude-opus-4-8', ratio: 1.5, inputPerMTok: 3, outputPerMTok: 15, protocols: ['anthropic', 'openai'] },
    { name: 'claude-opus-5', ratio: 7.5, inputPerMTok: 15, outputPerMTok: 75, protocols: ['anthropic', 'openai'] },
    { name: 'gpt-5.6-sol', ratio: 1, inputPerMTok: 2, outputPerMTok: 8, protocols: ['openai'] },
  ],
  modelsSource: 'public-api',
  signup: { status: 200, ok: true, ms: 200 },
  mirrors: [],
  defaults: { claude: 'claude-opus-5', openai: 'gpt-5.6-sol' },
  online: true,
};

const FRESH_403 = {
  id: 'agentrouter',
  checkedAt: iso(0),
  apiOk: false,
  pricingOk: false,
  latencyMs: 800,
  error: 'HTTP 403',
  systemName: null,
  version: null,
  registerOpen: null,
  checkinEnabled: null,
  loginMethods: [],
  quotaPerUnit: null,
  inviteeBonusUsd: null,
  inviterBonusUsd: null,
  announcements: [],
  models: [],
  modelsSource: 'login-required',
  defaults: { claude: null, openai: null },
  signup: { status: 403, ok: false, ms: 180 },
  mirrors: [],
};

await test('403 被拦且旧快照在 48h 内时保留数据并标记 probeBlocked', () => {
  const m = mergeSnapshot(FRESH_403, OLD_GOOD);
  assert.equal(m.online, true);
  assert.equal(m.probeBlocked, true);
  assert.equal(m.systemName, 'Agent Router');
  assert.equal(m.models.length, 3);
  assert.equal(m.modelsSource, 'cached');
  assert.equal(staleHours(m), null);
});

await test(`超过 ${STALE_WARN_HOURS}h 连续被拦后不再兜底`, () => {
  const m = mergeSnapshot(FRESH_403, { ...OLD_GOOD, checkedAt: iso(72 * HOUR) });
  assert.equal(m.online, false);
  assert.equal(m.probeBlocked, false);
  assert.equal(staleHours(m), 72);
});

await test('looksFiltered 与 isHttpsUrl 口径正确', () => {
  assert.equal(looksFiltered({ status: 403 }), true);
  assert.equal(looksFiltered({ status: 502 }), false);
  assert.equal(isHttpsUrl('https://example.com'), true);
  assert.equal(isHttpsUrl('http://example.com'), false);
});

console.log('\n3. 额度口径与单位隔离');
await test('美元站与站内刀/积分隔离统计', () => {
  const p1 = creditPlan({ name: 'AR', credits: { signup: 100, invite: 50, dailyCheckin: 25 } });
  const p2 = creditPlan({ name: 'DoCode', credits: { signup: 50, invite: 250, unit: 'site-usd' } });
  const p3 = creditPlan({ name: 'Matrix', credits: { invite: 600, unit: 'point' } });
  assert.equal(p1.firstDay, 175);
  assert.equal(firstDayLabel(p2), '300 站内刀');
  assert.equal(usd(600, false, 'point'), '600 积分');
  const totals = usdTotals([p1, p2, p3]);
  assert.equal(totals.count, 1);
  assert.equal(totals.total, 175);
  assert.equal(totals.others.length, 2);
});

console.log('\n4. 多面板适配器与历史比对');
await test('五种面板适配器均可返回完整 blankSnapshot 结构', async () => {
  const r1 = await probeSite(
    { id: 'x1', panel: 'newapi', statusApi: 'https://x.test/api/status', pricingApi: 'https://x.test/api/pricing' },
    async (url) =>
      url.includes('status')
        ? { ok: true, ms: 50, json: { data: { system_name: 'X1', register_enabled: true, quota_per_unit: 500000, quota_for_invitee: 25000000 } } }
        : { ok: true, ms: 60, json: { data: [{ model_name: 'claude-sonnet-4-5', model_ratio: 1.5, completion_ratio: 5 }] } },
  );
  assert.equal(r1.systemName, 'X1');
  assert.equal(r1.inviteeBonusUsd, 50);
  assert.equal(r1.defaults.claude, 'claude-sonnet-4-5');

  const dm = defaultModels([
    { name: 'gpt-6.2-sol', protocols: ['openai'] },
    { name: 'deepseek-v4.1-flash', protocols: ['openai', 'anthropic'] },
  ]);
  assert.equal(dm.claude, 'deepseek-v4.1-flash');
  assert.equal(dm.openai, 'gpt-6.2-sol');

  const r2 = await probeSite({ id: 'x2', panel: 'matrix', statusApi: 'https://m.test/api/health' }, async () => ({
    ok: true, ms: 40, json: { status: 'ok' },
  }));
  assert.equal(r2.apiOk, true);

  const r3 = await probeSite({ id: 'x3', panel: 'relay', statusApi: 'https://r.test/v1/models' }, async () => ({
    ok: false, status: 401, ms: 30,
  }));
  assert.equal(r3.apiOk, true);

  const r4 = await probeSite({ id: 'x4', panel: 'sub2api', statusApi: 'https://s.test/api/v1/settings/public' }, async () => ({
    ok: true, ms: 45, json: { code: 0, data: { site_name: 'Happy', registration_enabled: true, github_oauth_enabled: true } },
  }));
  assert.equal(r4.systemName, 'Happy');
  assert.ok(r4.loginMethods.includes('GitHub'));
});

await test('diffSnapshots 与 history 统计正确', () => {
  const snap1 = { generatedAt: iso(2 * HOUR), sites: [{ id: 'a', online: true, registerOpen: true, models: [] }] };
  const snap2 = { generatedAt: iso(0), sites: [{ id: 'a', online: true, registerOpen: false, models: [{ name: 'claude-sonnet-4-5' }] }] };
  const events = diffSnapshots(snap1, snap2, [{ id: 'a', name: 'SiteA' }]);
  assert.ok(majorOnly(events).some((e) => e.type === 'register_closed'));
  assert.ok(majorOnly(events).some((e) => e.type === 'models_added'));

  let h = appendSample(EMPTY_HISTORY, snap1).history;
  h = appendSample(h, snap2).history;
  assert.equal(uptime(h, 'a', 7).total, 2);
  assert.equal(byDay(h, 'a', 7).length, 7);
  assert.equal(ciBaseline(snap2, h).sites.length, 1);
});

console.log('\n5. 仓库完整性、去原作者硬编码、双语与页面渲染校验');
await test('仓库内无原项目作者硬编码残余，且配置与译文完整一致', async () => {
  const { meta, sites } = await loadCatalog(ROOT);
  assert.equal(sites.length, 7);
  assert.equal(meta.community, null);
  assert.match(meta.repoUrl, /wilson040829\/ai-coding-free-api/);

  const enCatalog = await readJson(path.join(ROOT, 'data', 'locales', 'en.json'));
  validateCatalog(enCatalog, enCatalog, sites);

  const checkFiles = [
    path.join(ROOT, 'data', 'sites.json'),
    path.join(ROOT, 'data', 'referrals.json'),
    path.join(ROOT, 'data', 'locales', 'en.json'),
    path.join(ROOT, 'scripts', 'lib', 'newapi.mjs'),
    path.join(ROOT, 'scripts', 'og-card.html'),
  ];
  for (const file of checkFiles) {
    const content = await readFile(file, 'utf8');
    assert.equal(/panxunying|1121553067|wPrVbwIKs2/i.test(content), false, `${file} 不应包含原仓库作者标识`);
  }

  const live = { generatedAt: new Date().toISOString(), sites: [OLD_GOOD] };
  const css = await readFile(path.join(ROOT, 'docs', 'assets', 'style.css'), 'utf8');
  const readme = renderReadme({ meta, sites, live, groups: [], history: EMPTY_HISTORY });
  const html = renderHtml({ meta, sites, live, css, groups: [], history: EMPTY_HISTORY });
  const siteHtml = renderSitePage({ meta, site: sites[0], snap: OLD_GOOD, live, css, history: EMPTY_HISTORY, siblings: [] });
  const compareHtml = renderComparePage({ meta, sites, live, css });
  const statusHtml = renderStatusPage({ meta, sites, live, css, history: EMPTY_HISTORY });
  const changelogHtml = renderChangelogPage({ meta, groups: [], live, css, siteIds: sites.map((s) => s.id) });
  const enReadme = renderLocalizedReadme({ meta, sites, live, catalog: enCatalog });
  const enHome = renderLocalizedHome({ meta, sites, live, css, catalog: enCatalog });
  const enSite = renderLocalizedSite({ meta, site: sites[0], snap: OLD_GOOD, live, css, catalog: enCatalog });

  for (const [label, text] of [
    ['README', readme],
    ['index.html', html],
    ['site.html', siteHtml],
    ['compare.html', compareHtml],
    ['status.html', statusHtml],
    ['changelog.html', changelogHtml],
    ['README.en.md', enReadme],
    ['en/index.html', enHome],
    ['en/site.html', enSite],
  ]) {
    assert.ok(text.length > 500, `${label} 输出过短`);
    assert.equal(/\bundefined\b/.test(text), false, `${label} 出现 undefined`);
  }

  assert.ok(html.includes('id="site-toolbar"'), '首页应包含交互式筛选工作台');
  assert.ok(html.includes('推荐理由：'), '首页卡片应包含推荐理由');
  assert.ok(html.includes('tab-group'), '首页卡片应包含多客户端配置 Tab');
  assert.equal(estimateTurns(sites[0], OLD_GOOD) !== null, true);
  assert.match(telegramText({ meta, events: [{ type: 'online', text: 'AgentRouter 恢复' }], icon }), /AgentRouter/);
});

console.log(`\n全部通过：${passed} 项单元测试`);
