/**
 * 站点详情页 docs/sites/<id>/index.html。
 */
import { creditPlan, usd, firstDayLabel, breakdown } from './credits.mjs';
import { signupRoute } from './signup.mjs';
import { staleHours } from './newapi.mjs';
import { esc, fmt, pageShell, breadcrumb, faqLd, COPY_SCRIPT } from './layout.mjs';
import { uptime } from './history.mjs';
import { isArchived, archivedAt, archivedReason } from './archived.mjs';
import { subscriptionPlan, renderSubscription } from './subscription.mjs';
import { renderClientTabs } from './snippets.mjs';

const yes = (v) => (v === true ? '✅' : v === false ? '❌' : '—');

function factRows(site, snap) {
  const p = creditPlan(site, snap);
  const route = signupRoute(snap);
  const shut = route.state === 'closed';
  return [
    p.firstDay != null
      ? ['首日可得', `<b${shut ? ' class="struck"' : ''}>${esc(firstDayLabel(p))}</b>${shut ? '<small> 暂停注册</small>' : ''}`]
      : p.note ? ['免费范围', esc(p.note)] : null,
    (p.sources > 1 || site.credits?.signupLabel) && breakdown(p) ? ['额度构成', esc(breakdown(p))] : null,
    p.daily != null
      ? ['每日续命', p.resets ? `重置额度池 ${usd(p.daily, p.approx, p.unit)}（不累积）` : `签到 ${usd(p.daily, p.approx, p.unit)}`]
      : p.dailyNote ? ['每日续命', esc(p.dailyNote)] : null,
    site.bestFor ? ['适用场景', esc(site.bestFor)] : null,
    site.threshold ? ['注册门槛', esc(site.threshold)] : null,
    snap?.models?.length
      ? ['可用模型', snap.models.map((m) => `<code>${esc(m.name)}</code>`).join(' · ')]
      : site.modelsSummary
        ? ['可用模型', `<b>${esc(site.modelsSummary)}</b>`]
        : null,
    p.inviter ? ['邀请人奖励', `$${p.inviter}`] : null,
    snap?.systemName ? ['站点名称', esc(snap.systemName)] : null,
    snap?.version ? ['面板版本', `<code>${esc(snap.version)}</code>`] : null,
    snap?.services?.length ? ['已开放服务', esc(snap.services.join(' / '))] : null,
    snap?.checkinEnabled != null ? ['每日签到', yes(snap.checkinEnabled)] : null,
    snap?.registerOpen != null ? ['开放注册', `${yes(snap.registerOpen)}${route.short ? `（${esc(route.short)}）` : ''}`] : null,
    snap?.loginMethods?.length ? ['登录方式', esc(snap.loginMethods.join(' / '))] : null,
    snap?.latencyMs != null ? ['接口延迟', `${snap.latencyMs} ms`] : null,
    snap?.checkedAt ? ['数据快照', esc(fmt(snap?.staleFrom ?? snap?.checkedAt))] : null,
    site.remarks ? ['备注', esc(site.remarks)] : null,
  ].filter(Boolean);
}

function modelsTable(snap) {
  if (!snap?.models?.length) return '';
  const fixedAny = snap.models.some((m) => m.fixedPrice != null);
  const rows = snap.models.map((m) => {
    const fixed = m.fixedPrice != null;
    return `<tr><td><code>${esc(m.name)}</code></td><td>${fixed ? '按次' : (m.ratio ?? '—')}</td><td>${
      fixed ? `<b>$${m.fixedPrice} / 次</b>` : m.inputPerMTok != null ? `$${m.inputPerMTok}` : '—'
    }</td><td>${fixed ? '—' : m.outputPerMTok != null ? `$${m.outputPerMTok}` : '—'}</td><td>${esc(
      (m.protocols ?? []).join(' / '),
    )}</td></tr>`;
  });
  return `<section><h2>当前可用模型与价格</h2><p class="hint">${
    fixedAny ? '「按次」模型按请求计费；其余倍率 1 ≈ $2 / 1M tokens。' : '倍率 1 ≈ $2 / 1M tokens。'
  }抓取自公开定价接口，以站内控制台为准。</p>
    <div class="table-wrap"><table><thead><tr><th>模型</th><th>倍率</th><th>输入 /1M</th><th>输出 /1M</th><th>协议</th></tr></thead>
    <tbody>${rows.join('')}</tbody></table></div></section>`;
}

