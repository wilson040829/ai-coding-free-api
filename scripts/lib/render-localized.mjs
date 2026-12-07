/** 英文版双语指南渲染器：与中文版共享站点数据、推荐理由与 referrals.json 邀请参数。 */
import { creditPlan, usdTotals } from './credits.mjs';
import { activeSites, archivedSites, isArchived, archivedAt } from './archived.mjs';
import { signupRoute, acceptsNew } from './signup.mjs';
import { esc, fmt, pageShell, breadcrumb, COPY_SCRIPT } from './layout.mjs';
import { language, readmeLanguages } from './locales.mjs';
import { communityReadme, communityBanner } from './community.mjs';
import { referralContext } from './referrals.mjs';
import { renderClientTabs } from './snippets.mjs';

export function interpolate(template, values = {}) {
  return String(template).replace(/\{(\w+)\}/g, (_, key) => {
    if (!Object.hasOwn(values, key)) throw new Error(`Missing translation variable: ${key}`);
    return String(values[key]);
  });
}
const placeholders = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

export function validateCatalog(catalog, reference, sites) {
  language(catalog.locale);
  function check(value, source, path) {
    if (typeof source === 'string') {
      if (typeof value !== 'string' || !value.trim() || placeholders(value) !== placeholders(source)) {
        throw new Error(`${catalog.locale}: invalid translation ${path}`);
      }
    } else {
      if (!value || Array.isArray(value) !== Array.isArray(source) || Object.keys(value).sort().join() !== Object.keys(source).sort().join()) {
        throw new Error(`${catalog.locale}: missing/extra keys at ${path}`);
      }
      for (const key of Object.keys(source)) check(value[key], source[key], `${path}.${key}`);
    }
  }
  check(catalog.ui, reference.ui, 'ui');
  for (const site of activeSites(sites)) {
    if (!reference.sites[site.id]) throw new Error(`en: missing site translation ${site.id}`);
    check(catalog.sites[site.id], reference.sites[site.id], `sites.${site.id}`);
  }
}

