#!/usr/bin/env node
/**
 * 读取 data/sites.json + data/referrals.json + data/*.json，生成 README*.md 与 docs/ 全站。
 */
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadCatalog, readJson } from './lib/catalog.mjs';
import { renderReadme } from './lib/render-readme.mjs';
import { renderHtml } from './lib/render-html.mjs';
import { renderSitePage } from './lib/render-site-page.mjs';
import { renderComparePage, renderStatusPage, renderChangelogPage } from './lib/render-aux-pages.mjs';
import { groupByDay, renderAtom } from './lib/changelog.mjs';
import { EMPTY_HISTORY } from './lib/history.mjs';
import { auditCredits } from './lib/credits.mjs';
import { auditReferrals } from './lib/referrals.mjs';
import { activeSites, archivedSites } from './lib/archived.mjs';
import { TRANSLATED_LANGUAGES } from './lib/locales.mjs';
import { validateCatalog, renderLocalizedReadme, renderLocalizedHome, renderLocalizedSite } from './lib/render-localized.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const p = (...s) => path.join(ROOT, ...s);

const { meta, sites: allSites } = await loadCatalog(ROOT);
if (!allSites.length) throw new Error('没有启用的站点，请检查 data/sites.json 与 data/referrals.json');

const sites = activeSites(allSites);
const dead = archivedSites(allSites);
if (dead.length) console.warn(`📦 ${dead.length} 个站点已归档：${dead.map((s) => s.name).join('、')}`);

const live = await readJson(p('data', 'live.json'), { generatedAt: null, sites: [] });
const history = await readJson(p('data', 'history.json'), EMPTY_HISTORY);
const changelog = await readJson(p('data', 'changelog.json'), { events: [] });
const groups = groupByDay(changelog.events ?? []);

const catalogs = await Promise.all(
  TRANSLATED_LANGUAGES.map(async (locale) => {
    const catalog = JSON.parse(await readFile(p('data', 'locales', `${locale.id}.json`), 'utf8'));
    if (catalog.locale !== locale.id) throw new Error(`Locale mismatch: ${locale.id}`);
    return catalog;
  }),
);
const reference = catalogs.find((c) => c.locale === 'en');
for (const catalog of catalogs) validateCatalog(catalog, reference, allSites);

for (const w of auditCredits(sites, live)) console.warn(`⚠ ${w}`);
for (const w of auditReferrals(sites)) console.warn(`ℹ ${w}`);

await writeFile(p('README.md'), renderReadme({ meta, sites: allSites, live, groups, history }), 'utf8');

const css = await readFile(p('docs', 'assets', 'style.css'), 'utf8');
const byId = new Map((live.sites ?? []).map((s) => [s.id, s]));

const write = async (rel, content) => {
  await mkdir(path.dirname(p('docs', rel)), { recursive: true });
  await writeFile(p('docs', rel), content.replace(/[ \t]+$/gm, ''), 'utf8');
};

await rm(p('docs', 'sites'), { recursive: true, force: true });
for (const locale of TRANSLATED_LANGUAGES) {
  await rm(p('docs', locale.path, 'sites'), { recursive: true, force: true });
}

await write('index.html', renderHtml({ meta, sites: allSites, live, css, groups, history }));
await write('.nojekyll', '');

for (const site of allSites) {
  await write(
    `sites/${site.id}/index.html`,
    renderSitePage({
      meta,
      site,
      snap: byId.get(site.id),
      live,
      css,
      history,
      siblings: sites
        .filter((s) => s.id !== site.id)
        .map(({ id, name, subtitle, recommendReason }) => ({ id, name, subtitle, recommendReason })),
    }),
  );
}

await write('compare/index.html', renderComparePage({ meta, sites, live, css }));
await write('status/index.html', renderStatusPage({ meta, sites, live, css, history }));
await write('changelog/index.html', renderChangelogPage({ meta, groups, live, css, siteIds: sites.map((s) => s.id) }));
await write('feed.xml', renderAtom({ meta, groups, updated: changelog.updatedAt ?? live.generatedAt }));

for (const locale of TRANSLATED_LANGUAGES) {
  const catalog = catalogs.find((c) => c.locale === locale.id);
  const args = { meta, sites: allSites, live, css, catalog };
  await writeFile(p(locale.readme), renderLocalizedReadme(args), 'utf8');
  await write(`${locale.path}index.html`, renderLocalizedHome(args));
  for (const site of allSites) {
    await write(
      `${locale.path}sites/${site.id}/index.html`,
      renderLocalizedSite({
        ...args,
        site,
        snap: byId.get(site.id),
      }),
    );
  }
}

const base = meta.pagesUrl?.replace(/\/?$/, '/') ?? '';
const day = (live.generatedAt ?? new Date().toISOString()).slice(0, 10);
const urls = [
  { loc: base, freq: 'daily', pri: '1.0' },
  { loc: `${base}compare/`, freq: 'weekly', pri: '0.8' },
  { loc: `${base}status/`, freq: 'daily', pri: '0.7' },
  { loc: `${base}changelog/`, freq: 'daily', pri: '0.7' },
  ...sites.map((s) => ({ loc: `${base}sites/${s.id}/`, freq: 'daily', pri: '0.9' })),
  ...TRANSLATED_LANGUAGES.flatMap((locale) => [
    { loc: `${base}${locale.path}`, freq: 'daily', pri: '0.9' },
    ...sites.map((s) => ({ loc: `${base}${locale.path}sites/${s.id}/`, freq: 'daily', pri: '0.8' })),
  ]),
];

await write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${base}sitemap.xml\n`);
await write(
  'sitemap.xml',
  [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map(
      (u) =>
        `  <url><loc>${u.loc}</loc><lastmod>${day}</lastmod><changefreq>${u.freq}</changefreq><priority>${u.pri}</priority></url>`,
    ),
    '</urlset>',
    '',
  ].join('\n'),
);

console.log(`✔ README.md + ${catalogs.length} 种翻译已生成（${sites.length} 个精选站点）`);
console.log(`✔ docs/ 已生成 ${urls.length} 个页面 + feed.xml + sitemap.xml`);
