/** 生成精简、高信息密度、对 GitHub 搜索友好的 README.md */
import { staleHours } from './newapi.mjs';
import { creditPlan, usd, firstDayLabel, breakdown, perDay, usdTotals, othersNote } from './credits.mjs';
import { signupRoute, acceptsNew } from './signup.mjs';
import { icon } from './changelog.mjs';
import { coverage } from './history.mjs';
import { activeSites, archivedSites, archivedAt, archivedReason } from './archived.mjs';
import { subscriptionPlan } from './subscription.mjs';
import { readmeLanguages } from './locales.mjs';
import { esc } from './layout.mjs';
import { communityReadme } from './community.mjs';

const shield = (s) => encodeURIComponent(String(s).replace(/-/g, '--').replace(/_/g, '__'));
const B = (label, msg, color) => `https://img.shields.io/badge/${shield(label)}-${shield(msg)}-${color}`;
const yes = (v) => (v === true ? '✅' : v === false ? '❌' : '—');
const tableText = (value) => esc(value).replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ');

const TIER_LABEL = {
  top: '⭐ 首推',
  solid: '👍 备选',
  niche: '🔧 特定场景',
};

function fmtDate(iso) {
  if (!iso) return '待首次同步';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '待首次同步';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC`;
}

function claudeModel(snap) {
  return snap?.defaults?.claude ?? '<登录后在后台查看可用模型>';
}

function openaiModel(snap) {
  return snap?.defaults?.openai ?? '<登录后在后台查看可用模型>';
}

function overviewTable(sites, liveById) {
  const hasCode = sites.some((s) => s.inviteCode);
  const rows = sites.map((s) => {
    const l = liveById.get(s.id) ?? {};
    const plan = creditPlan(s, l);
    const sub = subscriptionPlan(s);
    const route = signupRoute(l);
    const tier = TIER_LABEL[s.tier] ?? '👍 备选';
    const state = l.generatedAt || l.checkedAt ? (l.online ? (route.state === 'closed' ? '🟡 停注' : '🟢 在线') : '🔴 异常') : '⚪ 待测';
    const first = sub
      ? `**${sub.label}**`
      : plan.firstDay != null
        ? route.state === 'closed'
          ? `~~${tableText(firstDayLabel(plan))}~~`
          : `**${tableText(firstDayLabel(plan))}**`
        : plan.note ?? '站内公示';
    const daily = perDay(plan) ?? (l.checkinEnabled ? '支持签到' : l.checkinEnabled === false ? '无签到' : '—');
    const models = sub
      ? `${sub.estimates.length} 种`
      : l.models?.length
        ? l.models.length <= 4
          ? l.models.map((m) => `\`${m.name}\``).join(' · ')
          : `${l.models.length} 个可查`
        : s.modelsSummary
          ? `**${tableText(s.modelsSummary)}**`
          : '登录后查看';
    const proto =
      [s.endpoints?.anthropic && 'Anthropic', s.endpoints?.openai && 'OpenAI'].filter(Boolean).join(' + ') ||
      s.setup?.client ||
      '控制台查看';
    const threshold = s.threshold ?? '—';
    const reason = s.recommendReason ?? s.subtitle;
    const cta = route.state === 'closed' ? `[仍可访问 →](${s.signupUrl})` : `[立即注册 →](${s.signupUrl})`;
    const refInLink = (() => {
      try {
        return new URL(s.signupUrl).search !== '';
      } catch {
        return false;
      }
    })();
    const code = s.inviteCode ? ` \`${s.inviteCode}\` |` : refInLink ? ' 链接自带 |' : ' — |';

    return (
      `| **${s.name}** | ${tier} | ${state} | ${first} | ${tableText(daily)} | ${proto} | ${models} | ${tableText(threshold)} | ${tableText(reason)} | ${cta} |` +
      (hasCode ? code : '')
    );
  });

  return [
    `| 站点 | 评级 | 状态 | 首日额度 | 每日续命 | 兼容协议 | 可用模型 | 上手门槛 | 推荐理由 | 注册入口 |${hasCode ? ' 邀请码 |' : ''}`,
    `| :-- | :--: | :--: | :--: | :--: | :--: | :-- | :-- | :-- | :--: |${hasCode ? ' :--: |' : ''}`,
    ...rows,
  ].join('\n');
}