const md = (s) => esc(s).replace(/\|/g, '\\|').replace(/`/g, '&#96;').replace(/[\r\n]+/g, ' ');
const link = (url, label) => `<a href="${esc(url)}">${esc(label)}</a>`;
const paragraph = (text, cls = 'section-copy') => `<p class="${cls}">${esc(text)}</p>`;
const list = (items, tag = 'ul') => `<${tag} class="hl">${items.map((s) => `<li>${esc(s)}</li>`).join('')}</${tag}>`;
const date = (iso, ui) => (iso ? fmt(iso) : ui.unknown);

function amount(value, plan, ui, approx = false) {
  if (value == null) return ui.unpublished;
  const prefix = approx ? '≈' : '';
  if (plan.unit === 'usd') return `${prefix}$${value}`;
  if (plan.unit === 'cny') return `${prefix}¥${value}`;
  if (plan.unit === 'mtok') return `${prefix}${value}M tokens`;
  const unit = plan.unit === 'point' ? ui.points : plan.unit === 'site-usd' ? ui.siteUnits : plan.unit;
  return `${prefix}${value} ${unit}`;
}

function siteView(site, snap, catalog) {
  const ui = catalog.ui;
  const raw = catalog.sites[site.id];
  if (!raw) throw new Error(`${catalog.locale}: missing site ${site.id}`);
  const ctx = referralContext(site);
  const copy = Object.fromEntries(
    Object.entries(raw).map(([k, v]) => [k, interpolate(v, ctx)]),
  );
  const plan = creditPlan(site, snap);
  const route = signupRoute(snap);
  const shut = route.state === 'closed';
  const sub = site.subscription;
  const extra = plan.signupExtra ? `${amount(plan.signupExtra.amount, { unit: plan.signupExtra.unit }, ui)} ${copy.signupExtraLabel}` : null;
  const first = sub ? `${sub.name} · ${interpolate(ui.perMonth, { amount: `$${sub.monthlyUsd}` })}` : `${amount(plan.firstDay, plan, ui, plan.approx)}${extra ? ` + ${extra}` : ''}`;
  const daily = sub
    ? interpolate(ui.window, { hours: sub.windowHours })
    : plan.daily != null
      ? `${interpolate(ui.perDay, { amount: amount(plan.daily, plan, ui, plan.approx) })} · ${plan.resets ? ui.pool : ui.checkin}`
      : plan.dailyNote
        ? copy.dailyNote
        : snap?.checkinEnabled === true
          ? ui.checkinUnknown
          : snap?.checkinEnabled === false
            ? ui.noCheckin
            : ui.unpublished;
  const state = shut ? ui.closed : snap?.online === true ? ui.online : snap?.online === false ? ui.offline : ui.unknown;
  const facts = [
    [ui.firstDay, first],
    ...(!sub
      ? [
          plan.signup != null ? [site.credits?.signupLabel ? copy.signupLabel : ui.signup, `${amount(plan.signup, plan, ui)}${extra ? ` + ${extra}` : ''}`] : null,
          plan.invite != null ? [ui.invite, amount(plan.invite, plan, ui)] : null,
          [ui.daily, daily],
        ].filter(Boolean)
      : []),
    [ui.state, state],
    snap?.models?.length
      ? [ui.models, snap.models.map((m) => m.name).join(', ')]
      : site.modelsSummary
        ? [ui.models, site.modelsSummary]
        : null,
    route.state === 'oauth' ? [ui.signup, interpolate(ui.oauth, { providers: route.oauth.join(' / ') })] : null,
    [ui.updated, date(snap?.staleFrom ?? snap?.checkedAt, ui)],
    site.remarks ? [ui.remarks, copy.remarks] : null,
  ].filter(Boolean);
  const warnings = [
    shut ? ui.closed : null,
    snap?.probeBlocked ? ui.blocked : null,
    snap?.dataStale || snap?.modelsSource === 'cached' ? interpolate(ui.cached, { at: date(snap.staleFrom ?? snap.checkedAt, ui) }) : null,
  ].filter(Boolean);
  return { site, snap, copy, plan, sub, route, shut, first, daily, state, facts, warnings };
}

function views(sites, live, catalog) {
  const byId = new Map((live?.sites ?? []).map((s) => [s.id, s]));
  return activeSites(sites).map((site) => siteView(site, byId.get(site.id), catalog));
}

function totalsText(items, ui) {
  const total = usdTotals(items.filter((v) => acceptsNew(v.snap)).map((v) => v.plan));
  return interpolate(ui.total, { amount: `$${total.total}`, count: total.count });
}

function markdownTable(headers, rows) {
  return [
    `| ${headers.map(md).join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...rows.map((row) => `| ${row.join(' | ')} |`),
  ].join('\n');
}

function endpoints(v) {
  return Object.entries(v.site.endpoints ?? {})
    .filter(([, url]) => url)
    .map(([protocol, url]) => [protocol === 'anthropic' ? 'Anthropic Base URL' : 'OpenAI Base URL', url]);
}

function siteMarkdown(v, { meta, catalog }) {
  const ui = catalog.ui;
  const lines = [
    `## ${v.site.name}`,
    '',
    `> **${ui.whyRecommend}:** ${v.copy.summary}`,
    '',
    `- **${ui.bestFor}:** ${v.copy.bestFor} | **${ui.threshold}:** ${v.copy.threshold}`,
    ...v.facts.map(([label, value], i) => `- **${label}:** ${i === 0 && v.shut ? `~~${value}~~` : value}`),
    '',
    `[${v.shut ? ui.visitClosed : ui.visit}](${v.site.signupUrl}) · [${ui.details}](${meta.pagesUrl}${language(catalog.locale).path}sites/${v.site.id}/)`,
    '',
    `### ${ui.requirements}`,
    '',
    v.copy.registration,
    '',
    ...(v.site.inviteCode ? [`**${ui.inviteCode}: \`${v.site.inviteCode}\`**`, ''] : []),
    `### ${ui.notes}`,
    '',
    v.copy.notes,
    '',
    ...endpoints(v).map(([label, url]) => `- ${label}: \`${url}\``),
  ];
  return lines.join('\n');
}

