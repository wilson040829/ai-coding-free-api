/**
 * 首页卡片与站点详情页共用的多客户端配置 Tab 渲染器。
 */
import { esc } from './layout.mjs';

export function renderClientTabs(site, snap, { compact = false } = {}) {
  const anth = site.endpoints?.anthropic;
  const oai = site.endpoints?.openai;
  const cm = snap?.defaults?.claude ?? site.defaultClaudeModel ?? '<登录后查看可用模型>';
  const om = snap?.defaults?.openai ?? site.defaultOpenaiModel ?? '<登录后查看可用模型>';

  if (!anth && !oai) {
    const steps = site.setup?.steps ?? [];
    const note = site.setup?.note ?? '注册登录后在站内控制台查看 Base URL 与 API Key。';
    return `<p class="desc">${esc(note)}</p>${
      steps.length ? `<ol class="hl">${steps.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>` : ''
    }${
      !compact && site.setup?.dashboardUrl
        ? `<p><a class="btn btn-ghost" href="${esc(site.setup.dashboardUrl)}" target="_blank" rel="noopener">打开控制台 →</a></p>`
        : ''
    }`;
  }

  const tabs = [];
  if (anth) {
    tabs.push({
      label: 'Claude Code (Bash)',
      code: [
        `export ANTHROPIC_BASE_URL=${anth}`,
        'export ANTHROPIC_AUTH_TOKEN=你的_API_Key',
        `export ANTHROPIC_MODEL=${cm}`,
        compact ? 'claude' : 'npm install -g @anthropic-ai/claude-code@latest && claude',
      ].join('\n'),
    });
    tabs.push({
      label: 'PowerShell',
      code: [
        `$env:ANTHROPIC_BASE_URL = "${anth}"`,
        '$env:ANTHROPIC_AUTH_TOKEN = "你的_API_Key"',
        `$env:ANTHROPIC_MODEL = "${cm}"`,
        'claude',
      ].join('\n'),
    });
  }
  if (oai) {
    tabs.push({
      label: 'Codex CLI',
      code: [
        `model = "${om}"`,
        `model_provider = "${site.id}"`,
        '',
        `[model_providers.${site.id}]`,
        `name = "${site.name}"`,
        `base_url = "${oai}"`,
        `env_key = "${site.id.toUpperCase()}_API_KEY"`,
        `wire_api = "${site.wireApi ?? 'chat'}"`,
      ].join('\n'),
    });
    if (!compact) {
      tabs.push({
        label: 'OpenAI / Cursor',
        code: [
          '# 通用客户端 (Cursor / Cherry Studio / OpenAI SDK)',
          `Base URL: ${oai}`,
          'API Key: 站点后台创建的 Key',
          `Model: ${om}`,
        ].join('\n'),
      });
    }
  }

  return `<div class="tab-group">
    <div class="tabs" role="tablist">${tabs
      .map(
        (t, i) =>
          `<button class="tab-btn${i === 0 ? ' active' : ''}" type="button" role="tab" aria-selected="${i === 0}">${esc(t.label)}</button>`,
      )
      .join('')}</div>
    ${tabs
      .map(
        (t, i) =>
          `<div class="tab-panel${i === 0 ? ' active' : ''}"><pre><code>${esc(t.code)}</code></pre><button class="copy" type="button">复制配置</button></div>`,
      )
      .join('')}
  </div>`;
}