function uptimeBlock(site, history) {
  const u = uptime(history, site.id, 7);
  if (!u.total) return '';
  const body = u.enough
    ? `最近 7 天自动探测 ${u.total} 次，在线 ${u.up} 次（<b>${u.percent}%</b>）${
        u.blocked ? `，其中 ${u.blocked} 次被站点 WAF 拦下` : ''
      }。`
    : `样本不足（仅 ${u.total} 次探测），积累够样本后将显示可用率。`;
  return `<section><h2>最近 7 天可用性</h2><p class="hint">${body}</p>
    <p><a class="navlink" href="../../status/">查看全部站点可用性 →</a></p></section>`;
}

function list(title, items, cls = 'hl') {
  if (!items?.length) return '';
  return `<section><h2>${esc(title)}</h2><ul class="${cls}">${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></section>`;
}

export function renderSitePage({ meta, site, snap, live, css, history, siblings = [] }) {
  if (isArchived(site)) {
    const when = archivedAt(site);
    return pageShell({
      meta, css, live, base: '../../', noindex: true,
      title: `${site.name} 已归档 — ${meta.title}`,
      desc: `${site.name} 已移入历史区。${archivedReason(site)}`,
      canonical: `${meta.pagesUrl}sites/${site.id}/`,
      body: `<header class="hero"><h1>${esc(site.name)} · 已归档</h1>
        <p class="sub">${esc(archivedReason(site))}</p>
        ${when ? `<p class="hint">归档日期：${esc(when)}</p>` : ''}
        <a class="btn btn-ghost" href="../../#graveyard">返回归档区</a></header>`,
    });
  }

  const p = creditPlan(site, snap);
  const hasLive = Boolean(snap?.checkedAt);
  const up = Boolean(snap?.online);
  const sub = subscriptionPlan(site);
  const route = signupRoute(snap);
  const shut = route.state === 'closed';
  const url = `${meta.pagesUrl}sites/${site.id}/`;
  const title = `${site.name} 免费额度 / 推荐理由 / 接入配置 — ${meta.title}`;
  const desc = `${site.name}：${site.recommendReason ?? site.subtitle}`;

  const faq = site.faq ?? [
    [`${site.name} 注册后余额未显示怎么办？`, '部分公益站需在登录态刷新时到账，退出账号重新登录一次通常即可显示。'],
    [`${site.name} Claude Code 报 401？`, 'Anthropic Base URL 末尾不要加 /v1，并确认 API Key 与模型名均来自后台有效列表。'],
    [`使用本页直达入口注册 ${site.name} 有什么区别？`, p.invite != null ? `通过本页直达通道注册可解锁额外 ${usd(p.invite, false, p.unit)} 体验额度，普通入口无法补领。` : '通过本页直达入口注册可确保对应新手活动额度完整到账。'],
  ];

  const body = `  <header class="hero">
    <p class="crumb"><a href="../../">${esc(meta.title)}</a> › ${esc(site.name)}</p>
    <h1>${esc(site.name)}</h1>
    <p class="sub">${esc(site.subtitle)}</p>
    <div class="rec-box" style="max-width:740px;margin:0 auto 20px;text-align:left">
      <strong>推荐理由：</strong>${esc(site.recommendReason ?? site.subtitle)}
      <div class="rec-meta">
        ${site.bestFor ? `<span>🎯 ${esc(site.bestFor)}</span>` : ''}
        ${site.threshold ? `<span>🔑 ${esc(site.threshold)}</span>` : ''}
      </div>
    </div>
    <div class="pills">
      ${hasLive ? `<span class="pill"><span class="dot ${up ? 'up' : 'down'}"></span> ${up ? '在线' : '探测异常'}</span>` : ''}
      ${shut ? '<span class="pill warn">暂停注册</span>' : ''}
      ${p.firstDay != null ? `<span class="pill">首日可得 <b>${esc(firstDayLabel(p))}</b></span>` : ''}
      ${snap?.models?.length ? `<span class="pill">可查模型 <b>${snap.models.length}</b> 个</span>` : ''}
      ${snap?.checkedAt ? `<span class="pill">数据更新 <b>${esc(fmt(snap.checkedAt))}</b></span>` : ''}
    </div>
    <div class="cta-row">
      <a class="btn ${shut ? 'btn-ghost' : 'btn-primary'}" href="${esc(site.signupUrl)}" target="_blank" rel="noopener">${
        shut ? `打开 ${esc(site.name)}（已停注）→` : `立即前往 ${esc(site.name)} →`
      }</a>
      <a class="btn btn-ghost" href="#config">查看接入配置</a>
    </div>
    ${route.note ? `<p class="notice" style="max-width:740px;margin:16px auto 0">${esc(route.note)}</p>` : ''}
    ${staleHours(snap) ? `<p class="hint">⚠ 接口暂未响应，本页保留 ${esc(fmt(snap.staleFrom))} 的快照。</p>` : ''}
  </header>

  <section><h2>额度与站点详情</h2>
    ${renderSubscription(site)}
    ${
      site.inviteCode
        ? `<div class="invite-box" style="margin-bottom:14px"><span>注册福利码（必填）：<code>${esc(site.inviteCode)}</code></span><button class="copy-code" type="button" data-copy="${esc(site.inviteCode)}">复制福利码</button></div>`
        : ''
    }
    <dl class="kv">${factRows(site, snap).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>
  </section>

  ${list('核心亮点', site.highlights)}
  ${modelsTable(snap)}
  ${!snap?.models?.length && site.modelsNote ? `<section><h2>模型与定价说明</h2><p class="hint">${esc(site.modelsNote)}</p></section>` : ''}
  ${list('注册要求', site.register?.requirements)}
  <section id="config"><h2>接入配置（支持多客户端一键复制）</h2>${renderClientTabs(site, snap, { compact: false })}</section>
  ${list('继续获取额度', site.earnMore)}
  ${list('⚠️ 避坑与注意事项', site.caveats)}
  ${uptimeBlock(site, history)}
  ${
    (site.mirrors ?? []).length
      ? `<section><h2>备用入口</h2><ul class="hl">${site.mirrors
          .map((m) => `<li>${esc(m.label ?? '备用域名')}：<a href="${esc(m.signupUrl)}" target="_blank" rel="noopener">${esc(m.homeUrl)}</a></li>`)
          .join('')}</ul></section>`
      : ''
  }
  ${list('官方渠道', site.community)}

  <section><h2>常见问题</h2>
    ${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n    ')}
  </section>

  <section><h2>其它精选站点</h2>
    <p class="hint">建议多注册 1~2 家作为备用，主力限速时随时切换。</p>
    <ul class="hl">${siblings
      .map((s) => `<li><a href="../${esc(s.id)}/">${esc(s.name)}</a> — ${esc(s.recommendReason ?? s.subtitle)}</li>`)
      .join('')}</ul>
  </section>
${COPY_SCRIPT}`;

  return pageShell({
    meta,
    css,
    live,
    base: '../../',
    title,
    desc,
    canonical: url,
    languagePath: `sites/${site.id}/`,
    jsonLd: [
      breadcrumb(meta, [
        { name: meta.title, url: meta.pagesUrl },
        { name: site.name, url },
      ]),
      faqLd(faq),
    ],
    body,
  });
}
