#!/usr/bin/env bash
set -euo pipefail

REPO_NAME="${1:-ui-pixel-qa-extension}"
REPO_DESC="对比前端原型网页、设计图（PNG/Figma）或 Sketch 画板与实测网页，自动核实样式差值并一键输出 Cursor / Codex / Claude Code 修复清单的本地离线 Chrome 扩展"

if ! command -v gh >/dev/null 2>&1; then
  echo "未检测到 gh CLI，请先执行: brew install gh"
  exit 1
fi

if ! gh auth status >/dev/null 2>&1; then
  echo "当前尚未登录 GitHub CLI，请先执行: gh auth login"
  exit 1
fi

if [ ! -f "release/sketch-web-qa-extension-v1.3.1.zip" ]; then
  npm run release
fi

if gh repo view "$REPO_NAME" >/dev/null 2>&1; then
  FULL_NAME="$(gh repo view "$REPO_NAME" --json nameWithOwner -q .nameWithOwner)"
  git remote remove origin 2>/dev/null || true
  git remote add origin "$(gh repo view "$FULL_NAME" --json url -q .url).git"
  gh repo edit "$FULL_NAME" --description "$REPO_DESC"
  git push -u origin main
else
  gh repo create "$REPO_NAME" --public --description "$REPO_DESC" --source=. --remote=origin --push
  FULL_NAME="$(gh repo view "$REPO_NAME" --json nameWithOwner -q .nameWithOwner)"
fi

gh repo edit "$FULL_NAME" \
  --add-topic chrome-extension \
  --add-topic ui-testing \
  --add-topic visual-regression \
  --add-topic pixel-diff \
  --add-topic cursor \
  --add-topic codex \
  --add-topic claude-code \
  --add-topic vibe-coding \
  --add-topic design-to-code \
  --add-topic frontend

if ! gh release view v1.3.1 --repo "$FULL_NAME" >/dev/null 2>&1; then
  gh release create v1.3.1 release/sketch-web-qa-extension-v1.3.1.zip \
    --repo "$FULL_NAME" \
    --title "UI 像素走查 v1.3.1" \
    --notes "### 亮点更新（v1.3.1）
- **去 Sketch 依赖，三种设计基准零门槛开测**：支持前端原型网页（全属性 DOM 计算样式比对）、设计图（PNG/JPEG/WebP 拖入或粘贴）、以及本机 Sketch MCP 多画板批量入队。
- **AI-Ready 修复清单**：一键复制带页面地址、视口尺寸、精确 DOM 选择器与无歧义目标值的结构化 Markdown，直接粘贴给 Cursor / Codex / Claude Code 精准修复。
- **工程级降噪**：重复列表同类差异合并（标出影响行数）、多栏分区核对、局部组件区域走查、单条误报隐藏/恢复。
- **100% 本地离线隐私**：170 KB 零后端，不上传任何页面数据。

### 安装方式
下载下方 \`sketch-web-qa-extension-v1.3.1.zip\` 解压，打开 Chrome 访问 \`chrome://extensions/\` 开启开发者模式，点击「加载已解压的扩展程序」选择解压目录即可。"
fi

echo "完成！仓库与 Release 信息："
gh repo view "$FULL_NAME" --json url,description -q '"Repo: \(.url)\nDesc: \(.description)"'
gh release view v1.3.1 --repo "$FULL_NAME" --json url -q '"Release: \(.url)"'
