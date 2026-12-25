#!/usr/bin/env bash
set -euo pipefail

REPO_NAME="${1:-pixdiff}"
REPO_DESC="PixDiff (UI 像素走查): 100% local Chrome side-panel extension for pixel & DOM UI QA against HTML prototypes, PNG/Figma exports, or Sketch artboards, exporting AI-ready fix checklists for Cursor / Codex / Claude Code."

if ! command -v gh >/dev/null 2>&1; then
  echo "未检测到 gh CLI，请先执行: brew install gh"
  exit 1
fi

if ! gh auth status >/dev/null 2>&1; then
  echo "当前尚未登录 GitHub CLI，请先执行: gh auth login"
  exit 1
fi

if [ ! -f "release/pixdiff-v1.3.2.zip" ]; then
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

if ! gh release view v1.3.2 --repo "$FULL_NAME" >/dev/null 2>&1; then
  gh release create v1.3.2 release/pixdiff-v1.3.2.zip \
    --repo "$FULL_NAME" \
    --title "PixDiff · UI 像素走查 v1.3.2" \
    --notes "### 亮点更新（v1.3.2）
- **双 HTML 前端原型 DOM 核实**：直接拿本地 HTML 原型或线上旧页作设计基准，全属性核对字号、圆角、颜色与间距，输出 P0/P1/P2 已核实差异。
- **AI-Ready 修复清单**：一键复制带页面地址、视口尺寸、精确 DOM 选择器与无歧义目标值的结构化 Markdown，直接粘贴给 Cursor / Codex / Claude Code 精准修复。
- **工程级降噪**：重复列表同类差异合并、多栏分区核对、局部组件区域走查、单条误报隐藏/恢复。
- **100% 本地离线隐私**：约 175 KB 零后端，不上传任何页面数据。

### 安装
下载下方 \`pixdiff-v1.3.2.zip\` 并解压。打开 Chrome 120 或更高版本，进入 \`chrome://extensions/\`，启用开发者模式，点击「加载已解压的扩展程序」，选择含 \`manifest.json\` 的目录。"
fi

echo "完成！仓库与 Release 信息："
gh repo view "$FULL_NAME" --json url,description -q '"Repo: \(.url)\nDesc: \(.description)"'
gh release view v1.3.2 --repo "$FULL_NAME" --json url -q '"Release: \(.url)"'
