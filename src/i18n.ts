export type Language = "zh-CN" | "en";
export type Preference = Language | "auto";

export function resolveLanguage(
  preference: unknown,
  browser = globalThis.chrome?.i18n?.getUILanguage?.() ||
    globalThis.navigator?.language ||
    "zh-CN",
): Language {
  if (preference === "zh-CN" || preference === "en") return preference;
  return /^zh(?:[-_]|$)/i.test(browser) ? "zh-CN" : "en";
}

// Canonical labels stay unchanged in stored findings and in the audit rules.
// Only translate UI messages, never user text, selectors or measured copy.
const english: Record<string, string> = {
  "GitHub 仓库": "GitHub Repository",
  历史记录: "History",
  设置: "Settings",
  历史记录写入失败: "Could not save local history.",
  确认复核: "Confirm AI review",
  选设计稿: "Choose a baseline",
  选择设计基准: "Choose a baseline",
  网页基准: "Web baseline",
  图片: "Image",
  "支持多画板队列、抓取网页基准或拖入图片": "Web page, Figma, Sketch or image",
  "Figma 本机 MCP": "Figma Desktop MCP",
  "抓取 Figma 选区": "Import Figma selection",
  仅图片: "Image only",
  "请在 Figma 中只选中一个画板或图层，再重试。":
    "Select exactly one frame or layer in Figma and retry.",
  "Figma 仅核对可靠匹配的文字和控件样式，预览为缩略图":
    "Figma checks reliably matched text and control styles only. Preview is a thumbnail.",
  "未匹配到可核实的 Figma 样式，仅对比重叠区域的像素":
    "No verifiable Figma style matches. Pixel check in overlapping areas only.",
  "Figma 选区": "Figma selection",
  语言: "Language",
  跟随浏览器: "Browser default",
  "Figma 本机端口": "Figma desktop port",
  保存: "Save",
  可选模型: "Optional AI model",
  "GitHub Issues 反馈": "GitHub Issues",
  隐私政策: "Privacy policy",
  "Commind（即将开源）": "Commind (open source soon)",
  关闭提示: "Dismiss",
  添加页: "Add page",
  移出队列: "Remove from queue",
  重选整页设计稿: "Select full design again",
  开始走查: "Run check",
  局部区域走查: "Check region",
  "AI 深度复核": "AI review",
  局部走查: "Region",
  走查结果: "Results",
  "复制可直接粘贴给 Cursor / Codex / Claude Code 的结构化修复指令":
    "Copy instructions for Cursor, Codex or Claude Code",
  已复制: "Copied",
  "复制 AI 修复指令": "Copy AI fixes",
  关闭覆盖视图: "Hide coverage",
  "开启覆盖视图（查看已核对/盲区）": "Show coverage and gaps",
  隐藏标注: "Hide markers",
  显示标注: "Show markers",
  覆盖视图筛选: "Filter coverage",
  全部: "All",
  一致: "Match",
  差异: "Differences",
  盲区: "Gaps",
  已核实: "Verified",
  待确认: "Review",
  轮播: "Carousel",
  已隐藏: "Hidden",
  全部恢复: "Restore all",
  "仅显示可靠配对，请查看未核对提示":
    "Only reliable matches are shown. See coverage notes.",
  当前范围暂无差异: "No differences in this scope",
  恢复此项: "Restore",
  隐藏此项: "Hide",
  已跳过: "Skipped",
  "个分区 · 未核对提示": "zones · Coverage notes",
  设计稿已就绪: "Baseline ready",
  从设计稿开始: "Start with a baseline",
  "采集时请保持网页在前台，截图将保留全部可见内容":
    "Keep the tab active. Screenshots include all visible content.",
  "选择画板或拖入图片，与当前网页进行本地对比":
    "Select a frame or drag in an image to compare locally.",
  洋葱皮叠图: "Onion skin",
  透明度: "Opacity",
  叠图透明度: "Overlay opacity",
  混合模式与位移: "Blend and offset",
  混合模式: "Blend mode",
  正常: "Normal",
  差值: "Difference",
  正片叠底: "Multiply",
  重置: "Reset",
  "导出 HTML 报告": "Export HTML report",
  关闭: "Close",
  选择上方临时图片: "Select the temporary image above",
  返回列表: "Back to list",
  抓取网页为基准: "Use current page",
  从电脑选图片: "Choose image",
  "搜索文件、页面或画板": "Search Sketch files, pages or artboards",
  刷新画板: "Refresh artboards",
  "连接本机 Sketch": "Connecting to Sketch",
  未找到画板: "No artboards found",
  "请打开 Sketch 文稿并启用 MCP 服务，或直接抓取当前网页作基准":
    "Open a Sketch file and enable MCP, or capture the current page.",
  清空: "Clear",
  本机暂无历史走查: "No local history yet",
  删除此记录: "Delete record",
  "仅保存在本机扩展存储。普通走查无需配置模型。":
    "Stored locally. Standard checks do not need a model.",
  保存设置: "Save settings",
  清除模型配置: "Clear model settings",
  确认发送并复核: "Send and review",
  读取设计图: "Reading image",
  读取画板与图层: "Reading artboard and layers",
  抓取当前网页为设计基准: "Capturing current page",
  保存中: "Saving",
  "点选网页组件 · Esc 取消": "Select a component · Esc to cancel",
  准备走查: "Preparing check",
  "正在复核 · 不自动重试": "Reviewing · No automatic retry",
  本地精确比对: "Comparing locally",
  导出中: "Exporting",
  读取历史: "Loading history",
  正在核对局部: "Checking region",
  打开记录: "Opening record",
  删除记录: "Deleting record",
  清除设置: "Clearing settings",
  抓取基准视口: "Capturing baseline viewport",
  采集当前视口: "Capturing viewport",
  设计稿: "Design",
  实测页: "Actual",
  所选实测组件: "Selected component",
  实测区域: "Selected region",
  在设计稿上拖动框选对应区域: "Drag on the design to select the matching area",
  设计稿缩放: "Design zoom",
  宽: "Width",
  高: "Height",
  走查所选区域: "Check selection",
  已核对一致: "Matched",
  已检出差异: "Differences detected",
  已跳过分区: "Skipped zone",
  未核对盲区: "Unchecked area",
  已核对: "Checked",
  未核对: "Unchecked",
  未能核对: "Not checked",
  建议检查: "Review",
  已核实差异: "Verified difference",
  "状态与业务内容差异（已过滤）": "Filtered state and content changes",
  "视口差异 / 已排除误报": "Viewport differences / Dismissed findings",
  未命名页面: "Untitled page",
  "仅看 P0+P1": "P0 and P1 only",
  实测画面: "Actual",
  设计截图: "Design screenshot",
  "Sketch 图层": "Sketch layers",
  "网页 DOM 实测": "Measured DOM",
  实测折算: "Scaled measurement",
  属性: "Property",
  已隐去: "Redacted",
  横向位置: "X position",
  纵向位置: "Y position",
  宽度: "Width",
  高度: "Height",
  字号: "Font size",
  字重: "Font weight",
  行间距: "Row gap",
  左边距: "Left margin",
  右边距: "Right margin",
  下方间距: "Bottom gap",
  右侧间距: "Right gap",
  匹配: "Match",
  图层: "Layer",
  下载区: "Downloads",
  卡片: "Card",
  标签: "Label",
  选项卡: "Tab",
  右侧辅助文字: "Trailing text",
  次行文字: "Secondary line",
  主标题: "Heading",
  辅助文字: "Supporting text",
  "文字不同且缺少独立锚点，未核对":
    "Different text with no independent anchor. Unchecked.",
  行高: "Line height",
  字距: "Letter spacing",
  文案: "Text",
  圆角: "Border radius",
  阴影: "Box shadow",
  文字颜色: "Text color",
  背景色: "Background color",
  边框宽度: "Border width",
  边框颜色: "Border color",
  左内边距: "Left padding",
  右内边距: "Right padding",
  对齐: "Alignment",
  居中: "Center",
  左对齐: "Left",
  右对齐: "Right",
  图标数量: "Icon count",
  配图: "Artwork",
  设计原图: "Original design",
  不同: "Different",
  相同: "Same",
  容差内: "Within tolerance",
  未获取: "Unavailable",
  图标: "Icon",
  按钮: "Button",
  输入框: "Input",
  页头: "Header",
  页脚: "Footer",
  导航: "Navigation",
  标题: "Heading",
  插图: "Illustration",
  链接: "Link",
  列表: "List",
  页面: "Page",
  左侧栏: "Left sidebar",
  右侧栏: "Right sidebar",
  底部栏: "Bottom bar",
  主内容区: "Main area",
  "图片按宽度对齐，仅核对重叠区域的像素":
    "Width aligned. Only overlapping pixels were compared.",
  "图层与 DOM 未可靠匹配，仅展示视觉复核结果":
    "No reliable layer matches. Showing visual review only.",
  未找到结构对应的分区: "No matching zone",
  "缺少唯一对应的控件或文字槽位，未核对": "No unique control or text match",
  "分区差异过大，已跳过": "Zone skipped because the structure differs",
  "缺少唯一对应的设计图层，未核对": "No unique layer match",
  "可用覆盖视图检查未核对盲区、洋葱皮叠图或 AI 深度复核。":
    "Review gaps with coverage, onion skin or AI review.",
  "旧画板缺少文字与图标信息，请点「换画板」重选原画板":
    "Select the artboard again to capture text and icons.",
  "旧实测缺少文案与图标信息，请重新采集":
    "Recapture the page to include text and icons.",
  本地像素对比与元素属性: "Local pixels and properties",
  本地像素对比: "Local pixel comparison",
  "真实 DOM 实测": "DOM measurements",
  视觉推测: "Visual estimate",
  "未定位到对应元素，仅示意参照区域":
    "Reference area only. No matching element.",
  未取得元素尺寸: "Size unavailable",
  轮廓和颜色不同: "Shape and color differ",
  轮廓不同: "Shape differs",
  颜色不同: "Color differs",
  画面不同: "Visual difference",
  "请输入 1 到 65535 之间的本机端口": "Enter a local port from 1 to 65535.",
  "请在 Figma 中选中一个画板或图层，再重试。":
    "Select a frame or layer in Figma and try again.",
  "无法读取 Figma 选区。打开桌面端设计文件，按 Shift + D 进入开发模式，在右侧启用 Desktop MCP，检查本机端口后重试。也可拖入 PNG 或抓取 HTML 原型。":
    "Open a file in Figma Desktop. Press Shift + D for Dev Mode, enable the desktop MCP server on the right, then check the port and retry. Or drop a PNG or capture an HTML prototype.",
  "Figma 截图无效，请重选画板或拖入 PNG。":
    "Invalid Figma screenshot. Select another frame or drop a PNG.",
  "MCP 响应超过 96 MB，请缩小选区":
    "MCP response exceeds 96 MB. Select a smaller area.",
  "MCP 执行失败": "MCP request failed.",
  "MCP 响应无效": "Invalid MCP response.",
  "Sketch 读取超时，请检查画板或服务状态":
    "Sketch timed out. Check the artboard and server.",
  "无法连接本机 Sketch。请打开文稿并在 Sketch 中启用 MCP 服务。":
    "Open a Sketch document and enable its local MCP server.",
  "画板图层响应被截断或损坏，请分模块选择":
    "Layer data was incomplete. Select a smaller area.",
  画板已关闭: "The artboard was closed.",
  "画板有效图层超过 30000 个，请按模块拆分":
    "More than 30,000 layers. Split the artboard into sections.",
  "画板 ID 无效": "Invalid artboard ID.",
  "请在 Sketch 打开文稿": "Open a document in Sketch.",
  "请在扩展详情打开「允许访问文件网址」，或手动选择下方图片":
    "Enable file URL access in extension details or select the image below.",
  "请选择上面指定的 Sketch 临时截图":
    "Select the specified temporary Sketch image.",
  读取临时图片失败: "Could not read the temporary image.",
  "请在待测网页点击扩展图标授权，或按 Alt + Shift + Y。":
    "Click PixDiff on the target tab or press Alt + Shift + Y to grant access.",
  "请选择 PNG、JPG 或 WebP 图片": "Choose a PNG, JPG or WebP file.",
  "图片比例与画板不符，请重选":
    "Image proportions differ from the artboard. Choose another image.",
  画板或图片尺寸超出范围: "Image or artboard dimensions are out of range.",
  画布内存不足: "Not enough canvas memory.",
  请输入模型名: "Enter the model name.",
  未授权模型地址: "Model host access was not granted.",
  "请输入 HTTPS 或本机模型接口地址":
    "Enter an HTTPS or localhost model endpoint.",
  模型未返回有效结果: "The model returned an invalid response.",
  "当前网页已改变，请先在该页重新走查，再确认发送图片。":
    "The page changed. Run a new check before confirming image sharing.",
  "当前网页与报告地址不同，请回到原页面再定位。":
    "Return to the page in the report to locate this issue.",
  "当前页面缺少图层或 DOM，请改用 AI 视觉深度复核":
    "Missing layers or DOM. Try AI review.",
  无法准备视觉复核图片: "Could not prepare review images.",
  视觉复核图片压缩失败: "Could not compress review images.",
  长页复核图片压缩失败: "Could not compress long-page review images.",
  无法准备长页复核视野: "Could not prepare long-page review.",
  "视觉模型没有返回可解析的定位结果，请检查所选模型的读图能力。":
    "Could not parse locations. Check whether the model supports images.",
  "视觉模型未返回差异列表。": "The model did not return a list of differences.",
  "模型返回的差异位置或建议不完整，未覆盖历史记录。":
    "Incomplete model results. History was preserved.",
  "请前往模型设置，配置可读取图片的文本模型。":
    "Set up a vision-capable model in Settings.",
  "未找到可靠的图层与 DOM 配对，请使用 AI 视觉深度复核":
    "No reliable layer-to-DOM matches. Try AI review.",
  无法初始化本机像素对比: "Could not start local pixel comparison.",
  像素对比仅支持本机截图: "Pixel comparison requires local images.",
  请恢复缩放并保持前台: "Reset zoom and keep the tab active.",
  "可见元素超过 10000 个，请精简后再采集":
    "Over 10,000 visible elements. Capture a smaller section.",
  "页面过大，请按模块采集": "Page too large. Capture one section at a time.",
  "页面已重新加载，请重新采集": "Page reloaded. Capture it again.",
  "采集时视口或滚动位置改变，请保持页面静止后重试":
    "Viewport or scroll changed. Keep the page still and retry.",
  "仅支持获授权的 HTTP 或 HTTPS 测试页面":
    "Grant access on an HTTP or HTTPS page.",
  标签发生变化: "The active tab changed.",
  "页面不可读，请恢复缩放并保持前台":
    "Cannot read this page. Reset zoom and keep the tab active.",
  "视口变化，请重试": "Viewport changed. Try again.",
  页面尚未加载完成: "The page is still loading.",
  "滚动区域发生变化，已取消拼接": "Scroll area changed. Stitching cancelled.",
  "无法读取页面尺寸，请确认页面已加载并允许扩展访问":
    "Cannot read page size. Check loading and permissions.",
  采集已中断: "Capture interrupted.",
  滚动区域不可用: "Scroll area unavailable.",
  页面高度无效: "Invalid page height.",
  "网页已切换，请重新点选": "The page changed. Select again.",
  "页面已切换，请返回原网页或重新走查":
    "Return to the original page or run a new check.",
  "框内没有完整图层，请扩大范围":
    "Expand the region to include a complete layer.",
  "框选范围无效，请重新选择": "Invalid region. Select again.",
  局部画布不可用: "Region canvas unavailable.",
  局部截图生成失败: "Could not capture the region.",
  "选取超时，请重新点选": "Selection timed out. Select again.",
  请选择页面内的具体组件: "Select a specific page component.",
  "未选中组件，请确认页面仍在前台":
    "No component selected. Keep the tab active.",
  "选定元素已变化或不可见，请重新点选":
    "The element changed or is hidden. Select again.",
  请将目标完整显示在视口内再选择:
    "Make the target fully visible before selecting.",
  长页切片数量不符: "Incorrect tile count.",
  长页切片范围或图片无效: "Invalid tile range or image.",
  长页分片元数据无效: "Invalid page segment data.",
  "同一次采集的长页尺寸不一致，请重新采集":
    "Inconsistent page dimensions. Capture again.",
  分段范围无效: "Invalid segment range.",
  长页尚未收齐: "Page capture incomplete.",
  长页切片不完整: "Incomplete page tiles.",
  "采集版本、画板或图像无效": "Invalid capture, artboard or image.",
  图层边界无效: "Invalid layer bounds.",
  请先选择两侧画面: "Select both images first.",
  无法分配报告画布: "Could not allocate the report canvas.",
  报告压缩失败: "Report compression failed.",
  "报告超过 50 MB，请减小图片尺寸或分批走查。":
    "Report exceeds 50 MB. Use smaller images or split the check.",
  "还没有完成走查的页面。": "Complete a check before exporting.",
  "单页超过报告上限，请隐藏截图或降低原始采集倍率。":
    "Page too large. Hide screenshots or reduce capture scale.",
  "原图过大，已跳过截图边界估算": "Image too large to estimate bounds.",
  "截图尺寸与记录不符，已跳过边界估算":
    "Image size mismatch. Bounds were not estimated.",
  "未能读取截图像素，已跳过边界估算": "Cannot read pixels to estimate bounds.",
};
export function translator(lang: Language) {
  return (label: string) =>
    lang === "en" && Object.hasOwn(english, label) ? english[label] : label;
}
export function message(text: string, lang: Language): string {
  if (
    text.includes("activeTab") ||
    text.includes("Cannot access contents of url")
  )
    return translator(lang)(
      "请在待测网页点击扩展图标授权，或按 Alt + Shift + Y。",
    );
  if (lang !== "en") return text;
  const translate = translator(lang);
  if (Object.hasOwn(english, text)) return translate(text);
  const progress = text.match(/^(采集网页|抓取基准网页) (.*)$/);
  if (progress)
    return (
      (progress[1] === "采集网页" ? "Capturing page " : "Capturing baseline ") +
      progress[2]
    );
  const group = text.match(/^第 (\d+) 栏$/);
  if (group) return "Column " + group[1];
  if (text === "中间内容") return "Middle area";
  if (text === "未完成像素比对") return "Pixel comparison incomplete";
  if (text === "报告已生成，历史保存失败")
    return "Report created, but saving history failed";
  if (text.startsWith("页面状态或内容差异过大"))
    return "Page states differ. Skipped automatic comparison.";
  if (text.includes("处文案超过 2048"))
    return "Text over 2,048 characters was skipped. Styles were still checked.";
  if (text.includes("模型接口返回 HTTP"))
    return (
      "Model endpoint: HTTP " +
      text.match(/\d+/)?.[0] +
      ". Check the URL, key and balance."
    );
  if (text.startsWith("已读取图层。"))
    return "Layers loaded. " + message(text.slice(6), lang);
  if (text.includes(" · "))
    return text
      .split(" · ")
      .map((s) => message(s, lang))
      .join(" · ");
  if (text.startsWith("已采集 "))
    return "Captured segments: " + text.match(/\d+/)?.[0];
  if (text.includes("个视野复核失败"))
    return (
      "Review failed for section " + text.match(/\d+/)?.[0] + ". No retry."
    );
  if (text.startsWith("MCP 返回 HTTP")) return text.replace("返回 ", "");
  if (!/\p{Script=Han}/u.test(text)) return text;
  if (text.includes("画板"))
    return "Check the artboard and Sketch MCP connection.";
  return "Could not complete the operation. Check the page and permissions, then retry.";
}
