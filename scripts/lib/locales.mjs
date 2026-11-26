/** 语言路由配置：精简为简体中文 + English，兼顾海外搜索流量与维护效率。 */
export const LANGUAGES = [
  { id: 'zh-CN', label: '简体中文', path: '', readme: 'README.md', og: 'zh_CN' },
  { id: 'en', label: 'English', path: 'en/', readme: 'README.en.md', og: 'en_US' },
];
export const TRANSLATED_LANGUAGES = LANGUAGES.filter((l) => l.id !== 'zh-CN');

export function language(id) {
  const result = LANGUAGES.find((l) => l.id === id);
  if (!result) throw new Error(`Unsupported locale: ${id}`);
  return result;
}

const attr = (value) => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function languageNav({ locale = 'zh-CN', base = '', path = '', label = '语言 / Language' } = {}) {
  return `<nav class="languages" aria-label="${attr(label)}">${LANGUAGES.map((l) =>
    `<a href="${attr(base + l.path + path)}" lang="${l.id}" hreflang="${l.id}"${l.id === locale ? ' aria-current="page"' : ''}>${l.label}</a>`,
  ).join('')}</nav>`;
}

export function languageAlternates(pagesUrl, path) {
  const base = (pagesUrl ?? '').replace(/\/?$/, '/');
  return [
    ...LANGUAGES.map((l) => `<link rel="alternate" hreflang="${l.id}" href="${attr(base + l.path + path)}">`),
    `<link rel="alternate" hreflang="x-default" href="${attr(base + path)}">`,
  ].join('\n');
}

export function readmeLanguages(locale = 'zh-CN') {
  return LANGUAGES.map((l) => (l.id === locale ? `**${l.label}**` : `[${l.label}](${l.readme})`)).join(' · ');
}
