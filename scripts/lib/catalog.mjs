/**
 * 公共数据加载器：统一读取 data/sites.json 与 data/referrals.json，合并启用站点与推广链接。
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { applyReferrals } from './referrals.mjs';

export async function readJson(filePath, fallback = null) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

export async function loadCatalog(rootDir) {
  const sitesData = JSON.parse(await readFile(path.join(rootDir, 'data', 'sites.json'), 'utf8'));
  const referralsData = await readJson(path.join(rootDir, 'data', 'referrals.json'), null);
  return applyReferrals(sitesData, referralsData);
}