function modelTable(snap) {
  if (!snap?.models?.length) return null;
  const rows = snap.models.slice(0, 15).map((m) => {
    const fixed = m.fixedPrice != null;
    const ratio = fixed ? '按次' : (m.ratio ?? '—');
    const inp = fixed ? `**$${m.fixedPrice} / 次**` : m.inputPerMTok != null ? `$${m.inputPerMTok}` : '—';
    const out = fixed ? '—' : m.outputPerMTok != null ? `$${m.outputPerMTok}` : '—';
    return `| \`${m.name}\` | ${ratio} | ${inp} | ${out} | ${(m.protocols ?? []).join(' / ') || '—'} |`;
  });
  return [
    '| 模型 | 倍率 | 输入 / 1M | 输出 / 1M | 协议 |',
    '| :-- | :--: | :--: | :--: | :--: |',
    ...rows,
  ].join('\n');
}

const F = '```';

function accessBlock(site, claude, openai) {
  const anth = site.endpoints?.anthropic;
  const oai = site.endpoints?.openai;
  if (!anth && !oai) {
    const s = site.setup ?? {};
    const out = [];
    if (s.note) out.push(`> ${s.note}`, '');
    if (s.steps?.length) out.push(s.steps.map((t, i) => `${i + 1}. ${t}`).join('\n'));
    if (s.dashboardUrl) out.push('', `控制台入口：<${s.dashboardUrl}>`);
    return out.join('\n') || '> 登录后在后台查看接入说明。';
  }
  const blocks = [];
  if (anth) {
    blocks.push(
      `${F}bash\n# Claude Code (macOS / Linux)\nexport ANTHROPIC_BASE_URL=${anth}\nexport ANTHROPIC_AUTH_TOKEN=你的API_Key\nexport ANTHROPIC_MODEL=${claude}\nclaude\n${F}`,
      `${F}powershell\n# Claude Code (Windows PowerShell)\n$env:ANTHROPIC_BASE_URL = "${anth}"\n$env:ANTHROPIC_AUTH_TOKEN = "你的API_Key"\n$env:ANTHROPIC_MODEL = "${claude}"\nclaude\n${F}`,
    );
  }
  if (oai) {
    blocks.push(
      `${F}toml\n# Codex CLI (~/.codex/config.toml)\nmodel = "${openai}"\nmodel_provider = "${site.id}"\n\n[model_providers.${site.id}]\nname = "${site.name}"\nbase_url = "${oai}"\nenv_key = "${site.id.toUpperCase()}_API_KEY"\nwire_api = "chat"\n${F}`,
    );
  }
  return blocks.join('\n\n');
}

