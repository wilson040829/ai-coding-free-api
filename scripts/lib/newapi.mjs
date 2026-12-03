/**
 * 抓取 New API / One API 系列站点的公开信息（零依赖，Node 18+ 原生 fetch）。
 */
export const PROJECT_URL = 'https://github.com/wilson040829/ai-coding-free-api';
const UA = `ai-coding-free-api/1.0 (+${PROJECT_URL})`;
const LINK_UA = `ai-coding-free-api/1.0 link-check (+${PROJECT_URL})`;
const TIMEOUT_MS = 20_000;
const RETRIES = 2;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function describeFetchError(err) {
  if (err?.name === 'AbortError' || err?.name === 'TimeoutError') return 'timeout';
  const message = String(err?.message || err);
  const cause = err?.cause?.code ?? err?.cause?.message;
  return cause && !message.includes(cause) ? `${message} (${cause})` : message;
}

async function fetchOnce(url) {
  const started = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': UA, accept: 'application/json' },
      signal: ctrl.signal,
      redirect: 'follow',
    });
    const ms = Date.now() - started;
    const text = await res.text();
    if (!res.ok) return { ok: false, status: res.status, ms, error: `HTTP ${res.status}` };
    try {
      return { ok: true, status: res.status, ms, json: JSON.parse(text) };
    } catch {
      return { ok: false, status: res.status, ms, error: 'invalid json' };
    }
  } catch (err) {
    return { ok: false, ms: Date.now() - started, error: describeFetchError(err) };
  } finally {
    clearTimeout(timer);
  }
}

export function isHttpsUrl(url) {
  try {
    return new URL(String(url)).protocol === 'https:';
  } catch {
    return false;
  }
}

export async function fetchJson(url) {
  if (!url) return { ok: false, error: 'no url' };
  if (!isHttpsUrl(url)) return { ok: false, status: 0, error: '只允许 https 出网' };
  let last = { ok: false, error: 'unreachable' };
  for (let i = 0; i <= RETRIES; i += 1) {
    if (i) await sleep(1500 * i);
    last = await fetchOnce(url);
    if (last.ok) return { ...last, attempts: i + 1 };
  }
  return { ...last, attempts: RETRIES + 1 };
}

