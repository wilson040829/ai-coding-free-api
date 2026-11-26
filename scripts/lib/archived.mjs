/**
 * 归档站点（已下线/长期不可用）的统一处理。
 */
export const isArchived = (site) => Boolean(site?.archived);

export const activeSites = (sites) => (sites ?? []).filter((s) => !isArchived(s));

export const archivedSites = (sites) =>
  (sites ?? [])
    .filter(isArchived)
    .sort((a, b) => String(b.archived?.at ?? '').localeCompare(String(a.archived?.at ?? '')));

export const archivedAt = (site) => site?.archived?.at || null;
export const archivedReason = (site) => site?.archived?.reason || '站点已不可用';
