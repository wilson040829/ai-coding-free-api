/**
 * 三个辅助页：/compare/（按次 vs 按量折算横评）、/status/（可用性监控）、/changelog/（变动日志）。
 */
import { creditPlan, firstDayLabel, usdTotals } from './credits.mjs';
import { acceptsNew } from './signup.mjs';
import { esc, fmt, pageShell, breadcrumb, faqLd } from './layout.mjs';
import { uptime, byDay, coverage } from './history.mjs';
import { icon } from './changelog.mjs';
import { activeSites, isArchived } from './archived.mjs';
import { subscriptionPlan } from './subscription.mjs';

export const TURN = { input: 15_000, output: 2_000 };

const pickClaude = (snap) => {
  const ms = snap?.models ?? [];
  const claude = ms.filter((m) => /^claude/i.test(m.name));
  const pool = claude.length ? claude : ms;
  const fixed = pool.filter((m) => m.fixedPrice != null).sort((a, b) => a.fixedPrice - b.fixedPrice);
  if (fixed.length) return fixed[0];
  const tok = pool.filter((m) => m.outputPerMTok != null).sort((a, b) => a.outputPerMTok - b.outputPerMTok);
  return tok[0] ?? null;
};

export function estimateTurns(site, snap) {
  if (isArchived(site)) return null;
  const p = creditPlan(site, snap);
  if (p.unit !== 'usd' || p.firstDay == null) return null;
  const m = pickClaude(snap);
  if (!m) return null;
  const per =
    m.fixedPrice != null
      ? m.fixedPrice
      : m.inputPerMTok != null && m.outputPerMTok != null
        ? (m.inputPerMTok * TURN.input + m.outputPerMTok * TURN.output) / 1_000_000
        : null;
  if (!per) return null;
  return { model: m.name, per, turns: Math.floor(p.firstDay / per), billing: m.fixedPrice != null ? '按次' : '按量' };
}

function compareRows(sites, byId) {
  return sites.map((s) => {
    const snap = byId.get(s.id);
    const p = creditPlan(s, snap);
    const sub = subscriptionPlan(s);
    const est = estimateTurns(s, snap);
    const billing = sub
      ? `${sub.name} 月订阅`
      : est?.billing ?? (p.unit === 'point' ? '站内积分' : p.unit === 'mtok' ? '按 Token 计费' : p.resets ? '每日额度池' : '需登录后查看');
    const per = est ? `$${Math.round(est.per * 1000) / 1000} / 次` : '—';
    const turns = sub
      ? `${esc(sub.window)}：<br>${sub.estimates.map((e) => `${esc(e.model)} ${esc(e.amount)}`).join('<br>')}`
      : est
        ? `<b>${est.turns}</b> 次${p.resets ? ' / 天' : ''}`
        : p.unit === 'point'
          ? '积分未公开换算'
          : p.unit === 'mtok'
            ? '按模型消耗 Tokens'
            : '需登录后查看';
    const shut = !acceptsNew(snap);
    return `<tr${shut ? ' class="shut"' : ''}><td><a href="../sites/${esc(s.id)}/">${esc(s.name)}</a>${
      shut ? ' <span class="tag warn">停注</span>' : ''
    }</td><td>${esc(s.threshold ?? '—')}</td><td>${esc(billing)}</td><td>${
      p.firstDay != null ? `${shut ? '<s>' : ''}${esc(firstDayLabel(p))}${shut ? '</s>' : ''}` : esc(p.note ?? '—')
    }</td><td>${per}</td><td>${turns}</td><td><code>${esc(est?.model ?? '—')}</code></td></tr>`;
  });
}

