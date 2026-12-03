/**
 * 生成 docs/index.html（升级版交互式导航工作台）。
 */
import { staleHours } from './newapi.mjs';
import { creditPlan, usd, firstDayLabel, breakdown, usdTotals, othersNote } from './credits.mjs';
import { signupRoute, acceptsNew } from './signup.mjs';
import { esc, fmt, pageShell, faqLd, COPY_SCRIPT } from './layout.mjs';
import { icon } from './changelog.mjs';
import { coverage } from './history.mjs';
import { activeSites, archivedSites, archivedAt, archivedReason } from './archived.mjs';
import { subscriptionPlan, renderSubscription } from './subscription.mjs';
import { communityBanner } from './community.mjs';
import { renderClientTabs } from './snippets.mjs';

const TIER_META = {
  top: { cls: 'top', text: '⭐ 首推主力' },
  solid: { cls: 'solid', text: '👍 稳定备选' },
  niche: { cls: 'niche', text: '🔧 特定场景' },
};

const FILTER_SCRIPT = `<script>
(function () {
  var grid = document.getElementById('site-grid');
  var search = document.getElementById('site-search');
  var sortSel = document.getElementById('site-sort');
  var countEl = document.getElementById('filter-count');
  var emptyEl = document.getElementById('filter-empty');
  var resetBtn = document.getElementById('filter-reset');
  var chips = document.querySelectorAll('#site-filters .chip-btn');
  if (!grid) return;

  var cards = Array.prototype.slice.call(grid.querySelectorAll('.card'));
  var activeFilter = 'all';

  function apply() {
    var q = (search ? search.value : '').trim().toLowerCase();
    var mode = sortSel ? sortSel.value : 'default';

    var sorted = cards.slice().sort(function (a, b) {
      if (mode === 'credit') return Number(b.dataset.usd || 0) - Number(a.dataset.usd || 0);
      if (mode === 'latency') return Number(a.dataset.latency || 999999) - Number(b.dataset.latency || 999999);
      return Number(a.dataset.order || 0) - Number(b.dataset.order || 0);
    });
    sorted.forEach(function (c) { grid.appendChild(c); });

    var shown = 0;
    cards.forEach(function (card) {
      var cats = (card.dataset.cats || '').split(' ');
      var hay = (card.dataset.search || '').toLowerCase();
      var okFilter = activeFilter === 'all' || cats.indexOf(activeFilter) !== -1;
      var okQuery = !q || hay.indexOf(q) !== -1;
      var visible = okFilter && okQuery;
      card.hidden = !visible;
      if (visible) shown += 1;
    });

    if (countEl) countEl.textContent = '显示 ' + shown + ' / ' + cards.length + ' 站';
    if (emptyEl) emptyEl.hidden = shown > 0;
  }

  chips.forEach(function (btn) {
    btn.addEventListener('click', function () {
      chips.forEach(function (b) { b.classList.remove('active'); });
      btn.classList.add('active');
      activeFilter = btn.dataset.filter || 'all';
      apply();
    });
  });

  if (search) search.addEventListener('input', apply);
  if (sortSel) sortSel.addEventListener('change', apply);
  if (resetBtn) {
    resetBtn.addEventListener('click', function () {
      activeFilter = 'all';
      if (search) search.value = '';
      if (sortSel) sortSel.value = 'default';
      chips.forEach(function (b) { b.classList.toggle('active', b.dataset.filter === 'all'); });
      apply();
    });
  }
  apply();
})();
</script>`;

function siteCategories(site, snap) {
  const cats = [];
  if (site.tier === 'top') cats.push('top');
  if (site.endpoints?.anthropic) cats.push('claude');
  if (site.endpoints?.openai) cats.push('openai');
  if (site.noGroup) cats.push('nogroup');
  if (site.threshold && /邮箱|手机|官网/.test(site.threshold) && !/满\s*\d+\s*年/.test(site.threshold)) cats.push('easy');
  if (site.credits?.dailyCheckin || site.credits?.dailyQuota || snap?.checkinEnabled) cats.push('daily');
  return cats.join(' ');
}

