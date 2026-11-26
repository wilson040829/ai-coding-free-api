import { usd, DEFAULT_UNIT } from './credits.mjs';
import { isArchived, archivedReason } from './archived.mjs';

const num = (v) => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export const MAJOR = new Set([
  'site_added',
  'site_removed',
  'offline',
  'online',
  'invite_change',
  'register_closed',
  'register_open',
  'checkin_on',
  'checkin_off',
  'models_added',
  'models_removed',
  'price_change',
]);

export function priceLabel(m) {
  if (!m) return '—';
  if (m.fixedPrice != null) return `$${m.fixedPrice} / 次`;
  const hasTok = m.inputPerMTok != null || m.outputPerMTok != null;
  if (hasTok) return `$${m.inputPerMTok ?? '—'} 入 / $${m.outputPerMTok ?? '—'} 出（每 1M）`;
  return m.ratio != null ? `倍率 ${m.ratio}` : '—';
}

const priceKey = (m) => [m?.fixedPrice ?? '', m?.inputPerMTok ?? '', m?.outputPerMTok ?? '', m?.ratio ?? ''].join('|');
const listNames = (names, cap = 4) =>
  names.length <= cap ? names.join('、') : `${names.slice(0, cap).join('、')} 等 ${names.length} 个`;
const modelMap = (snap) => new Map((snap?.models ?? []).map((m) => [m.name, m]));

export function diffSite({ prev, next, site, at }) {
  const events = [];
  if (!prev || !next) return events;

  const siteId = next.id ?? prev.id;
  const siteName = site?.name ?? siteId;
  const push = (type, text) =>
    events.push({ at, siteId, siteName, type, text, severity: MAJOR.has(type) ? 'major' : 'minor' });

  if (next.probeBlocked !== true && Boolean(prev.online) !== Boolean(next.online)) {
    if (next.online) push('online', `${siteName} 恢复在线`);
    else push('offline', `${siteName} 探测异常：注册页与公开接口均未响应`);
  }

  if (prev.registerOpen === true && next.registerOpen === false) {
    push('register_closed', `${siteName} 关闭了新用户注册（register_enabled=false）`);
  }
  if (prev.registerOpen === false && next.registerOpen === true) push('register_open', `${siteName} 重新开放注册`);

  if (prev.checkinEnabled === false && next.checkinEnabled === true) push('checkin_on', `${siteName} 开启了每日签到`);
  if (prev.checkinEnabled === true && next.checkinEnabled === false) push('checkin_off', `${siteName} 关闭了每日签到`);

  const invA = num(prev.inviteeBonusUsd);
  const invB = num(next.inviteeBonusUsd);
  if (invA != null && invB != null && invA !== invB) {
    push('invite_change', `${siteName} 邀请注册额度 $${invA} → $${invB}`);
  }

  const irA = num(prev.inviterBonusUsd);
  const irB = num(next.inviterBonusUsd);
  if (irA != null && irB != null && irA !== irB) {
    push('inviter_change', `${siteName} 邀请人奖励 $${irA} → $${irB}`);
  }

  const A = modelMap(prev);
  const B = modelMap(next);
  const added = [...B.keys()].filter((k) => !A.has(k));
  const removed = [...A.keys()].filter((k) => !B.has(k));
  if (added.length) push('models_added', `${siteName} 上线模型：${listNames(added)}`);
  if (removed.length) push('models_removed', `${siteName} 下线模型：${listNames(removed)}`);
  for (const [name, m] of B) {
    const old = A.get(name);
    if (old && priceKey(old) !== priceKey(m)) {
      push('price_change', `${siteName} ${name} 价格 ${priceLabel(old)} → ${priceLabel(m)}`);
    }
  }

  const seen = new Set((prev.announcements ?? []).map((a) => String(a.id ?? a.text)));
  for (const a of next.announcements ?? []) {
    if (seen.has(String(a.id ?? a.text))) continue;
    const text = String(a.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 140);
    if (text) push('announcement', `${siteName} 发布公告：${text}`);
  }

  return events;
}

export function diffSnapshots(prevLive, nextLive, sites = []) {
  const at = nextLive?.generatedAt ?? new Date().toISOString();
  const meta = new Map(sites.map((s) => [s.id, s]));
  const A = new Map((prevLive?.sites ?? []).map((s) => [s.id, s]));
  const B = new Map((nextLive?.sites ?? []).map((s) => [s.id, s]));
  const events = [];

  for (const [id, next] of B) {
    const site = meta.get(id);
    if (!A.has(id)) {
      const c = site?.credits ?? {};
      const amount = (n) => usd(n, false, c.unit ?? DEFAULT_UNIT);
      const bits = [
        c.signup ? `注册送 ${amount(c.signup)}` : null,
        c.invite ? `邀请再加 ${amount(c.invite)}` : null,
        c.dailyCheckin ? `每日签到 ${amount(c.dailyCheckin)}` : null,
        c.dailyQuota ? `每日额度池 ${amount(c.dailyQuota)}` : null,
      ].filter(Boolean);
      events.push({
        at,
        siteId: id,
        siteName: site?.name ?? id,
        type: 'site_added',
        severity: 'major',
        text: `新收录 ${site?.name ?? id}${bits.length ? `：${bits.join('，')}` : c.note ? `：${c.note}` : ''}`,
      });
      continue;
    }
    events.push(...diffSite({ prev: A.get(id), next, site, at }));
  }

  for (const [id] of A) {
    if (B.has(id)) continue;
    events.push({
      at,
      siteId: id,
      siteName: meta.get(id)?.name ?? id,
      type: 'site_removed',
      severity: 'major',
      text: isArchived(meta.get(id))
        ? `移入历史区 ${meta.get(id).name ?? id}：${archivedReason(meta.get(id))}`
        : `移除收录 ${meta.get(id)?.name ?? id}`,
    });
  }

  return events;
}

export const majorOnly = (events) => events.filter((e) => e.severity === 'major');
