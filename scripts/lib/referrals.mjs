/**
 * 集中式邀请链接配置与占位符注入（data/referrals.json + data/sites.json）。
 *
 * 设计目的：
 * 1. 让维护者只需编辑 data/referrals.json 即可切换所有站点的启用状态、邀请链接与邀请码；
 * 2. 所有文案（中文 sites.json、英文 locales/en.json、README、落地页、quickstart）统一从这里拿最终数据，
 *    绝不在翻译或脚本里硬编码任何第三方邀请参数。
 */

const REF_PARAM_KEYS = ['aff', 'ref', 'inviteCode', 'code', 'i', 'start'];

/** 从邀请链接中提取可识别的邀请参数摘要（如 `aff=xxx` 或 `start=inv_xxx`）。 */
export function extractInviteParam(signupUrl) {
  if (!signupUrl) return '';
  try {
    const u = new URL(signupUrl);
    for (const k of REF_PARAM_KEYS) {
      const v = u.searchParams.get(k);
      if (v) return `${k}=${v}`;
    }
    const redirect = u.searchParams.get('redirect');
    if (redirect) {
      const m = /(?:inviteCode|aff|ref|code)=([^&]+)/i.exec(redirect);
      if (m) return `inviteCode=${m[1]}`;
    }
    const pathMatch = /^\/(?:s|invite)\/([A-Za-z0-9_-]+)$/i.exec(u.pathname);
    if (pathMatch) return `s=${pathMatch[1]}`;
    return u.search ? u.search.replace(/^\?/, '') : '';
  } catch {
    return '';
  }
}

/** 构造用于中文/英文字符串插值的上下文。 */
export function referralContext(site) {
  const inviteCode = site.inviteCode ? String(site.inviteCode).trim() : '';
  const inviteParam = extractInviteParam(site.signupUrl);
  return {
    inviteCode,
    inviteParam,
    inviteSuffix: '',
    inviteCodeSuffix: inviteCode ? `（填码 ${inviteCode}）` : '',
    inviteSuffixEn: '',
    inviteCodeSuffixEn: inviteCode ? ` (code: ${inviteCode})` : '',
  };
}

function interpolateValue(val, ctx) {
  if (typeof val === 'string') {
    return val.replace(/\{(inviteCode|inviteParam|inviteSuffix|inviteCodeSuffix|inviteSuffixEn|inviteCodeSuffixEn)\}/g, (_, k) => ctx[k] ?? '');
  }
  if (Array.isArray(val)) return val.map((item) => interpolateValue(item, ctx));
  if (val && typeof val === 'object') {
    return Object.fromEntries(Object.entries(val).map(([k, v]) => [k, interpolateValue(v, ctx)]));
  }
  return val;
}

/**
 * 将 data/referrals.json 合并到 data/sites.json：
 * - enabled === false 的站点会被过滤（不参与渲染、探测与校验）
 * - signupUrl / inviteCode / mirrors 按站点 ID 覆盖
 * - 为文案插值 {inviteSuffix} / {inviteCodeSuffix} 等变量
 */
export function applyReferrals(sitesData, referralsData = null) {
  const refSites = referralsData?.sites ?? {};
  const merged = [];

  for (const rawSite of sitesData?.sites ?? []) {
    const ref = refSites[rawSite.id];
    if (ref?.enabled === false) continue;

    const site = structuredClone(rawSite);
    if (ref?.signupUrl) site.signupUrl = ref.signupUrl;
    if (ref && Object.hasOwn(ref, 'inviteCode')) {
      site.inviteCode = ref.inviteCode ? String(ref.inviteCode).trim() : null;
    }
    if (Array.isArray(ref?.mirrors) && Array.isArray(site.mirrors)) {
      site.mirrors = site.mirrors.map((m, i) => ({
        ...m,
        signupUrl: ref.mirrors[i] || m.signupUrl,
      }));
    }

    const ctx = referralContext(site);
    const interpolated = interpolateValue(site, ctx);
    interpolated._inviteParam = ctx.inviteParam;
    merged.push(interpolated);
  }

  return {
    meta: sitesData.meta,
    sites: merged,
  };
}

/** 检查哪些启用站尚未填写专属邀请参数，在 build / check 时提示维护者。 */
export function auditReferrals(sites) {
  const warnings = [];
  for (const s of sites) {
    if (s.archived || s.noAffiliateLink) continue;
    const param = extractInviteParam(s.signupUrl);
    if (!param && !s.inviteCode) {
      warnings.push(`${s.name} (${s.id})：当前为官网裸链，请在 data/referrals.json 填入你的专属邀请链接/邀请码`);
    }
  }
  return warnings;
}
