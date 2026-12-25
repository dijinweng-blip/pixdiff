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

if [ ! -f "release/sketch-web-qa-extension-v1.3.2.zip" ]; then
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
  gh release create v1.3.2 release/sketch-web-qa-extension-v1.3.2.zip \
    --repo "$FULL_NAME" \
    --title "UI 像素走查 v1.3.2" \
    --notes "### 亮点更新（v1.3.2）
- 修复网页原型误用图片比对的问题，支持核对 DOM 样式并复制带选择器和目标值的 AI 修复指令。
- 更新双 HTML 实拍截图和操作演示。55 项自动化测试通过。
- 个人与企业可免费用于内部工作和付费项目。转售、收费分发、对外商业集成或将插件功能作为收费服务提供，须事先获得书面授权。详见随包 LICENSE。

### 安装方式
下载下方 \`sketch-web-qa-extension-v1.3.2.zip\` 解压，打开 Chrome 访问 \`chrome://extensions/\` 开启开发者模式，点击「加载已解压的扩展程序」选择解压目录即可。"
fi

echo "完成！仓库与 Release 信息："
gh repo view "$FULL_NAME" --json url,description -q '"Repo: \(.url)\nDesc: \(.description)"'
gh release view v1.3.2 --repo "$FULL_NAME" --json url -q '"Release: \(.url)"'