export function renderComparePage({ meta, sites: allSites, live, css }) {
  const sites = activeSites(allSites);
  const byId = new Map((live?.sites ?? []).map((s) => [s.id, s]));
  const url = `${meta.pagesUrl}compare/`;
  const openSites = sites.filter((s) => acceptsNew(byId.get(s.id)));
  const ranked = openSites
    .map((s) => ({ s, est: estimateTurns(s, byId.get(s.id)) }))
    .filter((x) => x.est)
    .sort((a, b) => b.est.turns - a.est.turns);
  const bestValue = ranked[0];
  const { total } = usdTotals(openSites.map((s) => creditPlan(s, byId.get(s.id))));

  const faq = [
    [
      '为什么送的美元一样多，实际可用次数差距很大？',
      '按次计费按每次请求固定扣费（适合长上下文重度调用）；按量计费按真实 Token 扣费（轻问答、小修小改更耐用）。',
    ],
    [
      '一次「一问一答」按多少 Token 折算？',
      `统一按输入 ${TURN.input.toLocaleString('en-US')} / 输出 ${TURN.output.toLocaleString('en-US')} tokens 估算，实际会随上下文长度与 Prompt Cache 命中率浮动。`,
    ],
  ];

  const body = `  <header class="hero">
    <p class="crumb"><a href="../">${esc(meta.title)}</a> › 按次 vs 按量</p>
    <h1>按次计费 vs 按量计费横评</h1>
    <p class="sub">把首日额度统一折算成「约能跑多少次 Claude Code 对话」，帮你看清真实含金量。</p>
    <div class="pills">
      <span class="pill">对比 <b>${sites.length}</b> 站</span>
      ${total > 0 ? `<span class="pill">美元站合计 <b>$${total}</b></span>` : ''}
      ${bestValue ? `<span class="pill">折算最耐用 <b>${esc(bestValue.s.name)}</b></span>` : ''}
      <span class="pill">数据更新 <b>${esc(fmt(live?.generatedAt))}</b></span>
    </div>
  </header>

  <section>
    <h2>折算明细</h2>
    <p class="hint">单次输入按 ${TURN.input.toLocaleString('en-US')}、输出按 ${TURN.output.toLocaleString('en-US')} tokens 估算，选取各站公开定价中最经济的 Claude 型号。</p>
    <div class="table-wrap"><table>
      <thead><tr><th>站点</th><th>注册门槛</th><th>计费模式</th><th>首日额度</th><th>单次成本</th><th>约可对话次数</th><th>参考模型</th></tr></thead>
      <tbody>${compareRows(sites, byId).join('')}</tbody>
    </table></div>
  </section>

  <section>
    <h2>选站建议</h2>
    <ul class="hl">
      <li><strong>长上下文重度编程：</strong>优先按次计费站点，单次成本封顶，不怕大上下文爆预算。</li>
      <li><strong>日常改 Bug / 小需求：</strong>优先按 Token 计费 + 有每日签到的站点（如 AgentRouter / AnyRouter）。</li>
      <li><strong>没有老 GitHub 号：</strong>优先选 OmniAI / 星驰管家 / Happy Code / OpenMinds / KEY RUO / 贾维斯公益站，无需老账号门槛即可快速上手。</li>
    </ul>
  </section>

  <section><h2>常见问题</h2>
    ${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n    ')}
  </section>`;

  return pageShell({
    meta,
    css,
    live,
    base: '../',
    current: 'compare/',
    title: `按次 vs 按量折算横评 — ${meta.title}`,
    desc: `对比 ${sites.length} 个 AI Coding 免费 API 站点的真实可用次数、注册门槛与计费模式。`,
    canonical: url,
    jsonLd: [
      breadcrumb(meta, [
        { name: meta.title, url: meta.pagesUrl },
        { name: '按次 vs 按量', url },
      ]),
      faqLd(faq),
    ],
    body,
  });
}

function dayBars(history, siteId, days) {
  return `<div class="bars" role="img" aria-label="最近 ${days} 天可用性">${byDay(history, siteId, days)
    .map((d) => {
      const cls = d.total === 0 ? 'nodata' : d.ratio === 1 ? 'ok' : d.ratio > 0 ? 'part' : 'bad';
      const label = d.total === 0 ? `${d.date} 无样本` : `${d.date} ${d.up}/${d.total} 次在线`;
      return `<i class="bar ${cls}" title="${esc(label)}"></i>`;
    })
    .join('')}</div>`;
}

const pct = (u) => (u.enough ? `${u.percent}%` : `样本不足（${u.total} 次）`);

