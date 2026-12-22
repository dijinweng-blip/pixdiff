import { sections } from "./alignment";
import { fluidWidth, type Box, type Capture } from "./evidence";
import { labels, type Finding } from "./visual";

export function describe(d: Capture, a: Capture, f: Finding) {
  if (!f.id?.startsWith("local:") || !f.details.length) return f;
  const box =
    f.bounds?.design ?? d.boxes.find((b) => b.key === f.details[0].key);
  if (!box) return f;
  const wide = fluidWidth(d, box.width);
  const order = box.text ? undefined : rowPosition(d, box);
  const zone = region(d, order?.row ?? box);
  const v = f.details[0];
  const dom =
    f.bounds?.actual ?? a.boxes.find((b) => b.x === v.x && b.y === v.y);
  const kind =
    (box.text &&
      "「" +
        box.text.slice(0, 18) +
        (box.text.length > 18 ? "…" : "") +
        "」" +
        (box.members ? "合并文本" : "")) ||
    box.role ||
    dom?.role ||
    (wide
      ? "通栏区块"
      : box.fontSize
        ? "文字"
        : box.radius && box.background
          ? "圆角控件"
          : box.background
            ? "色块"
            : dom?.fontSize
              ? "文字"
              : box.width <= 48 && box.height <= 48 && !box.color
                ? "小图形"
                : "内容区");
  const direction: Record<string, string[]> = {
    width: ["窄", "宽"],
    height: ["矮", "高"],
    x: ["左移", "右移"],
    y: ["上移", "下移"],
    fontSize: ["字号小", "字号大"],
    lineHeight: ["行高小", "行高大"],
    letterSpacing: ["字距小", "字距大"],
    radius: ["圆角小", "圆角大"],
    insetLeft: ["左内边距小", "左内边距大"],
    insetRight: ["右内边距小", "右内边距大"],
  };
  const [change, ...extra] = f.details.map((i) => {
    const diff = Number(i.actual) - Number(i.expected);
    return direction[i.property] && Number.isFinite(diff)
      ? direction[i.property][+(diff > 0)] +
          " " +
          Number(Math.abs(diff).toFixed(2)) +
          "px"
      : labels[i.property] + "不同";
  });
  const title =
    zone +
    (order ? "一排 · 从左第 " + order.index + " 项" : " · ") +
    kind +
    " " +
    [change, ...extra].join("、");
  const location = wide
    ? "红框标出整个区块，量的是区块边界。"
    : "红框为对应" + kind + "。";
  return { ...f, title, advice: location + f.advice };
}
// Only number siblings when a tight enclosing row and disjoint children agree.
function rowPosition(d: Capture, box: Box) {
  const sameLine = (b: Box) =>
    !b.ignored &&
    Math.abs(b.y - box.y) <= 1 &&
    Math.abs(b.height - box.height) <= 1;
  const row = d.boxes
    .filter(
      (b) =>
        sameLine(b) &&
        b.width > box.width * 2 &&
        b.x <= box.x + 1 &&
        b.x + b.width >= box.x + box.width - 1,
    )
    .sort((a, b) => a.width - b.width)[0];
  if (!row) return;
  const children = d.boxes
    .filter(
      (b) =>
        sameLine(b) &&
        b !== row &&
        b.x >= row.x - 1 &&
        b.x + b.width <= row.x + row.width + 1,
    )
    .sort((a, b) => a.x - b.x);
  const index = children.indexOf(box);
  if (
    index < 0 ||
    children.length < 3 ||
    children.some(
      (b, i) => i && b.x < children[i - 1].x + children[i - 1].width - 1,
    )
  )
    return;
  return { row, index: index + 1 };
}
function region(d: Capture, b: Box) {
  const bands = sections(d);
  const n = bands.findIndex((r) => b.y >= r.y - 1 && b.y < r.y + r.height - 1);
  const x = (b.x + b.width / 2) / d.width;
  const side = x < 0.33 ? "左侧" : x > 0.67 ? "右侧" : "中间";
  const where =
    b.y < 120
      ? "页首"
      : n >= 0 && Math.abs(bands[n].y + bands[n].height - d.height) < 3
        ? "页脚"
        : n >= 0
          ? "第 " + (n + 1) + " 区"
          : "距顶 " + Math.round(b.y) + "px";
  return where + (fluidWidth(d, b.width) ? "" : " " + side);
}
