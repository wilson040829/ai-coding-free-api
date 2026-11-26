export const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const EVENT_LIMIT = 12;

export function telegramText({ meta = {}, events = [], icon = () => '', limit = EVENT_LIMIT } = {}) {
  const shown = events.slice(0, limit);
  const rest = events.length - shown.length;
  return [
    `<b>${esc(meta.title)} · 变动</b>`,
    '',
    ...shown.map((e) => `${icon(e.type)} ${esc(e.text)}`),
    rest > 0 ? `… 另有 ${rest} 项` : null,
    '',
    `<a href="${esc(`${meta.pagesUrl}changelog/`)}">完整变动日志</a> · <a href="${esc(meta.repoUrl)}">GitHub</a>`,
  ]
    .filter((l) => l !== null)
    .join('\n');
}