export function renderStatusPage({ meta, sites: allSites, live, css, history }) {
  const sites = activeSites(allSites);
  const byId = new Map((live?.sites ?? []).map((s) => [s.id, s]));
  const cov = coverage(history);
  const url = `${meta.pagesUrl}status/`;
  const rows = sites.map((s) => {
    const snap = byId.get(s.id);
    const u7 = uptime(history, s.id, 7);
    const u30 = uptime(history, s.id, 30);
    return `<tr>
      <td><a href="../sites/${esc(s.id)}/">${esc(s.name)}</a></td>
      <td><span class="dot ${snap?.online ? 'up' : 'down'}"></span> ${snap?.checkedAt ? (snap.online ? '在线' : '异常') : '待探测'}${
      acceptsNew(snap) ? '' : ' <span class="tag warn">停注</span>'
    }</td>
      <td>${dayBars(history, s.id, 7)}</td>
      <td>${esc(pct(u7))}</td>
      <td>${esc(pct(u30))}</td>
      <td>${u7.blocked || 0}</td>
      <td>${snap?.latencyMs != null ? `${snap.latencyMs} ms` : '—'}</td>
    </tr>`;
  });

  const faq = [
    ['可用性监控如何工作？', `GitHub Actions 每 6 小时探测一次各站注册入口与公开接口，目前已记录 ${cov.samples} 次样本。`],
    ['「被 WAF 拦」算掉线吗？', '不算。部分站点会拦截机房 IP（返回 403/挑战页），遇到该情况会沿用最近有效状态，通常正常浏览器访问不受影响。'],
  ];

  const body = `  <header class="hero">
    <p class="crumb"><a href="../">${esc(meta.title)}</a> › 可用性监控</p>
    <h1>站点可用性监控</h1>
    <p class="sub">每 6 小时自动巡检一次注册链接与公开状态接口，拒绝失效死链。</p>
    <div class="pills">
      <span class="pill">样本 <b>${cov.samples}</b> 个</span>
      <span class="pill">覆盖 <b>${cov.days}</b> 天</span>
      <span class="pill">最后探测 <b>${esc(fmt(live?.generatedAt))}</b></span>
    </div>
  </header>

  <section>
    <h2>最近 7 天在线率</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>站点</th><th>当前状态</th><th>7 天趋势</th><th>7 天在线率</th><th>30 天在线率</th><th>WAF 拦截</th><th>延迟</th></tr></thead>
      <tbody>${rows.join('')}</tbody>
    </table></div>
  </section>

  <section><h2>常见问题</h2>
    ${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n    ')}
  </section>`;

  return pageShell({
    meta,
    css,
    live,
    base: '../',
    current: 'status/',
    title: `站点可用性监控 — ${meta.title}`,
    desc: `${sites.length} 个免费 AI Coding API 站点的 7 天与 30 天可用性监控历史。`,
    canonical: url,
    jsonLd: [
      breadcrumb(meta, [
        { name: meta.title, url: meta.pagesUrl },
        { name: '可用性监控', url },
      ]),
      faqLd(faq),
    ],
    body,
  });
}

export function renderChangelogPage({ meta, groups, live, css, limitDays = 60, siteIds = [] }) {
  const url = `${meta.pagesUrl}changelog/`;
  const shown = groups.slice(0, limitDays);
  const count = shown.reduce((n, g) => n + g.events.length, 0);
  const hasPage = new Set(siteIds);

  const days = shown
    .map(
      (g) => `    <section class="day" id="${esc(g.date)}">
      <h2><a href="#${esc(g.date)}">${esc(g.date)}</a> <span class="muted">${g.events.length} 项</span></h2>
      <ul class="events">${g.events
        .map(
          (e) =>
            `<li><span class="ev-ico">${icon(e.type)}</span><span>${esc(e.text)}</span>${
              e.siteId && hasPage.has(e.siteId) ? ` <a class="ev-site" href="../sites/${esc(e.siteId)}/">详情</a>` : ''
            }</li>`,
        )
        .join('')}</ul>
    </section>`,
    )
    .join('\n');

  const body = `  <header class="hero">
    <p class="crumb"><a href="../">${esc(meta.title)}</a> › 变动日志</p>
    <h1>变动日志</h1>
    <p class="sub">自动追踪站点上下线、额度调整、注册开关与模型价格变更。</p>
    <div class="pills">
      <span class="pill">已记录 <b>${count}</b> 项变动</span>
      <span class="pill">覆盖 <b>${shown.length}</b> 天</span>
      <span class="pill">最后比对 <b>${esc(fmt(live?.generatedAt))}</b></span>
    </div>
    <div class="cta-row">
      <a class="btn btn-primary" href="${esc(`${meta.pagesUrl}feed.xml`)}">Atom 订阅</a>
      <a class="btn btn-ghost" href="${esc(`${meta.repoUrl}/releases`)}" target="_blank" rel="noopener">GitHub Releases</a>
    </div>
  </header>

${days || '    <section><p class="hint">仓库初始化完成，CI 运行定时刷新后将在此展示变动记录。</p></section>'}`;

  return pageShell({
    meta,
    css,
    live,
    base: '../',
    current: 'changelog/',
    title: `变动日志 — ${meta.title}`,
    desc: '自动追踪免费 AI Coding API 中转站上下线、额度与价格变动。',
    canonical: url,
    jsonLd: [
      breadcrumb(meta, [
        { name: meta.title, url: meta.pagesUrl },
        { name: '变动日志', url },
      ]),
    ],
    body,
  });
}
