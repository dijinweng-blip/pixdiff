# PixDiff 隐私政策 / Privacy Policy

**PixDiff · UI 像素走查** · v1.4.0 · 2026-12-26

## 中文说明

1. **本地走查**。用户选择基准或开始检查时，扩展读取相关页面的可见截图、网址、文本、DOM 结构与计算样式，用于比较、定位和生成报告。页面提供开发调试信息时，可读取 React / Vue 组件名、文件位置及可用行号。扩展不读取组件状态或属性内容，不向开发者上传走查数据，不出售数据，也不用于广告。
2. **本机存储**。走查历史（含截图和页面信息）保存在浏览器 IndexedDB。语言、本机端口和可选模型配置（包括填写的 API 密钥）保存在 chrome.storage.local。常规走查、复制指令和导出报告无需外部服务。截图可能包含敏感内容，修复指令可能包含网址、选择器和源码位置。请在粘贴或分享前检查。
3. **本机设计工具**。打开基准选择器会尝试从本机 Sketch MCP 获取画板列表（localhost 或 127.0.0.1 的 31126 端口）。选中画板时读取图层和截图，可能需要读取 Sketch 的临时文件。仅在点击 Figma 本机 MCP 时，扩展请求 127.0.0.1 上的本机服务（默认端口 3845）以获取当前选区的截图、名称、尺寸、图层坐标、文本和可用样式。扩展仅在本机解析设计上下文，不执行返回的代码，不请求其中的资源链接。
4. **可选网络访问**。主动点击仓库、反馈或隐私政策链接会在新标签页访问 GitHub。默认关闭 AI 深度复核。仅在配置模型、按需授权域名并确认本次复核后，扩展才将压缩的设计稿和网页截图、复核提示及必要的视口信息发给指定的模型接口。若填写 API 密钥，扩展用该密钥鉴权。请确认有权分享这些内容，并查看服务商的数据处理政策。
5. **删除**。在历史记录中逐条删除走查，在设置中清除模型配置，或卸载扩展以清除本机扩展数据。已导出或分享的文件及剪贴板内容需另行处理。

## English

1. **Local checks**. When you select a baseline or run a check, PixDiff reads visible screenshots, URLs, text, DOM structure and computed styles for comparison, location and reporting. When development metadata is available, it may read React or Vue component names, file locations and line numbers. It does not read component props or state. PixDiff does not upload inspection data to its developer, sell it or use it for advertising.
2. **Local storage**. IndexedDB stores inspection history, including screenshots and page information. chrome.storage.local stores language, local port and optional model settings, including your API key if provided. Regular checks, copying and exporting work without external services. Screenshots can contain sensitive content. Instructions can include URLs, selectors and source locations. Review them before sharing.
3. **Local design tools**. Opening the baseline picker requests artboard names from local Sketch MCP on localhost or 127.0.0.1, port 31126. Selecting a board retrieves layers and a screenshot, occasionally through a temporary Sketch file. Only clicking Figma Desktop MCP requests the selection’s screenshot, name, dimensions, layer bounds, text and available styles from 127.0.0.1 on the configured port (default 3845). PixDiff parses the design context locally without executing returned code or following asset links.
4. **Optional connections**. Repository, feedback and privacy links open GitHub in a new tab on click. AI review is off by default. After you configure a model, grant any required host access and confirm a review, the extension sends compressed design and page images, instructions and relevant viewport information to your chosen endpoint. The API key, if supplied, authenticates the request. Check your permission to share this content and review the provider’s data policy.
5. **Deletion**. Remove individual checks in History, clear model settings in Settings, or uninstall the extension to clear its local data. Manage exported files, clipboard contents and shared copies separately.