function siteSection(site, snap) {
  const tier = TIER_LABEL[site.tier] ?? '👍 备选';
  const statusIcon = snap?.checkedAt ? (snap.online ? '🟢' : '🔴') : '⚪';
  const p = creditPlan(site, snap);
  const cm = claudeModel(snap);
  const om = openaiModel(snap);
  const models = modelTable(snap);

  const lines = [
    `### ${statusIcon} ${site.name} · ${tier}`,
    '',
    `> **推荐理由**：${site.recommendReason ?? site.subtitle}`,
    ...(site.bestFor ? [`> **适合场景**：${site.bestFor} ｜ **门槛**：${site.threshold ?? '无特殊限制'}`] : []),
    '',
    `<a href="${site.signupUrl}"><img src="${B('立即注册', site.name, 'brightgreen?style=for-the-badge')}" alt="注册 ${site.name}"></a>`,
    '',
    ...site.highlights.map((h) => `- ${h}`),
  ];

  if (p.firstDay != null || p.note) {
    lines.push(
      '',
      `**额度**：${p.firstDay != null ? `首日 **${firstDayLabel(p)}**${breakdown(p) ? `（${breakdown(p)}）` : ''}` : p.note}${perDay(p) ? ` · 之后每天 **${perDay(p)}**` : ''}`,
    );
  }

  lines.push(
    '',
    '<details><summary><b>展开：注册要求 / 接入配置 / 避坑与实时数据</b></summary>',
    '',
    '**注册要求**',
    ...(site.register?.requirements ?? ['- 无特殊限制']).map((r) => `- ${r}`),
    '',
    '**接入配置**',
    accessBlock(site, cm, om),
  );

  if (site.caveats?.length) {
    lines.push('', '**⚠️ 注意事项**', ...site.caveats.map((c) => `- ${c}`));
  }

  if (models) {
    lines.push('', '**公开模型价格抽样**', '', models);
  } else if (site.modelsNote) {
    lines.push('', `> ${site.modelsNote}`);
  }

  if (snap?.checkedAt) {
    lines.push(
      '',
      `**实时探测**：延迟 ${snap.latencyMs ?? '—'} ms · 开放注册 ${yes(snap.registerOpen)} · 每日签到 ${yes(snap.checkinEnabled)}${
        staleHours(snap) ? `（沿用 ${fmtDate(snap.staleFrom)} 快照）` : ''
      }`,
    );
  }

  if (site.mirrors?.length) {
    lines.push('', '**备用入口**', ...site.mirrors.map((m) => `- ${m.label ?? '备用'}：${m.signupUrl}`));
  }

  lines.push('', '</details>');
  return lines.join('\n');
}

