# Chrome Web Store 上架提审材料（v1.4.0 · PixDiff）

直接复制以下内容到 Chrome Web Store Developer Dashboard 即可提审。

## 1. 基础信息
- **扩展名称**：PixDiff · UI 像素走查
- **分类**：Developer Tools（开发者工具）
- **语言**：中文（简体），扩展内支持简体中文与 English
- **一句话简介（132 字内）**：
  对比 HTML 原型、Figma 桌面端选区、设计图或 Sketch 画板与实测网页，本地检查 UI 差异并复制带 DOM 定位的 AI 修复清单。支持中英文。
- **Short Description (English, optional for en locale)**：
  Check pages locally against HTML, Figma selections, images or Sketch artboards. Copy AI fixes with DOM selectors.

## 2. 详细描述
PixDiff · UI 像素走查是一款默认 100% 本地离线运行的开发者侧栏扩展，帮助前端开发、UI 设计师和 AI 编程用户快速核对网页还原度，并直接生成可交给 Cursor / Codex / Claude Code 执行的像素级修复指令。

核心功能：
1. 四种设计基准：Figma 本机 MCP 选区的文字和控件样式、前端原型网页（全属性 DOM 计算样式比对）、设计图（PNG/JPEG/WebP 拖入或粘贴）以及本机 Sketch MCP 多画板批量入队。
2. AI-Ready 修复清单：一键复制带语义 DOM 选择器、可用的 React / Vue 开发态组件与文件位置、视口尺寸与「设计值 → 实测值（改为 目标值）」的结构化 Markdown，直接粘贴给 Coding Agent 精准修改。
3. 工程级降噪：自动合并重复列表同类差异、支持多栏分区核对、局部组件区域走查、长页自动分片与一键隐藏/恢复误报。
4. 洋葱皮与离线报告：内置不拦截点击的洋葱皮叠图工具，支持导出可断网打开的 HTML 走查报告。
5. 隐私优先：默认全程在浏览器本地运行，不上传任何页面数据；仅在用户主动配置自定义模型并手动触发「AI 深度复核」时才发送压缩截图至指定模型服务。
6. 语言与反馈：界面、修复指令及离线报告支持中英文。用户主动点击仓库、Issues 或隐私政策链接时在新标签页打开 GitHub。

## 3. 单一用途声明（Single Purpose）
- **中文**：在浏览器侧栏中将设计基准（原型网页、Figma 选区、设计图或 Sketch 画板）与当前待测网页进行本地视觉与样式比对，并输出差异报告与修复清单。
- **English (Recommended for CWS Review)**：Compare a user-provided design baseline (HTML prototype tab, Figma selection, PNG/JPEG/WebP image, or local Sketch artboard) against the active webpage in the Chrome Side Panel to highlight visual/CSS differences and export local fix checklists.

## 4. 权限用途说明（Permission Justifications — 建议直接贴英文给审核员）
- **sidePanel**：
  Displays the design baseline, verified UI difference list, onion-skin controls, and local inspection history inside Chrome's Side Panel without obstructing the target webpage.
- **activeTab**：
  Captures the visible viewport screenshot and reads computed CSS styles of the active tab only when the user explicitly clicks the extension icon or triggers an inspection.
- **scripting**：
  Reads DOM styles, semantic selectors and available React/Vue development source locations without changing framework state. Injects local inspection scripts and toggleable visual highlight/onion-skin overlays into the active tab when the user runs a QA check or selects a local region.
- **storage**：
  Stores user preferences, hidden false-positive filters, and optional user-configured model settings locally on the device (`chrome.storage.local`).
- **host_permissions (`localhost` / `127.0.0.1` / `file:///var/folders/*`)**：
  Connects to local Sketch MCP (port 31126) and Figma Desktop MCP (`http://127.0.0.1:3845/mcp`, port configurable). For the selected Figma frame, PixDiff calls get_metadata and get_screenshot, plus get_design_context for available text and control styles. It never executes generated code or follows asset links. File access is used for local temporary Sketch exports.
- **optional_host_permissions (`https://*/*`)**：
  Requested only if the user explicitly configures a custom OpenAI-compatible API endpoint and grants permission to that specific domain for optional AI deep review. No external hosts are accessed by default.

## 5. 隐私政策（Privacy Policy）
- **独立隐私政策文件**：仓库根目录 `PRIVACY.md`（公开推送后，将 GitHub 仓库的 `PRIVACY.md` 链接填入 Chrome Web Store 的 Privacy Policy URL 字段）。
- **数据使用勾选**：按实际数据处理如实填写，区分默认本地处理、用户主动分享和可选 AI 复核的截图传输。

## v1.4.0 验收路径

- 工具栏打开侧栏，在设置切换语言。使用 HTML 基准比对后核对语义选择器、复制清单和离线 HTML 报告。生产环境可能没有组件路径。
- 可选 Figma 验收需要支持桌面 MCP 的席位。在 Figma Desktop 按 `Shift + D` 进入开发模式，右栏开启 Desktop MCP 后选中一个画板。侧栏选择「Figma 本机 MCP」拉取画板，核对文字样式及可可靠匹配的控件圆角、背景、边框和单层外阴影。圆角计数表示已核对数与读取数，一致项不生成差异卡片。可用带入场动画的长页检查相邻标签、多行正文和卡片内图形。跨宽度的展示区与插图尺寸只列入待确认，不写入 AI 修复指令。无可靠匹配时退回图片比对，差异需人工确认。无服务时可改用 PNG 或网页。
- GitHub 按钮打开仓库，设置底部提供 Issues、隐私政策和 Commind 预告。

## 6. 视觉素材与安装包
1. **商店截图（必需，至少 2 张，严格 `1280×800` PNG，无透明通道）**：
   - `docs/assets/screenshot-1-visual-diff.png`：双 HTML 走查实拍，左侧标出差异，右侧显示 3 张已核实卡片（2 条 P1、1 条 P2）。
   - `docs/assets/screenshot-2-ai-handoff.png`：侧栏「已复制」状态与粘贴到本地 Markdown 预览页的修复指令。
2. **小型宣传图块（推荐，`440×280` PNG，无透明通道）**：
   - `docs/assets/promo-small-440x280.png`：简洁高对比的「UI 像素走查 · 100% 本地离线 · AI-Ready 修复清单」封面图。
3. **README 顶部动图/演示图**：
   - `docs/assets/demo.gif`（约 19 秒），从网页基准走查到粘贴 AI 修复指令。
4. **安装包**：
   - `release/pixdiff-v1.4.0.zip`（运行 `npm run release` 产物）。
