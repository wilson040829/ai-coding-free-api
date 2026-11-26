# 维护与贡献指南

本项目由 `data/sites.json` 与 `data/referrals.json` 驱动，**`README*.md` 与 `docs/`（除 `docs/assets/`）均为脚本生成物，请勿直接手改。**

## 1. 填入或更新你自己的邀请链接

所有推广链接与启用开关集中存放在 [`data/referrals.json`](data/referrals.json)：

```json
{
  "sites": {
    "agentrouter": {
      "enabled": true,
      "signupUrl": "https://agentrouter.org/register?aff=你的邀请码",
      "inviteCode": "",
      "mirrors": ["https://ps.air-outer.com/register?aff=你的邀请码"]
    }
  }
}
```

- 将某站点的 `enabled` 设为 `false`，构建时会自动从页面、README 与探测列表中隐藏该站。
- 改完后在本地跑一遍：

```bash
npm test          # 运行零依赖单元测试
npm run refresh   # 抓取最新状态与模型价格（需联网）
npm run build     # 重新生成中英文 README 与 docs/ 全站
npm run check     # 检查死链并审计邀请链接是否已填全
```

## 2. 首次部署到 GitHub（推荐操作）

1. 在 GitHub 账户 `wilson040829` 下新建公开仓库 **`ai-coding-free-api`**。
2. 仓库简介（Description）与 Topics 建议设置高权重关键词：
   - **Description**：`AI Coding 免费 API 与公益中转站精选导航：Claude Code / Codex / Cursor（推荐理由 · 每日测活 · 额度横评 · 一键配置）`
   - **Topics**：`claude-code`, `codex`, `cursor`, `free-api`, `ai-coding`, `new-api`, `anthropic-api`, `openai-api`, `llm-gateway`, `free-credits`
3. 推送代码：

```bash
git init
git add .
git commit -m "feat: 初始化 AI Coding Free API 精选导航"
git branch -M main
git remote add origin https://github.com/wilson040829/ai-coding-free-api.git
git push -u origin main
```

4. 开启 **GitHub Pages**：`Settings → Pages → Source` 选 **Deploy from a branch**，分支 `main`、目录 `/docs`。
5. 开启 **Actions 写权限**：`Settings → Actions → General → Workflow permissions` 勾选 **Read and write permissions**，以允许每 6 小时自动提交刷新结果。
