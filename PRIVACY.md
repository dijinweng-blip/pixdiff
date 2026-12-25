# 隐私政策 / Privacy Policy

**适用产品**：UI 像素走查（Chrome 扩展程序）
**更新日期**：2026-12-25

## 中文说明

1. **不收集个人数据**
   本扩展不收集、不存储、不向开发者或任何第三方出售、共享用户的个人身份信息、浏览历史、Cookie、账号凭证或网页内容。
2. **默认 100% 本地离线运行**
   所有设计基准图片、网页截图、DOM 计算样式比对、走查历史记录和用户偏好设置均仅保存在用户本机浏览器（`IndexedDB` 与 `chrome.storage.local`）中，默认不发起任何外部网络请求。
3. **本机 Sketch MCP 连接（可选）**
   仅当用户主动点击连接本机 Sketch 时，扩展才会请求 `127.0.0.1:31126` 或 `localhost:31126` 端口并读取本机 Sketch 导出的临时画板图片，数据不会离开用户设备。
4. **自定义 AI 深度复核（可选，默认关闭）**
   仅当用户在扩展设置中主动填入自定义的 OpenAI 兼容接口地址与 API Key、授权该域名访问并手动点击「AI 深度复核」确认后，扩展才会将当前页面的压缩对比图与差异文本发送至用户自行指定的 API 端点。API Key 仅保存在本机 `chrome.storage.local`，不会发送给扩展开发者。
5. **数据删除**
   用户可随时在扩展内清空走查历史，或通过卸载扩展彻底删除本机存储的全部数据。

## English Version

**Product**: UI 像素走查 (UI Pixel QA Chrome Extension)
**Last Updated**: 2026-12-25

1. **No Personal Data Collection**
   This extension does not collect, store, sell, or share any personally identifiable information (PII), browsing history, cookies, credentials, or webpage contents with the developer or any third party.
2. **100% Local & Offline by Default**
   All design reference images, page screenshots, computed DOM style comparisons, inspection history, and preferences remain strictly on the user's local device (`IndexedDB` and `chrome.storage.local`). No external network requests are made by default.
3. **Optional Local Sketch MCP Connection**
   Only when explicitly triggered by the user, the extension communicates with the local Sketch MCP server (`127.0.0.1:31126` / `localhost:31126`) and reads local temporary artboard exports generated on the user's machine. No data leaves the device.
4. **Optional User-Configured AI Review (Disabled by Default)**
   Only when the user manually configures their own OpenAI-compatible API endpoint and key in Settings, grants host permission for that domain, and explicitly triggers "AI Deep Review" will compressed comparison screenshots and diff summaries be sent directly to the user-specified endpoint. API keys are stored solely in local `chrome.storage.local` and are never transmitted to the extension developer.
5. **Data Deletion**
   Users can clear local inspection history inside the extension at any time or uninstall the extension to remove all locally stored data.