export function renderLocalizedReadme({ meta, sites, live, catalog }) {
  const ui = catalog.ui;
  const items = views(sites, live, catalog);
  const rows = items.map((v) => {
    const models = v.snap?.models?.length
      ? v.snap.models.slice(0, 4).map((m) => `\`${m.name}\``).join(' · ')
      : v.site.modelsSummary
        ? `**${md(v.site.modelsSummary)}**`
        : ui.unpublished;
    const cta = `[**${md(v.shut ? ui.visitClosed : ui.visit)} →**](${v.site.signupUrl})${v.site.inviteCode ? `<br><sub>Code: \`${v.site.inviteCode}\`</sub>` : ''}`;
    return [
      `[**${md(v.site.name)}**](${v.site.signupUrl})<br><sub>${md(v.copy.threshold)}</sub>`,
      cta,
      `${v.shut ? `~~${md(v.first)}~~` : `**${md(v.first)}**`}<br><sub>${md(v.daily)}</sub>`,
      models,
      md(v.copy.summary),
    ];
  });
  return [
    `# ${ui.title}`,
    '',
    readmeLanguages(catalog.locale),
    '',
    ui.tagline,
    '',
    items.map((v) => `[**👉 ${v.site.name}**](${v.site.signupUrl})`).join(' · '),
    '',
    `[${ui.website}](${meta.pagesUrl}${language(catalog.locale).path}) · [${ui.repository}](${meta.repoUrl})`,
    '',
    ...communityReadme(meta, ui),
    ui.intro,
    '',
    `**${ui.updated}:** ${date(live?.generatedAt, ui)}`,
    '',
    `## ${ui.overview}`,
    '',
    markdownTable([ui.site, ui.visit, ui.firstDay, ui.models, ui.whyRecommend], rows),
    '',
    `**${totalsText(items, ui)}**`,
    '',
    ui.totalsNote,
    '',
    `## ${ui.quickstart}`,
    '',
    ...ui.steps.map((s, i) => `${i + 1}. ${s}`),
    '',
    ...items.map((v) => siteMarkdown(v, { meta, catalog })),
    '',
    `## ${ui.safety}`,
    '',
    ...ui.disclaimer.map((s) => `- ${s}`),
    '',
    `## ${ui.maintenance}`,
    '',
    ui.maintenanceNote,
    '',
  ].join('\n');
}

function factsHtml(v) {
  return `<dl class="kv">${v.facts
    .map(([label, value], i) => `<dt>${esc(label)}</dt><dd>${i === 0 ? `<b${v.shut ? ' class="struck"' : ''}>${esc(value)}</b>` : esc(value)}</dd>`)
    .join('')}</dl>`;
}

export function renderLocalizedHome({ meta, sites, live, css, catalog }) {
  const ui = catalog.ui;
  const items = views(sites, live, catalog);
  const prefix = language(catalog.locale).path;
  const body = `<main class="localized">
    <header class="hero">${communityBanner(meta, ui, '../')}
      <aside class="announce"><strong>📣 ${esc(ui.submitTitle)}</strong><span>${esc(ui.submitText)}</span>
      ${link(`${meta.repoUrl}/issues/new/choose`, ui.submit)}</aside>
      <h1>${esc(ui.title)}</h1><p class="sub">${esc(ui.tagline)}</p>
      ${paragraph(ui.intro)}
      <div class="pills"><span class="pill">${esc(ui.updated)}: <b>${esc(date(live?.generatedAt, ui))}</b></span></div>
      <p><strong>${esc(totalsText(items, ui))}</strong></p>
      <div class="quick-links" aria-label="Direct Links">${items
        .map((v) => `<a class="quick-link" href="${esc(v.site.signupUrl)}" target="_blank" rel="noopener">👉 ${esc(v.site.name)} <small>${esc(v.first)}</small></a>`)
        .join('')}</div>
    </header>
    <section aria-labelledby="overview"><h2 id="overview">${esc(ui.overview)}</h2>
      ${paragraph(ui.totalsNote)}${paragraph(ui.dataNote)}
      <div class="grid">${items
        .map(
          (v) => `<article class="card${v.shut ? ' shut' : ''}" id="${esc(v.site.id)}">
        <h3>${link(`sites/${v.site.id}/`, v.site.name)}</h3>
        <div class="rec-box"><strong>${esc(ui.whyRecommend)}:</strong> ${esc(v.copy.summary)}
          <div class="rec-meta"><span>🎯 ${esc(v.copy.bestFor)}</span><span>🔑 ${esc(v.copy.threshold)}</span></div>
        </div>
        ${factsHtml(v)}
        ${v.warnings.map((s) => paragraph(s, 'notice')).join('')}
        ${renderClientTabs(v.site, v.snap, { compact: true })}
        <div class="mt-auto"></div>
        <a class="btn btn-primary" href="${esc(v.site.signupUrl)}" target="_blank" rel="noopener">${esc(v.shut ? ui.visitClosed : ui.visit)} →</a>
        <a class="btn btn-ghost" href="sites/${esc(v.site.id)}/">${esc(ui.details)} →</a>
      </article>`,
        )
        .join('')}</div>
    </section>
    <section><h2>${esc(ui.quickstart)}</h2>${list(ui.steps, 'ol')}</section>
    </main>${COPY_SCRIPT}`;
  return pageShell({
    meta,
    css,
    live,
    locale: catalog.locale,
    copy: ui,
    base: '../',
    current: prefix,
    languagePath: '',
    title: ui.title,
    desc: ui.tagline,
    canonical: `${meta.pagesUrl}${prefix}`,
    body,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: ui.title,
        inLanguage: catalog.locale,
        numberOfItems: items.length,
        itemListElement: items.map((v, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: v.site.name,
          description: v.copy.summary,
          url: `${meta.pagesUrl}${prefix}sites/${v.site.id}/`,
        })),
      },
    ],
  });
}

