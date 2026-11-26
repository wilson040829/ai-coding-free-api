#!/usr/bin/env bash
# 交互式配置 Claude Code / Codex CLI 接入参数（macOS / Linux）。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SITES="$ROOT/data/sites.json"
REFS="$ROOT/data/referrals.json"
LIVE="$ROOT/data/live.json"

command -v node >/dev/null 2>&1 || { echo "需要 Node.js 18+，请先安装：https://nodejs.org"; exit 1; }
[ -f "$SITES" ] || { echo "找不到 $SITES"; exit 1; }

echo "可选直连站点（已合并 data/referrals.json 中的推荐链接）："
node -e '
const fs=require("fs");
const {sites}=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));
let refs={sites:{}}; try{refs=JSON.parse(fs.readFileSync(process.argv[2],"utf8"));}catch{}
const list=sites.filter(s=>!s.archived && refs.sites?.[s.id]?.enabled!==false && (s.endpoints?.anthropic || s.endpoints?.openai));
list.forEach((s,i)=>console.log(`  ${i+1}) ${s.name} — ${s.recommendReason || s.subtitle}`));
' "$SITES" "$REFS"

read -r -p "选择站点编号 [1]: " IDX
IDX="${IDX:-1}"

CFG="$(node -e '
const fs=require("fs");
const {sites}=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));
let refs={sites:{}}; try{refs=JSON.parse(fs.readFileSync(process.argv[2],"utf8"));}catch{}
let live={sites:[]}; try{live=JSON.parse(fs.readFileSync(process.argv[3],"utf8"));}catch{}
const list=sites.filter(s=>!s.archived && refs.sites?.[s.id]?.enabled!==false && (s.endpoints?.anthropic || s.endpoints?.openai));
const s=list[Number(process.argv[4])-1];
if(!s){console.error("编号无效");process.exit(1);}
const ref=refs.sites?.[s.id]||{};
const signup=ref.signupUrl || s.signupUrl;
const code=ref.inviteCode ?? s.inviteCode ?? "";
const snap=(live.sites||[]).find(x=>x.id===s.id);
const model=snap?.defaults?.claude || "claude-sonnet-4-5";
process.stdout.write([s.name, s.endpoints?.anthropic || "", s.endpoints?.openai || "", model, signup, code].join("\n"));
' "$SITES" "$REFS" "$LIVE" "$IDX")"
{ IFS= read -r NAME; IFS= read -r ANTH_BASE; IFS= read -r OAI_BASE; IFS= read -r MODEL; IFS= read -r SIGNUP; IFS= read -r INV_CODE; } <<< "$CFG"

unsafe() { case "$1" in *[\"\$\`\\[:space:]]*) return 0 ;; *) return 1 ;; esac; }

echo
echo "站点：$NAME"
echo "推荐注册领额度：$SIGNUP"
if [ -n "$INV_CODE" ]; then echo "注册必填邀请码：$INV_CODE"; fi
echo

if [ -z "$ANTH_BASE" ]; then
  echo "该站仅提供 OpenAI 兼容接口（Base URL: $OAI_BASE），请在 Cursor / Codex CLI 中填入。"
  exit 0
fi

read -r -s -p "粘贴该站后台创建的 API Key: " KEY; echo
[ -n "$KEY" ] || { echo "Key 不能为空"; exit 1; }
if unsafe "$KEY"; then echo "Key 包含非法空白或引号，请重新复制"; exit 1; fi

read -r -p "模型名 [$MODEL]: " M; MODEL="${M:-$MODEL}"
if unsafe "$MODEL"; then echo "模型名包含非法字符"; exit 1; fi

snippet() {
  printf '\n# >>> ai-coding-free-api: %s >>>\nexport ANTHROPIC_BASE_URL="%s"\nexport ANTHROPIC_AUTH_TOKEN="%s"\nexport ANTHROPIC_MODEL="%s"\n# <<< ai-coding-free-api: %s <<<' \
    "$NAME" "$ANTH_BASE" "$1" "$MODEL" "$NAME"
}
MASK="${KEY:0:4}****${KEY: -4}"

case "${SHELL:-}" in
  */zsh) RC="$HOME/.zshrc" ;;
  */fish) RC="" ;;
  *) RC="$HOME/.bashrc" ;;
esac

echo
echo "将写入以下配置（Key 已打码）："
snippet "$MASK"; echo; echo
if [ -n "$RC" ]; then
  read -r -p "写入 $RC ？之前写入的同区块会被替换 [y/N] " OK
  if [[ "${OK:-N}" =~ ^[Yy]$ ]]; then
    if [ -f "$RC" ] && grep -q '^# >>> ai-coding-free-api' "$RC"; then
      cp "$RC" "$RC.ai-coding-free-api.bak"
      awk '
        /^# >>> ai-coding-free-api/ { if (inblk) printf "%s", buf; buf = held $0 ORS; held = ""; inblk = 1; next }
        inblk && /^# <<< ai-coding-free-api/ { inblk = 0; buf = ""; next }
        inblk { buf = buf $0 ORS; next }
        /^$/ { printf "%s", held; held = $0 ORS; next }
        { printf "%s", held; held = ""; print }
        END { printf "%s", held; if (inblk) printf "%s", buf }
      ' "$RC.ai-coding-free-api.bak" > "$RC"
    fi
    snippet "$KEY" >> "$RC"; echo >> "$RC"
    echo "已写入 ${RC}，执行 source ${RC} 后生效。"
  fi
fi

echo
echo "临时生效命令："
echo "  export ANTHROPIC_BASE_URL=\"$ANTH_BASE\" ANTHROPIC_AUTH_TOKEN=\"<你的Key>\" ANTHROPIC_MODEL=\"$MODEL\""
echo "然后运行： claude"
