export function compact(live) {
  return {
    at: live?.generatedAt ?? new Date().toISOString(),
    sites: Object.fromEntries(
      (live?.sites ?? []).map((s) => [
        s.id,
        {
          up: Boolean(s.online),
          blocked: s.probeBlocked === true,
          models: s.models?.length ?? 0,
          latency: s.latencyMs ?? null,
        },
      ]),
    ),
  };
}

export const EMPTY_HISTORY = { updatedAt: null, samples: [] };

export function appendSample(history, live, { limit = 1500 } = {}) {
  const samples = [...(history?.samples ?? [])];
  const sample = compact(live);
  const idx = samples.findIndex((s) => s.at === sample.at);
  const added = idx < 0;
  if (added) samples.push(sample);
  else samples[idx] = sample;
  samples.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  return {
    history: { updatedAt: sample.at, samples: samples.slice(-limit) },
    added,
    sample,
  };
}

export function ciBaseline(prev, history) {
  const samples = history?.samples ?? [];
  if (!prev || !samples.length) return prev;
  const lastUp = new Map();
  for (const s of [...samples].sort((a, b) => String(a.at).localeCompare(String(b.at)))) {
    for (const [id, r] of Object.entries(s.sites ?? {})) lastUp.set(id, Boolean(r?.up));
  }
  return {
    ...prev,
    sites: (prev.sites ?? []).filter((s) => lastUp.has(s.id)).map((s) => ({ ...s, online: lastUp.get(s.id) })),
  };
}

const dayOf = (iso) => String(iso ?? '').slice(0, 10);

export function recent(history, days = 7, now = Date.now()) {
  const from = now - days * 86_400_000;
  return (history?.samples ?? []).filter((s) => {
    const t = new Date(s.at).getTime();
    return Number.isFinite(t) && t >= from;
  });
}

export function uptime(history, siteId, days = 7, now = Date.now()) {
  const rows = recent(history, days, now).map((s) => s.sites?.[siteId]).filter(Boolean);
  const total = rows.length;
  const up = rows.filter((r) => r.up).length;
  const blocked = rows.filter((r) => r.blocked).length;
  return {
    total,
    up,
    blocked,
    enough: total >= 4,
    ratio: total ? up / total : null,
    percent: total ? Math.round((up / total) * 1000) / 10 : null,
  };
}

export function byDay(history, siteId, days = 7, now = Date.now()) {
  const buckets = new Map();
  for (let i = days - 1; i >= 0; i -= 1) {
    buckets.set(new Date(now - i * 86_400_000).toISOString().slice(0, 10), { up: 0, total: 0, blocked: 0 });
  }
  for (const s of recent(history, days, now)) {
    const b = buckets.get(dayOf(s.at));
    const r = s.sites?.[siteId];
    if (!b || !r) continue;
    b.total += 1;
    if (r.up) b.up += 1;
    if (r.blocked) b.blocked += 1;
  }
  return [...buckets.entries()].map(([date, b]) => ({
    date,
    ...b,
    ratio: b.total ? b.up / b.total : null,
  }));
}

export function coverage(history) {
  const s = history?.samples ?? [];
  if (!s.length) return { samples: 0, from: null, to: null, days: 0 };
  const from = s[0].at;
  const to = s[s.length - 1].at;
  const days = Math.max(0, (new Date(to).getTime() - new Date(from).getTime()) / 86_400_000);
  return { samples: s.length, from, to, days: Math.round(days * 10) / 10 };
}