export function renderReadme({ meta, sites: allSites, live, groups = [], history }) {
  const sites = activeSites(allSites);
  const dead = archivedSites(allSites);
  const byId = new Map((live?.sites ?? []).map((s) => [s.id, s]));
  const onlineCount = sites.filter((s) => byId.get(s.id)?.online).length;
  const openSites = sites.filter((s) => acceptsNew(byId.get(s.id)));
  const plans = openSites.map((s) => creditPlan(s, byId.get(s.id)));
  const { count: usdCount, best, total, others } = usdTotals(plans);
  const extra = othersNote(others);
  const pages = (meta.pagesUrl ?? '').replace(/\/?$/, '/');
  const repoName = String(meta.repoUrl ?? '').replace(/\/+$/, '').split('/').pop();
  const events = groups.flatMap((g) => g.events).slice(0, 5);
  const cov = coverage(history ?? { samples: [] });

  const topClaude = sites.find((s) => s.id === 'agentrouter') ?? sites[0];
  const topNoAge = sites.find((s) => s.id === 'docode') ?? sites[1];
  const topHigh = sites.find((s) => s.id === 'xingchi') ?? sites[2];

  const head = [
    `<h1 align="center">${meta.title}</h1>`,
    '',
    readmeLanguages(),
    '',
    `<p align="center"><b>${meta.tagline}</b></p>`,
    '',
    '<p align="center">',
    `  <img src="${B('严选可用', `${sites.length} 站`, 'blue')}" alt="严选可用">`,
    live?.generatedAt
      ? `  <img src="${B('实测在线', `${onlineCount}/${sites.length}`, onlineCount === sites.length ? 'brightgreen' : 'orange')}" alt="实测在线">`
      : null,
    best > 0 ? `  <img src="${B('首日最高', `$${best}`, 'success')}" alt="首日最高">` : null,
    `  <img src="${B('最近测活', fmtDate(live?.generatedAt).replace(/:/g, '.'), 'informational')}" alt="最近测活">`,
    '</p>',
    '',
    `<p align="center"><a href="${pages}"><b>🌐 交互式精选导航站（推荐）</b></a> · <a href="${pages}compare/">📊 按次 vs 按量横评</a> · <a href="${pages}status/">🩺 可用性监控</a> · <a href="${pages}changelog/">🗓 变动日志</a></p>`,
    '',
    ...communityReadme(meta),
    `## 🎯 ${sites.length} 家严选 · 为什么推荐它们？（可用 · 流畅 · 不降智）`,
    '',
    '拒绝堆砌凑数与死链，严选实测**响应流畅、原生满血不降智、注册即享高额或免费额度**的优质入口：',
    '',
    topClaude ? `- **⚡ 满血主力首推 → [${topClaude.name}](${topClaude.signupUrl})**：${topClaude.recommendReason}` : null,
    topNoAge && topNoAge.id !== topClaude?.id ? `- **🎯 零门槛免老号 → [${topNoAge.name}](${topNoAge.signupUrl})**：${topNoAge.recommendReason}` : null,
    topHigh && topHigh.id !== topClaude?.id ? `- **🔥 $1000 低倍率专场 → [${topHigh.name}](${topHigh.signupUrl})**：${topHigh.recommendReason}` : null,
    '',
    '## 🚀 精选站点总览',
    '',
    overviewTable(sites, byId),
    '',
    total > 0
      ? `> ${usdCount} 个美元口径可注册站合计首日约 **$${total}** 免费额度${extra ? `（另含 ${extra}，属站内计价单位未并入美元合计）` : ''}。`
      : null,
    '',
    '## ⚡ 一键配置脚本（Claude Code / Codex）',
    '',
    `${F}bash\n# macOS / Linux（需 Node.js >= 18）\ngit clone --depth 1 ${meta.repoUrl}.git && cd ${repoName}\nbash scripts/quickstart.sh\n${F}`,
    '',
    `${F}powershell\n# Windows PowerShell\ngit clone --depth 1 ${meta.repoUrl}.git; cd ${repoName}\npowershell -ExecutionPolicy Bypass -File scripts/quickstart.ps1\n${F}`,
    '',
    '## 📚 站点详情与推荐理由',
    '',
  ];

  const body = sites.map((s) => siteSection(s, byId.get(s.id))).join('\n\n---\n\n');

  const tail = [
    dead.length
      ? [
          '---',
          '',
          '## 📦 已停用归档',
          ...dead.map((s) => `- **${s.name}**${archivedAt(s) ? `（\`${archivedAt(s)}\`）` : ''} — ${archivedReason(s)}`),
        ].join('\n')
      : null,
    '---',
    '',
    '## 🔔 自动更新与订阅',
    '',
    `GitHub Actions 每 6 小时自动探测所有站点的可用性、模型价格与开放状态${
      cov.samples ? `（已记录 ${cov.samples} 次快照，覆盖约 ${cov.days} 天）` : ''
    }。点右上角 **Watch → Custom → Releases** 或订阅 [Atom Feed](${pages}feed.xml) 可接收重要变动提醒。`,
    events.length ? `\n最近变动：\n${events.map((e) => `- \`${String(e.at ?? '').slice(0, 10)}\` ${icon(e.type)} ${e.text}`).join('\n')}` : null,
    '',
    '## 🤝 提交新站点 & 维护方式',
    '',
    `- 欢迎在 [Issues](${meta.repoUrl}/issues/new/choose) 推荐高性价比或免门槛公益站。`,
    '- 维护者只需修改 `data/referrals.json`（填入你的邀请链接）或 `data/sites.json`，运行 `npm test && npm run build` 即可同步全站。',
    '',
    '## ⚠️ 免责声明',
    '',
    '- 本导航包含站方邀请链接，额外新人奖励需通过本页邀请链接注册方可生效。',
    '- 本项目仅做信息聚合，不托管服务或代收费用；请勿将生产密钥或企业私密代码发给第三方中转站。',
    '',
    `<p align="center"><b>如果对你有帮助，欢迎点个 ⭐ Star 收藏关注！</b></p>`,
    '',
    `<sub>搜索关键词：${(meta.keywords ?? []).join(' · ')}</sub>`,
    '',
    '<!-- 本文件由 scripts/build.mjs 自动生成，请勿手改 -->',
  ];

  return [
    head.filter((l) => l !== null).join('\n'),
    body,
    tail.filter((l) => l !== null).join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n');
}