export async function probeUrl(url, { ua = LINK_UA, retries = RETRIES, backoffMs = 1500, fetchImpl = fetch } = {}) {
  if (!url) return null;
  if (!isHttpsUrl(url)) return { status: 0, ok: false, ms: 0, error: '只允许 https 出网', attempts: 0 };
  let last = null;
  for (let i = 0; i <= retries; i += 1) {
    if (i) await sleep(backoffMs * i);
    const started = Date.now();
    try {
      const res = await fetchImpl(url, {
        method: 'GET',
        redirect: 'follow',
        headers: { 'user-agent': ua },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      return { status: res.status, ok: res.ok, ms: Date.now() - started, attempts: i + 1 };
    } catch (err) {
      last = { status: 0, ok: false, ms: Date.now() - started, error: describeFetchError(err), attempts: i + 1 };
    }
  }
  return last;
}

export const RATIO_USD_PER_MTOK = 2;

function money(n) {
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 1000) / 1000;
}

function normalizeAnnouncements(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((a) => a && typeof a.content === 'string' && a.content.trim())
    .slice(0, 5)
    .map((a) => ({
      id: a.id ?? null,
      date: typeof a.publishDate === 'string' ? a.publishDate.slice(0, 10) : null,
      text: a.content.replace(/\s*\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, 220),
    }));
}

function normalizeModels(pricing) {
  if (!Array.isArray(pricing)) return [];
  return pricing
    .filter((m) => m && m.model_name)
    .map((m) => {
      const ratio = Number(m.model_ratio);
      const compl = Number(m.completion_ratio);
      const fixed = Number(m.model_price) > 0;
      return {
        name: String(m.model_name),
        ratio: Number.isFinite(ratio) ? ratio : null,
        completionRatio: Number.isFinite(compl) ? compl : null,
        fixedPrice: fixed ? Number(m.model_price) : null,
        inputPerMTok: fixed ? null : money(ratio * RATIO_USD_PER_MTOK),
        outputPerMTok: fixed ? null : money(ratio * compl * RATIO_USD_PER_MTOK),
        groups: Array.isArray(m.enable_groups) ? m.enable_groups : [],
        protocols: Array.isArray(m.supported_endpoint_types) ? m.supported_endpoint_types : [],
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

function versionKey(name) {
  return (name.match(/\d+/g) ?? []).map(Number);
}

export function pickPreferred(models, re) {
  const hits = (models ?? []).filter((m) => re.test(m.name));
  if (!hits.length) return null;
  return hits.sort((a, b) => {
    const [x, y] = [versionKey(a.name), versionKey(b.name)];
    for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
      const d = (y[i] ?? -1) - (x[i] ?? -1);
      if (d) return d;
    }
    return a.name.localeCompare(b.name);
  })[0].name;
}

export const STALE_WARN_HOURS = 48;
export const FILTERED_STATUS = new Set([403, 429, 451, 503]);

export function looksFiltered(res) {
  if (!res || res.ok) return false;
  if (FILTERED_STATUS.has(Number(res.status))) return true;
  return Number(res.status) === 200 && res.error === 'invalid json';
}

export function staleHours(snap) {
  if (!snap?.dataStale || !snap.staleFrom) return null;
  const h = (Date.now() - new Date(snap.staleFrom).getTime()) / 3_600_000;
  return Number.isFinite(h) && h > STALE_WARN_HOURS ? Math.round(h) : null;
}

export function blankSnapshot(site, { apiOk, pricingOk, latencyMs, error }) {
  return {
    id: site.id,
    checkedAt: new Date().toISOString(),
    apiOk: Boolean(apiOk),
    pricingOk: Boolean(pricingOk),
    latencyMs: latencyMs ?? null,
    error: error ?? null,
    systemName: null,
    version: null,
    registerOpen: null,
    passwordRegister: null,
    checkinEnabled: null,
    loginMethods: [],
    githubMinAccountAgeDays: null,
    quotaPerUnit: null,
    inviteeBonusUsd: null,
    inviterBonusUsd: null,
    topupEnabled: null,
    services: [],
    announcements: [],
    models: [],
    modelsSource: pricingOk ? 'public-api' : 'login-required',
    defaults: { claude: null, openai: null },
  };
}

/** 根据模型清单挑选 Claude Code (Anthropic) 与 OpenAI 协议的默认示例模型。 */
export function defaultModels(models) {
  return {
    claude:
      pickPreferred(models, /^claude/i) ??
      pickPreferred((models ?? []).filter((m) => m.protocols?.includes('anthropic')), /./) ??
      null,
    openai:
      pickPreferred(models, /^(gpt|o\d|glm|deepseek|qwen|kimi)/i) ??
      pickPreferred(models, /./) ??
      null,
  };
}

export async function probeNewApi(site, get = fetchJson) {
  const [statusRes, pricingRes] = await Promise.all([
    get(site.statusApi),
    site.pricingApi ? get(site.pricingApi) : Promise.resolve({ ok: false, error: 'not public' }),
  ]);

  const snapshot = blankSnapshot(site, {
    apiOk: statusRes.ok,
    pricingOk: pricingRes.ok,
    latencyMs: statusRes.ms ?? null,
    error: statusRes.ok ? null : statusRes.error ?? null,
  });
  snapshot.models = normalizeModels(pricingRes.ok ? pricingRes.json?.data : null);

  const d = statusRes.ok ? statusRes.json?.data ?? {} : {};
  const per = Number(d.quota_per_unit) || null;
  Object.assign(snapshot, {
    systemName: d.system_name ?? null,
    version: d.version ?? null,
    registerOpen: typeof d.register_enabled === 'boolean' ? d.register_enabled : null,
    passwordRegister: typeof d.password_register_enabled === 'boolean' ? d.password_register_enabled : null,
    checkinEnabled: typeof d.checkin_enabled === 'boolean' ? d.checkin_enabled : null,
    githubMinAccountAgeDays: Number(d.github_minimum_account_age_days) || null,
    quotaPerUnit: per,
    inviteeBonusUsd: per && Number(d.quota_for_invitee) ? money(Number(d.quota_for_invitee) / per) : null,
    inviterBonusUsd: per && Number(d.quota_for_inviter) ? money(Number(d.quota_for_inviter) / per) : null,
    topupEnabled: typeof d.enable_online_topup === 'boolean' ? d.enable_online_topup : null,
    announcements: normalizeAnnouncements(d.announcements),
    loginMethods: [
      d.github_oauth && 'GitHub',
      d.linuxdo_oauth && 'LinuxDO',
      d.discord_oauth && 'Discord',
      d.telegram_oauth && 'Telegram',
      d.wechat_login && '微信',
      d.oidc_enabled && 'OIDC',
      d.passkey_login && 'Passkey',
      d.password_login_enabled && '账号密码',
    ].filter(Boolean),
  });

  snapshot.defaults = defaultModels(snapshot.models);

  return snapshot;
}