export function renderLocalizedSite({ meta, site, snap, live, css, catalog }) {
  const ui = catalog.ui;
  const prefix = language(catalog.locale).path;
  const canonical = `${meta.pagesUrl}${prefix}sites/${site.id}/`;
  if (isArchived(site)) {
    return pageShell({
      meta,
      css,
      live,
      locale: catalog.locale,
      copy: ui,
      base: '../../../',
      current: prefix,
      title: `${site.id} — ${ui.archive}`,
      desc: ui.archiveNote,
      canonical,
      noindex: true,
      body: `<main class="localized"><header class="hero"><h1>${esc(site.id)}</h1>
        <p>${esc(ui.archive)} · ${esc(archivedAt(site) ?? '')}</p></header>${paragraph(ui.archiveNote)}
        <p>${link(`${meta.pagesUrl}sites/${site.id}/`, ui.sourceZh)}</p></main>`,
    });
  }
  const v = siteView(site, snap, catalog);
  const body = `<main class="localized">
    <header class="hero"><p class="crumb">${link('../../', ui.overview)} / ${esc(site.name)}</p>
      <h1>${esc(site.name)}</h1>
      <div class="rec-box" style="max-width:740px;margin:0 auto 20px;text-align:left">
        <strong>${esc(ui.whyRecommend)}:</strong> ${esc(v.copy.summary)}
        <div class="rec-meta"><span>🎯 ${esc(v.copy.bestFor)}</span><span>🔑 ${esc(v.copy.threshold)}</span></div>
      </div>
      <a class="btn btn-primary" href="${esc(v.site.signupUrl)}" target="_blank" rel="noopener">${esc(v.shut ? ui.visitClosed : ui.visit)} →</a>
      ${v.warnings.map((s) => paragraph(s, 'notice')).join('')}</header>
    <section><h2>${esc(ui.firstDay)}</h2>${factsHtml(v)}</section>
    <section><h2>${esc(ui.requirements)}</h2>${paragraph(v.copy.registration)}
      ${site.inviteCode ? `<p class="notice">${esc(ui.inviteCode)}: <code>${esc(site.inviteCode)}</code></p>` : ''}</section>
    <section><h2>${esc(ui.notes)}</h2>${paragraph(v.copy.notes)}</section>
    <section><h2>${esc(ui.setup)}</h2>${paragraph(ui.setupNote)}${renderClientTabs(site, snap, { compact: false })}</section>
    <section><h2>${esc(ui.sourceZh)}</h2><p>${link(`${meta.pagesUrl}sites/${site.id}/`, ui.sourceZh)}</p></section>
    </main>${COPY_SCRIPT}`;
  return pageShell({
    meta,
    css,
    live,
    locale: catalog.locale,
    copy: ui,
    base: '../../../',
    current: prefix,
    languagePath: `sites/${site.id}/`,
    title: `${site.name} — ${ui.title}`,
    desc: v.copy.summary,
    canonical,
    body,
    jsonLd: [breadcrumb(meta, [{ name: ui.title, url: `${meta.pagesUrl}${prefix}` }, { name: site.name, url: canonical }])],
  });
}