function siteCard(site, snap, idx) {
  const sub = subscriptionPlan(site);
  const hasLive = Boolean(snap?.checkedAt);
  const up = Boolean(snap?.online);
  const p = creditPlan(site, snap);
  const route = signupRoute(snap);
  const shut = route.state === 'closed';
  const tier = TIER_META[site.tier] ?? TIER_META.solid;
  const usdScore = p.unit === 'usd' && p.firstDay != null ? p.firstDay : 0;
  const latencyScore = snap?.latencyMs ?? 999999;
  const searchBlob = [
    site.name,
    site.subtitle,
    site.recommendReason,
    site.bestFor,
    site.threshold,
    ...(site.tags ?? []),
    ...(snap?.models ?? []).map((m) => m.name),
    site.modelsSummary,
  ]
    .filter(Boolean)
    .join(' ');

  const facts = [
    p.firstDay != null
      ? [
          '首日可得',
          `<b${shut ? ' class="struck"' : ''}>${esc(firstDayLabel(p))}</b>${
            shut ? '<small> 暂停注册</small>' : (p.sources > 1 || site.credits?.signupLabel) && breakdown(p) ? `<small> ${esc(breakdown(p))}</small>` : ''
          }`,
        ]
      : p.note
        ? ['免费范围', esc(p.note)]
        : null,
    p.daily != null
      ? ['每日续命', p.resets ? `重置池 ${usd(p.daily, p.approx, p.unit)}` : `签到 ${usd(p.daily, p.approx, p.unit)}`]
      : p.dailyNote
        ? ['每日续命', esc(p.dailyNote)]
        : snap?.checkinEnabled
          ? ['每日签到', '支持']
          : null,
    route.short ? ['注册通道', esc(route.short)] : null,
    sub
      ? null
      : snap?.models?.length
        ? [
            '可用模型',
            snap.models.length <= 5
              ? snap.models.map((m) => `<code>${esc(m.name)}</code>`).join(' · ')
              : `${snap.models.length} 个（${snap.models.slice(0, 3).map((m) => esc(m.name)).join('、')} 等）`,
          ]
        : site.modelsSummary
          ? ['可用模型', `<b>${esc(site.modelsSummary)}</b>`]
          : null,
    snap?.latencyMs != null ? ['探测延迟', `${snap.latencyMs} ms`] : null,
    staleHours(snap) ? ['快照提示', `沿用 ${fmt(snap.staleFrom)} 数据`] : null,
  ].filter(Boolean);

  return `
      <article class="card${site.recommended ? ' featured' : ''}${shut ? ' shut' : ''}" data-order="${idx}" data-usd="${usdScore}" data-latency="${latencyScore}" data-cats="${esc(siteCategories(site, snap))}" data-search="${esc(searchBlob)}">
        <div class="card-head">
          <h3><span class="dot ${hasLive ? (up ? 'up' : 'down') : 'up'}" title="${hasLive ? (up ? '在线' : '异常') : '待首次 CI 探测'}"></span>${esc(site.name)}</h3>
          <span class="tier-badge ${tier.cls}">${tier.text}</span>
        </div>
        ${shut ? '<span class="tag warn" style="align-self:flex-start">暂停新用户注册</span>' : ''}
        <div class="rec-box">
          <strong>推荐理由：</strong>${esc(site.recommendReason ?? site.subtitle)}
          <div class="rec-meta">
            ${site.bestFor ? `<span>🎯 ${esc(site.bestFor)}</span>` : ''}
            ${site.threshold ? `<span>🔑 ${esc(site.threshold)}</span>` : ''}
          </div>
        </div>
        ${route.note ? `<p class="notice">${esc(route.note)}</p>` : ''}
        <div class="tags">${(site.tags ?? []).slice(0, 5).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>
        ${renderSubscription(site)}
        <dl class="kv">${facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>
        ${
          site.inviteCode
            ? `<div class="invite-box"><span>邀请码（注册必填）：<code>${esc(site.inviteCode)}</code></span><button class="copy-code" type="button" data-copy="${esc(site.inviteCode)}">复制邀请码</button></div>`
            : ''
        }
        ${renderClientTabs(site, snap, { compact: true })}
        <div class="mt-auto"></div>
        <a class="btn ${shut ? 'btn-ghost' : 'btn-primary'}" href="${esc(site.signupUrl)}" target="_blank" rel="noopener">${
          shut ? `打开 ${esc(site.name)}（已停注）→` : `使用邀请链接注册 ${esc(site.name)} →`
        }</a>
        <a class="btn btn-ghost" href="sites/${esc(site.id)}/">详情 / 模型价格 / 避坑指南 →</a>
      </article>`;
}

