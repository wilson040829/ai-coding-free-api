/**
 * 额度计算与单位口径：美元站单独合计，站内刀/积分/人民币不混加。
 */
const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);

const UNITS = {
  usd: { prefix: '$', suffix: '' },
  cny: { prefix: '¥', suffix: '' },
  point: { prefix: '', suffix: ' 积分' },
  tokens: { prefix: '', suffix: ' tokens' },
  mtok: { prefix: '', suffix: 'M tokens' },
  'site-usd': { prefix: '', suffix: ' 站内刀' },
};

export const DEFAULT_UNIT = 'usd';
const unitStyle = (unit) => UNITS[unit] ?? { prefix: '', suffix: ` ${unit}` };
export const KNOWN_UNITS = Object.keys(UNITS);

export function creditPlan(site, snap) {
  const c = site?.credits ?? {};
  const signup = num(c.signup);
  const signupLabel = c.signupLabel || '注册';
  const signupExtra = signup != null && num(c.signupExtra?.amount) != null
    ? { amount: num(c.signupExtra.amount), unit: c.signupExtra.unit ?? DEFAULT_UNIT, label: c.signupExtra.label || '' }
    : null;
  const invite = num(c.invite);
  const checkin = num(c.dailyCheckin);
  const pool = num(c.dailyQuota);
  const approx = Boolean(c.approx);
  const unit = c.unit ?? DEFAULT_UNIT;

  const daily = checkin ?? pool;
  const resets = checkin == null && pool != null;

  const parts = [signup, invite].filter((n) => n != null);
  const base = parts.length ? parts.reduce((a, b) => a + b, 0) : null;
  const firstDay = base != null || daily != null ? (base ?? 0) + (daily ?? 0) : null;
  const sources = [signup, invite, daily].filter((n) => n != null).length;

  return {
    name: site?.name ?? null,
    unit,
    signup,
    signupLabel,
    signupExtra,
    invite,
    daily,
    resets,
    approx,
    note: c.note || null,
    dailyNote: c.dailyNote || null,
    base,
    sources,
    firstDay,
    apiInvite: snap?.inviteeBonusUsd ?? null,
    inviter: snap?.inviterBonusUsd ?? null,
  };
}

export function usd(n, approx = false, unit = DEFAULT_UNIT) {
  if (n == null) return null;
  const { prefix, suffix } = unitStyle(unit);
  return `${approx ? '≈' : ''}${prefix}${n}${suffix}`;
}

export function firstDayLabel(plan) {
  const primary = usd(plan.firstDay, plan.approx, plan.unit);
  if (primary == null) return null;
  return `${primary}${plan.signupExtra ? ` + ${usd(plan.signupExtra.amount, false, plan.signupExtra.unit)}${plan.signupExtra.label ? ` ${plan.signupExtra.label}` : ''}` : ''}`;
}

export function perDay(plan) {
  if (plan.daily == null) return plan.dailyNote ?? null;
  return `${usd(plan.daily, plan.approx, plan.unit)}/天${plan.resets ? '（重置）' : ''}`;
}

export function breakdown(plan) {
  const items = [
    plan.signup != null ? `${plan.signupLabel ?? '注册'} ${usd(plan.signup, false, plan.unit)}${plan.signupExtra ? ` + ${usd(plan.signupExtra.amount, false, plan.signupExtra.unit)}${plan.signupExtra.label ? ` ${plan.signupExtra.label}` : ''}` : ''}` : null,
    plan.invite != null ? `通道加赠 ${usd(plan.invite, false, plan.unit)}` : null,
    plan.daily != null ? `${plan.resets ? '每日额度池' : '首签'} ${usd(plan.daily, plan.approx, plan.unit)}` : null,
  ].filter(Boolean);
  if (items.length > 1) return items.join(' + ');
  if (items.length !== 1) return null;
  return plan.resets ? `${items[0]}（每天重置，不累积）` : items[0];
}

export function usdTotals(plans) {
  const inUsd = plans.filter((p) => p.unit === DEFAULT_UNIT && p.firstDay != null);
  return {
    count: inUsd.length,
    best: Math.max(0, ...inUsd.map((p) => p.firstDay ?? 0)),
    total: inUsd.reduce((sum, p) => sum + (p.firstDay ?? 0), 0),
    resetting: inUsd.some((p) => p.resets),
    others: plans.filter((p) => p.unit !== DEFAULT_UNIT && p.firstDay != null),
  };
}

export function othersNote(others) {
  if (!others?.length) return null;
  return others.map((p) => `${p.name ?? '该站'} 另发 ${firstDayLabel(p)}${p.signupLabel && p.signupLabel !== '注册' ? `（${p.signupLabel}）` : ''}`).join('，');
}

export function auditCredits(sites, live) {
  const byId = new Map((live?.sites ?? []).map((s) => [s.id, s]));
  const warns = [];
  for (const site of sites) {
    const plan = creditPlan(site, byId.get(site.id));
    if (plan.unit === DEFAULT_UNIT && plan.invite != null && plan.apiInvite != null && plan.invite !== plan.apiInvite) {
      warns.push(`${site.name}：sites.json 登记邀请额度 ${usd(plan.invite)}，但站点接口现在返回 ${usd(plan.apiInvite)}`);
    }
    if (!KNOWN_UNITS.includes(plan.unit)) {
      warns.push(`${site.name}：credits.unit = ${plan.unit} 不在已知单位里`);
    }
    if (site.credits?.dailyCheckin && site.credits?.dailyQuota) {
      warns.push(`${site.name}：dailyCheckin 与 dailyQuota 同时填了，请只留一个`);
    }
    if (plan.firstDay == null && !plan.note) warns.push(`${site.name}：credits 没填`);
  }
  return warns;
}
