#!/usr/bin/env node
/**
 * 将重要变动推送到 Telegram 频道（未配置环境变量时静默跳过）。
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadCatalog, readJson } from './lib/catalog.mjs';
import { icon } from './lib/changelog.mjs';
import { telegramText } from './lib/telegram.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const token = process.env.TELEGRAM_BOT_TOKEN;
const chat = process.env.TELEGRAM_CHAT_ID;

if (!token || !chat) {
  console.log('· 未配置 TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID，跳过推送。');
  process.exit(0);
}

const payload = await readJson(path.join(ROOT, '.tmp', 'notify.json'), null);
if (!payload?.events?.length) {
  console.log('· 本次无重要变动，跳过推送。');
  process.exit(0);
}

const { meta } = await loadCatalog(ROOT);
const text = telegramText({ meta, events: payload.events, icon });

const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    chat_id: chat,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  }),
});

if (!res.ok) {
  console.error(`✘ 推送失败：HTTP ${res.status}`);
  process.exitCode = 1;
} else {
  console.log(`✔ 已推送 ${payload.events.length} 条变动到 Telegram。`);
}
