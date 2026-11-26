import { pickPreferred, looksFiltered, STALE_WARN_HOURS } from './newapi.mjs';

export const FRESH_ALWAYS = new Set([
  'id',
  'checkedAt',
  'apiOk',
  'pricingOk',
  'latencyMs',
  'error',
  'signup',
  'mirrors',
]);

export function meaningful(v) {
  if (v == null) return false;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === 'string') return v.trim() !== '';
  if (typeof v === 'object') return Object.values(v).some(meaningful);
  return true;
}

const statusFromError = (error) => Number(/^HTTP (\d{3})$/.exec(error ?? '')?.[1]) || null;

export function probeFiltered(fresh) {
  const api = { ok: fresh.apiOk, status: statusFromError(fresh.error) ?? 200, error: fresh.error };
  const failures = [api, fresh.signup].filter((r) => r && !r.ok);
  return failures.length > 0 && failures.every(looksFiltered);
}

const hoursSince = (iso) => {
  const t = new Date(iso ?? '').getTime();
  return Number.isFinite(t) ? (Date.now() - t) / 3_600_000 : Infinity;
};

export function mergeSnapshot(fresh, old) {
  const out = { ...(old ?? {}) };
  const reused = [];

  for (const [k, v] of Object.entries(fresh)) {
    if (FRESH_ALWAYS.has(k) || meaningful(v) || !meaningful(old?.[k])) out[k] = v;
    else reused.push(k);
  }

  if (reused.includes('models')) out.modelsSource = 'cached';
  out.defaults = {
    claude: pickPreferred(out.models, /^claude/i),
    openai: pickPreferred(out.models, /^(gpt|o\d|glm|deepseek|qwen|kimi)/i) ?? pickPreferred(out.models, /./) ?? null,
  };

  const answered = Boolean(fresh.apiOk || fresh.signup?.ok);
  const dataFrom = old?.staleFrom ?? old?.checkedAt ?? null;
  out.probeBlocked =
    !answered && probeFiltered(fresh) && old?.online === true && hoursSince(dataFrom) <= STALE_WARN_HOURS;
  out.online = answered || out.probeBlocked;
  out.dataStale = reused.length > 0;
  out.staleFrom = reused.length ? dataFrom : null;
  out.staleFields = reused;
  return out;
}
