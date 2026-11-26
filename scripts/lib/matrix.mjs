import { blankSnapshot, fetchJson } from './newapi.mjs';

export function healthState(res) {
  if (!res?.ok) return { ok: false, error: res?.error ?? 'unreachable' };
  const status = String(res.json?.status ?? '').toLowerCase();
  if (status === 'ok') return { ok: true, error: null };
  return { ok: false, error: status ? `健康检查返回 ${status}` : '健康检查没有 status 字段' };
}

export async function probeMatrix(site, get = fetchJson) {
  const res = await get(site.statusApi);
  const { ok, error } = healthState(res);

  return blankSnapshot(site, {
    apiOk: ok,
    pricingOk: false,
    latencyMs: res?.ms ?? null,
    error,
  });
}
