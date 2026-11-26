import { blankSnapshot, probeUrl } from './newapi.mjs';

export function relayState(res) {
  if (res?.ok) return { ok: true, error: null };
  if (Number(res?.status) === 401) return { ok: true, error: null };
  const status = Number(res?.status);
  return { ok: false, error: res?.error ?? (status ? `HTTP ${status}` : 'unreachable') };
}

export async function probeRelay(site, get = probeUrl) {
  const res = await get(site.statusApi);
  const { ok, error } = relayState(res);

  return blankSnapshot(site, {
    apiOk: ok,
    pricingOk: false,
    latencyMs: res?.ms ?? null,
    error,
  });
}
