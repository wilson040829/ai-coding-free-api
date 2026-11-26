/**
 * 落地页公用外壳：head / 导航 / 页脚 / JSON-LD / 交互脚本（Tab 切换 + 一键复制 + 筛选工作台）。
 */
import { language, languageNav, languageAlternates } from './locales.mjs';

export const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export function fmt(iso) {
  if (!iso) return '未知';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '未知';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC`;
}

export const NAV = [
  { href: '', label: '精选导航' },
  { href: 'compare/', label: '按次 vs 按量' },
  { href: 'status/', label: '可用性监控' },
  { href: 'changelog/', label: '变动日志' },
];

function navBar(base, current, locale, copy) {
  const links = copy
    ? [
        { href: language(locale).path, label: copy.overview },
        { href: 'compare/', label: copy.compareZh },
        { href: 'status/', label: copy.statusZh },
        { href: 'changelog/', label: copy.historyZh },
      ]
    : NAV;
  const items = links.map((n) => {
    const active = n.href === current;
    return `<a class="navlink${active ? ' active' : ''}" href="${esc(base + n.href)}">${esc(n.label)}</a>`;
  });
  return `<nav class="nav${copy ? ' localized-nav' : ''}"><div class="wrap navrow">${items.join('')}<span class="navspace"></span><a class="navlink" href="${esc(
    `${base}feed.xml`,
  )}">${esc(copy?.feedZh ?? 'Atom 订阅')}</a></div></nav>`;
}

const ld = (data) =>
  JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

const FAVICON = `data:image/svg+xml,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>" +
    "<stop offset='0' stop-color='#7c5cff'/><stop offset='1' stop-color='#22d3ee'/></linearGradient></defs>" +
    "<rect width='64' height='64' rx='16' fill='url(#g)'/><path d='M37 8 16 37h13l-3 19 22-29H35z' fill='#fff'/></svg>",
)}`;

const OG_IMAGE = { path: 'assets/og.png', width: 1200, height: 630 };

export function pageShell({
  meta,
  css,
  title,
  desc,
  canonical,
  base = '',
  current = '',
  jsonLd = [],
  body,
  live,
  noindex = false,
  locale = 'zh-CN',
  copy = null,
  languagePath = null,
}) {
  const lang = language(locale);
  const feed = `${meta.pagesUrl}feed.xml`;
  const ogImage = `${(meta.pagesUrl ?? '').replace(/\/?$/, '/')}${OG_IMAGE.path}`;
  return `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#090b10">
<meta name="color-scheme" content="dark">
<link rel="icon" href="${FAVICON}">
${noindex ? '<meta name="robots" content="noindex,follow">' : ''}
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="keywords" content="${esc(copy ? [copy.title, 'Claude Code', 'Codex', 'Cursor', 'Free API'].join(',') : (meta.keywords ?? []).join(','))}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(meta.title)}">
<meta property="og:locale" content="${lang.og}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(ogImage)}">
<meta property="og:image:width" content="${OG_IMAGE.width}">
<meta property="og:image:height" content="${OG_IMAGE.height}">
<meta property="og:image:alt" content="${esc(`${meta.title}：${meta.tagline}`)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${esc(ogImage)}">
<link rel="canonical" href="${esc(canonical)}">
<link rel="alternate" type="application/atom+xml" title="${esc(copy?.historyZh ?? '变动日志')}" href="${esc(feed)}">
${languagePath !== null ? languageAlternates(meta.pagesUrl, languagePath) : ''}
${jsonLd.length ? `<script type="application/ld+json">${ld(jsonLd.length === 1 ? jsonLd[0] : jsonLd)}</script>` : ''}
${css ? `<style>\n${css}</style>` : `<link rel="stylesheet" href="${esc(base)}assets/style.css">`}
</head>
<body>
${navBar(base, current, locale, copy)}
<div class="wrap">
${languageNav({ locale, base, path: languagePath ?? '', label: copy?.language })}
${body}
  <footer>
    ${
      copy
        ? `<h2>${esc(copy.safety)}</h2><ul>${copy.disclaimer.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
    <p>${esc(copy.updated)}: ${esc(live?.generatedAt ? fmt(live.generatedAt) : copy.unknown)} · <a href="${esc(meta.repoUrl)}">${esc(copy.repository)}</a> · <a href="${esc(feed)}">${esc(copy.feedZh)}</a></p>`
        : `
    <ul>
      <li>本页包含<strong>邀请链接</strong>，部分站点的额外新手奖励仅在通过邀请链接注册时发放。</li>
      <li>本站仅做技术聚合与推荐整理，与各站点无隶属关系；公益站政策和可用性可能随时变动。</li>
      <li>请勿将公司机密代码、生产私钥提交至第三方公益中转站，重要项目请使用官方 API。</li>
      <li>请遵守服务条款，切勿批量注册小号或滥用额度。</li>
    </ul>
    <p>数据快照：${esc(fmt(live?.generatedAt))} · 由 <a href="${esc(meta.repoUrl)}">${esc(
            meta.repoUrl.replace(/^https:\/\//, ''),
          )}</a> 自动生成 · <a href="${esc(feed)}">Atom 订阅</a></p>`
    }
  </footer>
</div>
</body>
</html>
`;
}

/** 通用交互脚本：配置 Tab 切换 + 一键复制代码 + 一键复制邀请码 */
export const COPY_SCRIPT = `<script>
(function () {
  function copyText(text, btn, okLabel) {
    var orig = btn.textContent;
    function done(msg) {
      btn.textContent = msg;
      setTimeout(function () { btn.textContent = orig; }, 1800);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(okLabel); }, function () { fallback(); });
    } else {
      fallback();
    }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
      done(ok ? okLabel : '请手动复制');
    }
  }

  document.querySelectorAll('.copy').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var pre = btn.previousElementSibling;
      if (pre) copyText(pre.innerText, btn, '已复制 ✓');
    });
  });

  document.querySelectorAll('.copy-code').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var code = btn.getAttribute('data-copy');
      if (code) copyText(code, btn, '已复制 ✓');
    });
  });

  document.querySelectorAll('.tab-group').forEach(function (group) {
    var btns = group.querySelectorAll('.tab-btn');
    var panels = group.querySelectorAll('.tab-panel');
    btns.forEach(function (btn, idx) {
      btn.addEventListener('click', function () {
        btns.forEach(function (b) { b.classList.remove('active'); b.setAttribute('aria-selected', 'false'); });
        panels.forEach(function (p) { p.classList.remove('active'); });
        btn.classList.add('active');
        btn.setAttribute('aria-selected', 'true');
        if (panels[idx]) panels[idx].classList.add('active');
      });
    });
  });
})();
</script>`;

export function breadcrumb(meta, trail) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((t, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: t.name,
      item: t.url,
    })),
  };
}

export function faqLd(pairs) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: pairs.map(([q, a]) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a },
    })),
  };
}