function quickPicks(sites) {
  const agent = sites.find((s) => s.id === 'agentrouter') ?? sites[0];
  const docode = sites.find((s) => s.id === 'docode') ?? sites[1];
  const xingchi = sites.find((s) => s.id === 'xingchi') ?? sites[2];
  const items = [
    agent && { label: '⚡ 满血不降智 · 长期白嫖首选', site: agent },
    docode && docode.id !== agent?.id && { label: '🎯 免老号秒注 · 美区直连流畅', site: docode },
    xingchi && xingchi.id !== agent?.id && { label: '🔥 $1000 超大额 · 0.25 低倍率', site: xingchi },
  ].filter(Boolean);
  if (!items.length) return '';
  return `<div class="picks">${items
    .map(
      ({ label, site }) => `<div class="pick-card">
      <span class="pick-label">${esc(label)}</span>
      <a class="pick-name" href="${esc(site.signupUrl)}" target="_blank" rel="noopener">${esc(site.name)} →</a>
      <p class="pick-desc">${esc(site.recommendReason ?? site.subtitle)}</p>
    </div>`,
    )
    .join('')}</div>`;
}

function modelsTable(sites, byId) {
  const rows = [];
  let fixedAny = false;
  for (const s of sites) {
    for (const m of byId.get(s.id)?.models ?? []) {
      const fixed = m.fixedPrice != null;
      if (fixed) fixedAny = true;
      rows.push(
        `<tr><td>${esc(s.name)}</td><td><code>${esc(m.name)}</code></td><td>${fixed ? '按次' : (m.ratio ?? '—')}</td>` +
          `<td>${fixed ? `<b>$${m.fixedPrice} / 次</b>` : m.inputPerMTok != null ? `$${m.inputPerMTok}` : '—'}</td>` +
          `<td>${fixed ? '—' : m.outputPerMTok != null ? `$${m.outputPerMTok}` : '—'}</td>` +
          `<td>${esc((m.protocols ?? []).join(' / '))}</td></tr>`,
      );
    }
  }
  if (!rows.length) return '';
  const hint = fixedAny
    ? '抓取自各站公开定价接口；「按次」模型按请求数计费，其余倍率 1 ≈ $2 / 1M tokens。'
    : '抓取自各站公开定价接口；倍率 1 ≈ $2 / 1M tokens，以站内实时公示为准。';
  return `
    <section id="models">
      <h2>公开模型与价格快照</h2>
      <p class="hint">${hint}</p>
      <div class="table-wrap">
      <table>
        <thead><tr><th>站点</th><th>模型</th><th>倍率</th><th>输入 /1M</th><th>输出 /1M</th><th>协议</th></tr></thead>
        <tbody>${rows.join('')}</tbody>
      </table>
      </div>
    </section>`;
}

function recentSection(groups, history, activeIds) {
  const activeById = new Set(activeIds ?? []);
  const events = groups.flatMap((g) => g.events).slice(0, 6);
  const cov = coverage(history);
  if (!events.length) return '';
  return `
    <section id="changes">
      <h2>最近变动</h2>
      <p class="hint">CI 每 6 小时自动探测对比${cov.samples ? `，已攒下 ${cov.samples} 个样本（约 ${cov.days} 天）` : ''}。</p>
      <ul class="events">${events
        .map(
          (e) =>
            `<li><span class="ev-ico">${icon(e.type)}</span><span>${esc(e.text)}</span>${
              e.siteId && activeById.has(e.siteId) ? ` <a class="ev-site" href="sites/${esc(e.siteId)}/">详情</a>` : ''
            } <span class="muted">${esc(String(e.at ?? '').slice(0, 10))}</span></li>`,
        )
        .join('')}</ul>
      <div class="cta-row">
        <a class="btn btn-ghost" href="changelog/">完整变动日志 →</a>
        <a class="btn btn-ghost" href="status/">可用性历史 →</a>
      </div>
    </section>`;
}

