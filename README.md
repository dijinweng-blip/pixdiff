<div align="center">

<a href="./docs/assets/demo.gif">
  <img src="./docs/assets/demo.gif" alt="UI 像素走查实拍演示：网页基准比对、核对按钮样式并复制 AI 修复指令" width="100%" />
</a>

# PixDiff · UI 像素走查

### 专为 AI 编程与前端还原度验收打造的本地像素走查工具

**零后端、默认 100% 本地离线运行的 Chrome 侧栏扩展。**<br/>
拿前端原型网页、Figma 桌面端选区、设计图或 Sketch 画板作基准，自动核实样式差值，一键生成 **Cursor / Codex / Claude Code** 可直接执行的修复指令。

[**→ 立即上手（v1.4.0）**](#快速开始) · [**核心能力**](#你能用它做什么) · [**隐私政策**](./PRIVACY.md) · [**使用许可**](./LICENSE)

**中文** · [English](./README.en.md)

</div>

## 面向 AI 编程时代的“视觉验收闭环”

用 Cursor、Codex 或 Claude Code 写完页面，总觉得和设计稿差了一点却说不清哪里不对？传统肉眼“洋葱皮”耗时且无法量化，云端视觉回归平台又重、慢且必须上传页面。**UI 像素走查**直接寄生在浏览器侧栏里，几秒内完成真实 DOM 与像素级核对，把“哪里不对、改成什么值、对应哪个 DOM 选择器”整理成结构化指令，贴回给你的 Coding Agent 一键改好。

## 为什么选择 UI 像素走查

- 🎨 **四种设计基准，免 Sketch 也能立刻开测。** 支持把任意本地 HTML 原型或线上旧页设为基准（双方真实 DOM 全属性计算样式比对），支持直接拖入/粘贴 Figma、蓝湖、MasterGo 导出的 PNG/JPEG/WebP 设计图，可读取 Figma Desktop MCP 当前选区，也支持直连本机 Sketch MCP（`31126/mcp`）批量入队多画板。
- 🤖 **自带你的 Coding Agent（Bring Your Own Agent）。** 我们不绑定任何付费模型。一键复制带页面地址、视口尺寸、精确 DOM 选择器和无歧义 `设计值 → 实测值（改为 目标值）` 的 Markdown 修复清单，直接交给已在用的 Cursor、Codex 或 Claude Code 修改源码。
- 🎯 **工程级降噪，不刷屏误报。** 内置多栏分区核对、重复列表同类差异合并（标出影响行数）、长页自动分片拼接、组件级局部区域走查，以及单条误报一键隐藏/恢复（自动同步过滤研发清单与离线报告）。
- 🖥️ **100% 本地优先（Local-First）。** 默认全程在浏览器本地计算，不启动本地服务器、不安装 Node 依赖、不上传页面截图到云端、不消耗大模型 Token。
- 📤 **一键导出离线交付件。** 支持导出单文件离线 HTML 报告，断网可直接打开、按 P0/P1/P2 筛选并双图对照，方便发给研发或客户留档。
- 🛡️ **个人与企业免费使用。** 源码公开可审计，企业内部部署、日常工作和付费客户项目均可免费使用。转售、商业集成等用途详见[使用许可](#使用许可与商业授权)。

## 你能用它做什么

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>📐 整页差异核对与定位</h3>
      <ul>
        <li>自动按 P0 / P1 / P2 优先级归类已核实差异</li>
        <li>点击侧栏卡片直接在实测网页高亮对应元素</li>
        <li>重复列表同类样式问题自动折叠并标注影响行数</li>
        <li>单条误报一键隐藏，复制清单与导出报告同步过滤</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🔍 局部组件走查与洋葱皮</h3>
      <ul>
        <li>网页端指选单个组件（<code>↑</code> / <code>↓</code> 调整父级深度，<code>Esc</code> 取消）</li>
        <li>侧栏框选设计基准对应区域，排除整页背景干扰</li>
        <li>0–100% 透明度、混合模式与 X/Y 像素级叠图微调</li>
        <li>洋葱皮覆盖层不拦截页面点击，边看边调样式</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🤖 直连 AI 编程修复闭环</h3>
      <ul>
        <li>一键「复制 AI 修复指令」，输出标准化 Markdown</li>
        <li>精确附带 DOM 选择器与明确修改目标值</li>
        <li>可选配置自定义 OpenAI 兼容接口进行 AI 深度复核</li>
        <li>API Key 仅存本地 <code>chrome.storage.local</code>，无自动重试</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>📄 离线报告与多画板入队</h3>
      <ul>
        <li>单文件离线 HTML 报告，无外部脚本依赖，断网可读</li>
        <li>支持多页面汇总复制研发清单与多页报告导出</li>
        <li>直连本机 Sketch MCP 按文稿/页面批量勾选画板</li>
        <li>支持快捷键 <code>Alt + Shift + Y</code>（Mac 为 <code>⌥⇧Y</code>）秒开侧栏</li>
      </ul>
    </td>
  </tr>
</table>

<p align="center">
  <img src="./docs/assets/screenshot-1-visual-diff.png" alt="整页视觉差异标注与侧栏结果列表" width="49%" />
  <img src="./docs/assets/screenshot-2-ai-handoff.png" alt="从侧栏复制 AI 修复指令并粘贴到 Markdown 预览页" width="49%" />
</p>

## v1.4.0 新增能力

- **Figma 本机 MCP**。在 [Figma 桌面端](https://developers.figma.com/docs/figma-mcp-server/local-server-installation/)打开设计文件，取消选中后按 `Shift + D` 进入 Dev Mode，在右栏启用 Desktop MCP，再选中一个画板。回到 PixDiff，点击「选择设计基准」→「Figma 本机 MCP」，再在待测网页点击「开始走查」。默认地址为 `http://127.0.0.1:3845/mcp`，设置中只能修改端口。没有相应席位或未启用服务时，可拖入 PNG 或抓取 HTML 原型。
- **Figma 比对范围**。PixDiff 按节点 ID 读取文字与背景图层，再用文案、位置和网页父子关系匹配控件。支持核对字号、字重、行高、字距、文字颜色、统一圆角、不透明纯色背景、实线边框和单层外阴影。同宽时还可核对小型按钮和链接的宽高。胶囊按钮均已完全圆角时，不单独报告半径差异。
- **如何看覆盖率**。圆角计数显示实际核对数与读取数。一致的圆角也计入覆盖率，只有差异才生成卡片。长页采集会短暂等待入场动画。重复文案需唯一匹配，标签改字需相邻两项佐证，多行文字可合并核对。无文字的小图形需有已定位的父卡片、相邻标签或成对方向键作依据。四角不同、复杂阴影和有歧义的匹配会跳过。跨宽度的展示区与插图尺寸仅供人工复核，不进入 AI 修复清单。预览可能是缩略图，不从中推算 CSS。没有可靠的属性匹配时，仅将重叠区域的像素差异列为待确认。不同视口下请先确认响应式规则。
- **中英文界面**。设置中可选择跟随浏览器、简体中文或 English。中文浏览器默认中文，其余默认英文。偏好仅保存在本机，结果卡片、复制指令、离线报告随语言切换，网页原文保持不变。
- **研发定位**。展开问题或复制修复清单，优先使用唯一的 `data-testid`、ID、语义类或 `aria-label`。能读取 React / Vue 开发态源码信息时显示组件和文件位置，否则只提供 DOM 定位。没有稳定标识时回退到结构路径。
- **项目与反馈**。侧栏右上角打开 GitHub 仓库，设置底部可查看 Issues、隐私政策和 Commind 开源预告。

## 快速开始

### 🖥️ 安装离线包

- **Chrome 应用商店**：即将上线（提审材料见 [`docs/chrome-web-store.md`](./docs/chrome-web-store.md)），过审后可一键添加。
- **本地验收包 / GitHub Releases**：
  1. 将 `release/pixdiff-v1.4.0.zip` 解压到固定目录。验收阶段按下节从源码构建，正式发布后可在 [Releases](https://github.com/dijinweng-blip/pixdiff/releases) 下载对应版本。
  2. 打开桌面版 Chrome（120+），地址栏访问 `chrome://extensions/`，开启右上角**开发者模式**。
  3. 点击**「加载已解压的扩展程序」**，选择包含 `manifest.json` 的文件夹。
  4. 将**「PixDiff · UI 像素走查」**固定到浏览器工具栏即可开始使用。

### 🧑‍💻 从源码构建

需要 Node.js 22.12+ 与 npm：

```bash
npm ci
npm run release
```

命令会依次执行 TypeScript 类型检查、单元测试、Vite 生产构建与 zip 打包，产物输出至 `release/` 目录。

## 工作原理

1. **选定设计基准。** 拖入一张 PNG/Figma 设计图，或直接在另一个标签页打开你的 HTML 原型页设为设计基准（也支持连接本机 Figma / Sketch MCP）。
2. **打开待测网页。** 切到 `localhost` 开发环境或任意线上站点，点击扩展图标或按 `⌥⇧Y`（Windows 为 `Alt + Shift + Y`）打开侧栏。
3. **发起本地走查。** 点击**「开始走查」**，扩展在本地浏览器内采集可见视口与计算样式，几秒内完成差异比对与降噪合并。
4. **定位与局部复核。** 点击问题卡片在网页原位高亮，用洋葱皮或「局部区域走查」快速复核细节，随手隐藏不需要处理的误报项。
5. **一键交付修复。** 点击**「复制 AI 修复指令」**直接粘进 Cursor / Codex / Claude Code 自动改代码，或导出单文件离线 HTML 报告归档。

## 典型输出示例

点击**「复制 AI 修复指令」**后，扩展会生成可直接发给 Coding Agent 的结构化修复清单：

```markdown
# UI 走查修复指令（可直接粘贴给 Cursor / Codex / Claude Code）
> 请严格按每条问题的 DOM 选择器与目标值修改样式或文案（`设计值 → 实测值（改为 目标值）`），不要改动未列出的业务逻辑与布局结构。

## UI 走查 · 活动详情页
- 实测页面：localhost:5173/detail
- 视口尺寸：设计 390×844 · 实测 390×844（已过滤 2 条隐藏项）

### P1 · 2 项
- 主按钮圆角与字号偏小 — 圆角 24px → 8px（改为 24px）；字号 16px → 14px（改为 16px）
  - 定位：组件 HeroCTA (src/components/HeroCTA.tsx:42) ｜ DOM `button.cta-primary` ｜ 建议：按设计值统一按钮圆角和字号
- 列表副标题颜色对比度偏浅（影响 4 行） — 文字颜色 #4B5563 → #9CA3AF（改为 #4B5563）
  - 定位：DOM `.feed-item .subtitle`
```

## 技术栈

| 层级 | 技术栈 |
| :--- | :--- |
| 扩展容器 | Chrome Extension Manifest V3 · Side Panel API · ActiveTab & Scripting |
| 前端界面 | React 19 · TypeScript 5.9 · Lucide Icons · Vite 7 |
| 走查引擎 | 纯本地 DOM 计算样式比对 · 多栏分区与重复行聚合 · Canvas 像素差异与洋葱皮叠层 |
| 测试与构建 | Node Test Runner（自动化单测）· `tsc --noEmit` · Playwright 端到端实测 |
| 数据与交付 | IndexedDB · `chrome.storage.local` · 单文件离线 HTML 报告 · 可选 Figma Desktop MCP (`3845/mcp`) / Sketch MCP (`31126/mcp`) |

## 隐私与数据说明

本扩展默认 **100% 本地离线运行**。截图、DOM 属性、可用的组件位置和走查历史保存在本机。复制或分享前请检查页面内容。点击仓库、反馈或隐私链接会打开 GitHub。仅在你主动配置自定义大模型 API 并手动点击「AI 深度复核」确认后，才会向你指定的地址发送压缩对比图。完整中英文隐私政策见 [`PRIVACY.md`](./PRIVACY.md)。

## 路线图与反馈

- 欢迎到 [GitHub Issues](https://github.com/dijinweng-blip/pixdiff/issues) 反馈问题。请先移除截图、页面地址或清单中的敏感信息。
- 本扩展是设计交付工作台 **Commind（无限画布 + 中文多屏模板改版 + MCP 闭环）** 的独立轻量走查组件，主仓与中文多屏模板包即将陆续发布，欢迎 Star 关注后续更新。

## 使用许可与商业授权

- **免费使用**：© 2026 翁迪进（`dijinweng-blip`）。个人和企业可免费使用、修改本软件，包括内部部署、接单及交付走查报告。免费分发须保留许可和版权声明，修改版须标明变更内容及日期。详见[使用许可协议（第 2 版）](./LICENSE)。
- **商业授权**：转售、收费分发、集成到对外提供的商业产品或服务中，或将插件功能作为收费服务提供，均须事先取得书面授权。可通过 [GitHub Issues](https://github.com/dijinweng-blip/pixdiff/issues) 联系作者。
- **第三方许可**：第三方组件与打包依赖许可分别见 [`public/THIRD_PARTY_NOTICES.txt`](./public/THIRD_PARTY_NOTICES.txt) 与 [`public/BUNDLED_LICENSES.txt`](./public/BUNDLED_LICENSES.txt)。
