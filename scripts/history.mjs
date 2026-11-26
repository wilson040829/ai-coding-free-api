#!/usr/bin/env node
/**
 * 归档可用性历史 + 生成变动日志。默认仅在 CI 中写入，本地加 --local 可强制写入。
 */
import { writeFile, mkdir } from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadCatalog, readJson } from './lib/catalog.mjs';
import { diffSnapshots, majorOnly } from './lib/diff.mjs';
import { appendSample, ciBaseline, EMPTY_HISTORY } from './lib/history.mjs';
import { groupByDay, renderChangelogMd, renderReleaseNotes, summarize } from './lib/changelog.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const p = (...s) => path.join(ROOT, ...s);
const BACKFILL = process.argv.includes('--backfill');
const EVENT_CAP = 1000;

if (!BACKFILL && process.env.GITHUB_ACTIONS !== 'true' && !process.argv.includes('--local')) {
  console.log('· 本地运行默认跳过写入历史与变动日志（避免本地网络差异污染监控历史）；推送后由 CI 自动写入，或加 --local 强制写入。');
  process.exit(0);
}

const git = (args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

const { meta, sites } = await loadCatalog(ROOT);
const live = await readJson(p('data', 'live.json'));
if (!live) throw new Error('找不到 data/live.json，先跑 `npm run refresh`');

const initialEvents = (snapshot) => diffSnapshots({ sites: [] }, snapshot, sites);

let history = (await readJson(p('data', 'history.json'))) ?? EMPTY_HISTORY;
let events = (await readJson(p('data', 'changelog.json')))?.events ?? [];
let fresh = [];

if (BACKFILL) {
  history = EMPTY_HISTORY;
  events = [];
  const shas = git(['log', '--reverse', '--format=%H', '--', 'data/live.json']).split('\n').filter(Boolean);
  let prev = null;
  let walked = 0;
  for (const sha of shas) {
    let snap;
    try {
      snap = JSON.parse(git(['show', `${sha}:data/live.json`]));
    } catch {
      continue;
    }
    if (!snap?.generatedAt || snap.generatedAt === prev?.generatedAt) continue;
    events.push(...(prev ? diffSnapshots(prev, snap, sites) : initialEvents(snap)));
    history = appendSample(history, snap).history;
    prev = snap;
    walked += 1;
  }
  if (prev && live.generatedAt !== prev.generatedAt) {
    events.push(...diffSnapshots(prev, live, sites));
    history = appendSample(history, live).history;
  } else if (!prev) {
    events.push(...initialEvents(live));
    history = appendSample(history, live).history;
  }
  console.log(`✔ 回填完成：${walked} 版快照，共 ${events.length} 条变动`);
} else {
  let prev = null;
  try {
    prev = JSON.parse(git(['show', 'HEAD:data/live.json']));
  } catch {
    console.warn('⚠ 无 HEAD 历史快照（首次提交），记录初始收录事件。');
  }
  const seen = new Set(events.map((e) => `${e.at}|${e.siteId}|${e.type}|${e.text}`));
  const base = prev ? ciBaseline(prev, history) : history.samples.length ? null : { sites: [] };
  if (base) {
    fresh = diffSnapshots(base, live, sites).filter((e) => !seen.has(`${e.at}|${e.siteId}|${e.type}|${e.text}`));
    events.push(...fresh);
  }
  const r = appendSample(history, live);
  history = r.history;
  console.log(`✔ 历史样本 ${history.samples.length} 条；本次新增变动 ${fresh.length} 条`);
}

events.sort((a, b) => String(b.at).localeCompare(String(a.at)));
events = events.slice(0, EVENT_CAP);

await writeFile(p('data', 'history.json'), `${JSON.stringify(history)}\n`, 'utf8');
await writeFile(p('data', 'changelog.json'), `${JSON.stringify({ updatedAt: live.generatedAt, events }, null, 0)}\n`, 'utf8');
await writeFile(p('CHANGELOG.md'), `${renderChangelogMd({ meta, groups: groupByDay(events) })}\n`, 'utf8');

const major = majorOnly(BACKFILL ? [] : fresh);
if (major.length) {
  const stamp = (live.generatedAt ?? new Date().toISOString()).replace(/[-:]/g, '').replace(/T(\d{4}).*/, '-$1');
  const tag = `data-${stamp}`;
  const title = summarize(major);
  await mkdir(p('.tmp'), { recursive: true });
  await writeFile(p('.tmp', 'release-notes.md'), `${renderReleaseNotes({ meta, events: major, live })}\n`, 'utf8');
  await writeFile(p('.tmp', 'notify.json'), `${JSON.stringify({ tag, title, events: major })}\n`, 'utf8');
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `major=${major.length}\ntag=${tag}\ntitle=${title.replace(/\n/g, ' ')}\n`);
  }
} else {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'major=0\n');
}