const FAQ = [
  ['通过邀请链接注册有什么额外好处？', '多数站点的邀请奖励（如额外 $50、250 站内刀、600 积分）只在通过邀请链接注册的那一刻发放，直接打开官网裸链通常拿不到，且事后无法补录。'],
  ['注册完余额没立即显示怎么办？', '部分公益站额度在登录态刷新时结算，退出账号重新登录一次即可；极少数需进站方群或机器人激活的站点已在卡片「门槛」中标出。'],
  ['Claude Code 报 401 / Unauthorized？', '请核对三项：1) Anthropic Base URL 末尾不能带 /v1；2) API Key 是否复制完整；3) 所填模型名确实在该站当前可用清单里。'],
  ['不想影响原有的 Claude Pro/Max 官方订阅登录？', '环境变量优先级高于本地订阅登录。切回官方账号时执行 unset ANTHROPIC_BASE_URL ANTHROPIC_AUTH_TOKEN ANTHROPIC_MODEL 后重开终端即可。'],
];

function graveyardSection(sites) {
  const dead = archivedSites(sites);
  if (!dead.length) return '';
  const items = dead
    .map((s) => {
      const when = archivedAt(s);
      return `<li><span class="dot down" aria-hidden="true"></span><b>${esc(s.name)}</b>${
        when ? ` <span class="muted">（${esc(when)} 归档）</span>` : ''
      }<span class="muted"> — ${esc(archivedReason(s))}</span></li>`;
    })
    .join('');
  return `
    <section id="graveyard">
      <h2>📦 已停用归档</h2>
      <p class="hint">已确认停服的站点不再推荐注册，也不参与定时探测。</p>
      <ul class="events">${items}</ul>
    </section>`;
}

