import { blankSnapshot, fetchJson } from './newapi.mjs';

export function sub2apiState(res) {
  if (!res?.ok) return { ok: false, error: res?.error ?? 'unreachable' };
  const payload = res.json;
  if (payload?.code !== 0 || typeof payload?.data !== 'object' || payload.data === null || Array.isArray(payload.data)) {
    return { ok: false, error: `返回 code=${payload?.code ?? '缺失'}（${payload?.message ?? '无 message'}）` };
  }
  return { ok: true, error: null };
}

export async function probeSub2Api(site, get = fetchJson) {
  const res = await get(site.statusApi);
  const { ok, error } = sub2apiState(res);

  const snapshot = blankSnapshot(site, {
    apiOk: ok,
    pricingOk: false,
    latencyMs: res?.ms ?? null,
    error,
  });
  if (!ok) return snapshot;

  const d = res.json.data;
  snapshot.systemName = typeof d.site_name === 'string' && d.site_name.trim() ? d.site_name : null;
  snapshot.version = typeof d.version === 'string' && d.version.trim() ? d.version : null;
  snapshot.registerOpen = typeof d.registration_enabled === 'boolean' ? d.registration_enabled : null;
  snapshot.passwordRegister = snapshot.registerOpen;
  snapshot.topupEnabled = typeof d.payment_enabled === 'boolean' ? d.payment_enabled : null;
  snapshot.loginMethods = [
    d.github_oauth_enabled && 'GitHub',
    d.google_oauth_enabled && 'Google',
    d.linuxdo_oauth_enabled && 'LinuxDO',
    d.dingtalk_oauth_enabled && '钉钉',
    (d.wechat_oauth_enabled || d.wechat_oauth_open_enabled || d.wechat_oauth_mp_enabled) && '微信',
    d.oidc_oauth_enabled && (d.oidc_oauth_provider_name ? `OIDC（${d.oidc_oauth_provider_name}）` : 'OIDC'),
    d.passkey_enabled && 'Passkey',
    '账号密码',
  ].filter(Boolean);
  return snapshot;
}
