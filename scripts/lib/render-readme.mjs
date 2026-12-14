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
  const rows = sites.map((s) => {
    const l = liveById.get(s.id) ?? {};
    const plan = creditPlan(s, l);
    const sub = subscriptionPlan(s);
    const route = signupRoute(l);
    const dot = l.generatedAt || l.checkedAt ? (l.online ? (route.state === 'closed' ? '🟡' : '🟢') : '🔴') : '⚪';
    const first = sub
      ? `**${sub.label}**`
      : plan.firstDay != null
        ? route.state === 'closed'
          ? `~~${tableText(firstDayLabel(plan))}~~`
          : `**${tableText(firstDayLabel(plan))}**`
        : (s.credits?.badge ?? '登录后查看');
    const daily = perDay(plan) ?? (l.checkinEnabled ? '支持签到' : l.checkinEnabled === false ? '无签到' : '—');
    const creditCell = `${first}<br><sub>${tableText(daily)}</sub>`;

    let models = '登录后查看';
    if (sub) {
      models = `${sub.estimates.length} 种`;
    } else if (l.models?.length) {
      if (l.models.length <= 4) {
        const pairs = [];
        for (let i = 0; i < l.models.length; i += 2) {
          pairs.push(l.models.slice(i, i + 2).map((m) => `\`${m.name}\``).join(' · '));
        }
        models = pairs.join('<br>');
      } else {
        models = `${l.models.length} 个可查`;
      }
    } else if (s.modelsSummary) {
      models = `**${tableText(s.modelsSummary)}**`;
    }

    const proto =
      [s.endpoints?.anthropic && 'Anthropic', s.endpoints?.openai && 'OpenAI'].filter(Boolean).join('<br>') ||
      s.setup?.client ||
      '控制台查看';
    const threshold = s.threshold ?? '—';
    const reason = s.tableSummary ?? s.recommendReason ?? s.subtitle;
    const ctaText = route.state === 'closed' ? '仍可访问 →' : '立即直达 →';
    const cta = `[**${ctaText}**](${s.signupUrl})${s.inviteCode ? `<br><sub>福利码：\`${s.inviteCode}\`</sub>` : ''}`;

    return `| ${dot} [**${s.name}**](${s.signupUrl})<br><sub>${tableText(threshold)}</sub> | ${cta} | ${creditCell} | ${proto} | ${models} | ${tableText(reason)} |`;
  });

  return [
    '| 站点与门槛 | 直达入口 | 额度与续用 | 兼容协议 | 真实可用模型 | 核心优势（稳定性 · 不降智） |',
    '| :-- | :--: | :-- | :--: | :-- | :-- |',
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
      `${F}toml\n# Codex CLI (~/.codex/config.toml)\nmodel = "${openai}"\nmodel_provider = "${site.id}"\n\n[model_providers.${site.id}]\nname = "${site.name}"\nbase_url = "${oai}"\nenv_key = "${site.id.toUpperCase()}_API_KEY"\nwire_api = "${site.wireApi ?? 'chat'}"\n${F}`,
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
  const topNoAge = sites.find((s) => s.id === 'omniai') ?? sites[1];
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
    `<p align="center">`,
    sites
      .map((s) => {
        const p = creditPlan(s, byId.get(s.id));
        const tag = p.firstDay != null ? firstDayLabel(p) : (s.credits?.badge ?? '登录后查看');
        const codeHint = s.inviteCode ? ` · 码 ${s.inviteCode}` : '';
        return `  <a href="${s.signupUrl}"><b>👉 ${s.name} 直达（${tag}${codeHint}）</b></a>`;
      })
      .join(' ·\n'),
    '</p>',
    '',
    `<p align="center"><a href="${pages}"><b>🌐 交互式精选导航站（推荐）</b></a> · <a href="${pages}compare/">📊 按次 vs 按量横评</a> · <a href="${pages}status/">🩺 可用性监控</a> · <a href="${pages}changelog/">🗓 变动日志</a></p>`,
    '',
    ...communityReadme(meta),
    `## 🎯 ${sites.length} 家严选 · 稳定性、模型多样性与不降智实测`,
    '',
    `拒绝堆砌凑数与失效死链，严选实测**长期稳定、原生满血不降智、各有侧重优势**的 ${sites.length} 条优质路线：`,
    '',
    ...sites.map((s) => `- **${s.bestFor ?? s.name} → [${s.name}](${s.signupUrl})**：${s.recommendReason}`),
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
    `- 欢迎在 [Issues](${meta.repoUrl}/issues/new/choose) 提交稳定、高性价比或免费可用的 AI Coding 中转站。`,
    '- 维护者只需更新 `data/sites.json` 与 `data/referrals.json`，运行 `npm test && npm run build` 即可同步全站。',
    '',
    '## ⚠️ 使用说明与安全提示',
    '',
    '- 本项目仅做开源技术信息聚合与实测状态跟踪，与各平台无隶属关系；额度、模型与可用性以各站控制台实时公示为准。',
    '- 请勿将生产密钥、隐私数据或企业涉密代码发给第三方中转服务，重要生产环境请使用官方 API。',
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