export function renderHtml({ meta, sites: allSites, live, css, groups = [], history }) {
  const sites = activeSites(allSites);
  const byId = new Map((live?.sites ?? []).map((s) => [s.id, s]));
  const online = sites.filter((s) => byId.get(s.id)?.online).length;
  const openSites = sites.filter((s) => acceptsNew(byId.get(s.id)));
  const closedSites = sites.filter((s) => !acceptsNew(byId.get(s.id)));
  const plans = openSites.map((s) => creditPlan(s, byId.get(s.id)));
  const { best, total, others } = usdTotals(plans);
  const extra = othersNote(others);
  const first = openSites.find((s) => s.recommended) ?? openSites[0] ?? null;

  const desc = `${meta.tagline}。收录 ${sites.length} 个精选站点${best ? `，单站最高可得 $${best}` : ''}${
    total > best ? `，美元站全注册合计约 $${total}` : ''
  }。`;

  const body = `  <header class="hero">
    ${communityBanner(meta)}
    <p class="announce">
      <span>📣 <b>共建推荐</b>：发现好用、免费额度稳定的中转站？欢迎提交到 GitHub Issues</span>
      <a href="${esc(`${meta.repoUrl}/issues/new/choose`)}" target="_blank" rel="noopener">推荐站点 →</a>
    </p>
    <h1>${esc(meta.title)}</h1>
    <p class="sub">${esc(meta.tagline)}</p>
    <div class="pills">
      <span class="pill">精选 <b>${sites.length}</b> 站</span>
      ${live?.generatedAt ? `<span class="pill">实测在线 <b>${online}/${sites.length}</b></span>` : ''}
      ${best ? `<span class="pill">单站最高 <b>$${best}</b></span>` : ''}
      ${total > best ? `<span class="pill">美元站合计 <b>$${total}</b></span>` : ''}
      <span class="pill">数据更新 <b>${esc(live?.generatedAt ? fmt(live.generatedAt) : '待首次刷新')}</b></span>
    </div>
    <div class="cta-row">
      ${
        first
          ? `<a class="btn btn-primary" href="${esc(first.signupUrl)}" target="_blank" rel="noopener">首推直达：注册 ${esc(first.name)} →</a>`
          : `<a class="btn btn-primary" href="#sites">查看站点列表 →</a>`
      }
      <a class="btn btn-ghost" href="compare/">按次 vs 按量横评 →</a>
      <a class="btn btn-ghost" href="${esc(meta.repoUrl)}" target="_blank" rel="noopener">GitHub 仓库 ⭐</a>
    </div>
  </header>

  <section id="sites">
    <h2>${sites.length} 家严选 · 核心推荐入口</h2>
    <p class="hint">拒绝凑数与失效死链，严选实测<strong>可用、流畅、原生满血不降智</strong>的优质通道；支持按场景与协议快速筛选。</p>
    ${quickPicks(sites)}

    <div class="toolbar" id="site-toolbar">
      <div class="toolbar-top">
        <input class="search-input" id="site-search" type="search" placeholder="搜索站点名、模型（如 Claude / GPT / DeepSeek）或关键词…" aria-label="搜索站点">
        <select class="sort-select" id="site-sort" aria-label="排序方式">
          <option value="default">排序：综合推荐优先级</option>
          <option value="credit">排序：首日美元额度从高到低</option>
          <option value="latency">排序：实测延迟最低优先</option>
        </select>
      </div>
      <div class="filter-row" id="site-filters">
        <button class="chip-btn active" type="button" data-filter="all">全部站点</button>
        <button class="chip-btn" type="button" data-filter="top">⭐ 首推主力</button>
        <button class="chip-btn" type="button" data-filter="claude">⚡ Claude Code 直连</button>
        <button class="chip-btn" type="button" data-filter="openai">💻 Codex / OpenAI</button>
        <button class="chip-btn" type="button" data-filter="easy">🎯 免老 GitHub 号</button>
        <button class="chip-btn" type="button" data-filter="nogroup">🚀 免加群直领</button>
        <button class="chip-btn" type="button" data-filter="daily">📅 每日签到</button>
        <span class="filter-meta" id="filter-count">显示 ${sites.length} / ${sites.length} 站</span>
      </div>
    </div>

    ${
      closedSites.length
        ? `<p class="hint">🟡 ${esc(closedSites.map((s) => s.name).join('、'))} 接口自报暂停注册，暂不计入新用户合计。</p>`
        : ''
    }
    ${extra ? `<p class="hint">💡 另有 ${esc(extra)}（非美元计价单位，未并入美元合计）。</p>` : ''}

    <div class="grid" id="site-grid">${sites.map((s, i) => siteCard(s, byId.get(s.id), i)).join('')}</div>
    <div class="empty-state" id="filter-empty" hidden>
      <p>没有匹配当前筛选条件的站点。</p>
      <button class="btn btn-ghost" id="filter-reset" type="button">重置全部筛选</button>
    </div>
  </section>
${modelsTable(sites, byId)}
${recentSection(groups, history, sites.map((s) => s.id))}
${graveyardSection(allSites)}
  <section id="faq">
    <h2>高频常见问题</h2>
    ${FAQ.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n    ')}
  </section>
${COPY_SCRIPT}
${FILTER_SCRIPT}`;

  const itemList = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: meta.title,
    numberOfItems: sites.length,
    itemListElement: sites.map((s, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: s.name,
      description: s.recommendReason ?? s.subtitle,
      url: `${meta.pagesUrl}sites/${s.id}/`,
    })),
  };

  return pageShell({
    meta,
    css,
    live,
    base: '',
    current: '',
    title: `${meta.title} — ${meta.tagline}`,
    desc,
    canonical: meta.pagesUrl,
    languagePath: '',
    jsonLd: [itemList, faqLd(FAQ)],
    body,
  });
}
