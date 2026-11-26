import { blankSnapshot, fetchJson } from './newapi.mjs';

const SERVICES = {
  isAuthCodex: 'Codex',
  isAuthClaude: 'Claude Code',
  isAuthClaude2api: 'Claude API',
  isAuthGemini: 'Gemini',
  isAuthGrok: 'Grok',
  isAuthSora: 'Sora',
  isAuthMidjourney: 'Midjourney',
  isAuthImageVideo: '图片 / 视频',
  isEnableFreeChatgpt: '免费 ChatGPT',
};

const LOGINS = {
  isEnableMailRegister: '邮箱',
  isEnableGitHubLogin: 'GitHub',
  isEnableGoogleLogin: 'Google',
  isEnableLinuxDoLogin: 'LinuxDO',
  isEnableWechatLogin: '微信',
  isEnableQQLogin: 'QQ',
};

const labels = (dict, data) => Object.entries(dict).filter(([k]) => data?.[k] === true).map(([, label]) => label);
const payload = (res) => (res.ok && res.json?.code === 1 ? res.json.data ?? null : null);
const sibling = (url, name) => (url ? String(url).replace(/[^/]+$/, name) : null);

export async function probeVibeCode(site, get = fetchJson) {
  const [cfgRes, loginRes] = await Promise.all([
    get(site.statusApi),
    get(sibling(site.statusApi, 'getLoginConfig')),
  ]);

  const cfg = payload(cfgRes);
  const login = payload(loginRes);

  const snapshot = blankSnapshot(site, {
    apiOk: Boolean(cfg),
    pricingOk: false,
    latencyMs: cfgRes.ms ?? null,
    error: cfg ? null : cfgRes.error ?? cfgRes.json?.msg ?? '接口未开放',
  });

  Object.assign(snapshot, {
    systemName: cfg?.siteName ?? login?.siteName ?? null,
    version: login?.backendVersion ?? null,
    registerOpen: typeof login?.isEnableRegister === 'boolean' ? login.isEnableRegister : null,
    passwordRegister: typeof login?.isEnableMailRegister === 'boolean' ? login.isEnableMailRegister : null,
    services: labels(SERVICES, cfg),
    loginMethods: labels(LOGINS, login),
    announcements: login?.notice?.trim()
      ? [{ id: null, date: null, text: login.notice.replace(/\s+/g, ' ').trim().slice(0, 220) }]
      : [],
  });

  return snapshot;
}
