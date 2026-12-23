import test from "node:test";
import assert from "node:assert/strict";
import { measureLocal } from "../src/core/precise";
import { auditLocal } from "../src/core/local-audit";
import { rank } from "../src/core/priority";
import { differences } from "../src/core/closeup";
import type { Box, Capture } from "../src/core/evidence";
import type { Grid } from "../src/core/pixels";

const img =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function capture(width: number, height: number, boxes: Box[]): Capture {
  return { version: "1", width, height, scale: 1, image: img, boxes };
}

function shapeGrid(
  draw: (x: number, y: number) => boolean,
  fg: [number, number, number] = [30, 40, 60],
): Grid {
  const g = new Uint8ClampedArray(32 * 32 * 4);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const i = (y * 32 + x) * 4;
      const hit = draw(x, y);
      g[i] = hit ? fg[0] : 255;
      g[i + 1] = hit ? fg[1] : 255;
      g[i + 2] = hit ? fg[2] : 255;
      g[i + 3] = 255;
    }
  }
  return g;
}

test("跨宽度不同栏数时主内容区按最宽栏匹配，不再因宽度差超20px被跳过", () => {
  const design = capture(1052, 700, [
    { key: "d-side", kind: "container", x: 0, y: 0, width: 120, height: 700 },
    { key: "d-main", kind: "container", x: 120, y: 0, width: 932, height: 700 },
    { key: "d-nav", kind: "text", x: 20, y: 40, width: 40, height: 20, text: "消息", fontSize: 14 },
    { key: "d-title", kind: "text", x: 150, y: 24, width: 80, height: 24, text: "会话标题", fontSize: 16, color: "#111111" },
  ]);
  const actual = capture(1126, 700, [
    { key: "a-side", kind: "container", x: 0, y: 0, width: 120, height: 700 },
    { key: "a-list", kind: "container", x: 120, y: 0, width: 220, height: 700 },
    { key: "a-main", kind: "container", x: 340, y: 0, width: 786, height: 700 },
    { key: "a-nav", kind: "text", x: 20, y: 40, width: 40, height: 20, text: "消息", fontSize: 14 },
    { key: "a-title", kind: "text", x: 370, y: 24, width: 80, height: 24, text: "会话标题", fontSize: 18, color: "#111111" },
  ]);
  const res = measureLocal({ page: "p", design, actual, issues: [] }, true);
  assert.ok(!res.coverage.notices?.some((n) => n.zone === "主内容区" && n.reason.includes("未找到结构对应")));
  assert.ok(res.matched.has("d-title"), "主内容区标题应成功配对");
  assert.ok(
    res.findings.some((f) => f.details.some((d) => d.property === "fontSize")),
    "应检出主内容区真实字号差异",
  );
});

test("侧边栏动态文案（带数字角标或用户名）跳过文案报错但照常核对字号与颜色", () => {
  const design = capture(1052, 680, [
    { key: "d-side", kind: "container", x: 0, y: 0, width: 140, height: 680 },
    { key: "d-main", kind: "container", x: 140, y: 0, width: 912, height: 680 },
    { key: "d-msg", kind: "text", x: 32, y: 80, width: 32, height: 20, text: "消息", fontSize: 14, color: "#222222" },
    { key: "d-user", kind: "text", x: 32, y: 632, width: 64, height: 20, text: "测试用户", fontSize: 13, color: "#333333" },
  ]);
  const actual = capture(1126, 680, [
    { key: "a-side", kind: "container", x: 0, y: 0, width: 140, height: 680 },
    { key: "a-main", kind: "container", x: 140, y: 0, width: 986, height: 680 },
    { key: "a-msg", kind: "text", x: 32, y: 80, width: 48, height: 20, text: "消息13", fontSize: 16, color: "#222222" },
    { key: "a-user", kind: "text", x: 32, y: 632, width: 58, height: 20, text: "sjj测试", fontSize: 13, color: "#888888" },
  ]);
  const res = measureLocal({ page: "p", design, actual, issues: [] }, true);
  assert.ok(res.matched.has("d-msg"), "消息13 应匹配到 消息");
  assert.ok(res.matched.has("d-user"), "同槽位用户名应匹配");
  assert.ok(!res.findings.some((f) => f.details.some((d) => d.property === "text")), "动态文案不应误报文案差异");
  assert.ok(res.findings.some((f) => f.details.some((d) => d.property === "fontSize")), "应检出消息字号差异");
  assert.ok(res.findings.some((f) => f.details.some((d) => d.property === "color")), "应检出用户名颜色差异");
});

test("收起态纯图标侧边栏在整体纵向偏移8px时按顺序对齐，不被整区跳过", () => {
  const ys = [60, 104, 148, 192, 236, 280];
  const design = capture(1052, 757, [
    { key: "d-side", kind: "container", x: 0, y: 0, width: 64, height: 757 },
    { key: "d-main", kind: "container", x: 64, y: 0, width: 988, height: 757 },
    ...ys.map((y, i): Box => ({ key: `d-ico-${i}`, kind: "icon", x: 22, y, width: 20, height: 20 })),
  ]);
  const actual = capture(1126, 757, [
    { key: "a-side", kind: "container", x: 0, y: 0, width: 64, height: 757 },
    { key: "a-main", kind: "container", x: 64, y: 0, width: 1062, height: 757 },
    ...ys.map((y, i): Box => ({ key: `a-ico-${i}`, kind: "icon", x: 22, y: y + 8, width: 20, height: 20 })),
  ]);
  const res = measureLocal({ page: "p", design, actual, issues: [] }, true);
  assert.ok(!res.coverage.notices?.some((n) => n.zone === "左侧栏" && n.confidence === "skipped_zone"));
  assert.equal(ys.filter((_, i) => res.matched.has(`d-ico-${i}`)).length, ys.length);
});

test("身份与测量解耦：同行唯一文字旁图标尺寸偏差超过4px（16→21）仍能配对并检出P1差异", () => {
  const design = capture(1052, 680, [
    { key: "d-side", kind: "container", x: 0, y: 0, width: 140, height: 680 },
    { key: "d-main", kind: "container", x: 140, y: 0, width: 912, height: 680 },
    { key: "d-ico", kind: "icon", x: 16, y: 122, width: 16, height: 16 },
    { key: "d-txt", kind: "text", x: 40, y: 120, width: 40, height: 20, text: "灵思", fontSize: 14 },
  ]);
  const actual = capture(1126, 680, [
    { key: "a-side", kind: "container", x: 0, y: 0, width: 140, height: 680 },
    { key: "a-main", kind: "container", x: 140, y: 0, width: 986, height: 680 },
    { key: "a-ico", kind: "image", x: 14, y: 119, width: 21, height: 21 },
    { key: "a-txt", kind: "text", x: 42, y: 120, width: 40, height: 20, text: "灵思", fontSize: 14 },
  ]);
  const res = measureLocal({ page: "p", design, actual, issues: [] }, true);
  assert.ok(res.matched.has("d-ico"), "16×16 图标应与 21×21 img.icon 成功配对");
  const icoFinding = res.findings.find((f) => f.bounds?.design.key === "d-ico");
  assert.ok(icoFinding, "应产出图标尺寸差异 finding");
  assert.ok(icoFinding.details.some((d) => d.property === "width" && d.expected === "16" && d.actual === "21"));
  assert.ok(icoFinding.details.some((d) => d.property === "height" && d.expected === "16" && d.actual === "21"));
  const { priority } = rank(icoFinding, differences(design, actual, icoFinding).rows);
  assert.equal(priority, "P1");
});

test("全局视觉身份恢复 + 覆盖视图三态：无文字图标区插入多余项且尺寸错误时，靠轮廓认出并标出盲区", async () => {
  const circle = shapeGrid((x, y) => (x - 16) ** 2 + (y - 16) ** 2 <= 10 ** 2);
  const cross = shapeGrid((x, y) => Math.abs(x - 16) <= 3 || Math.abs(y - 16) <= 3);
  const triangle = shapeGrid((x, y) => y >= 6 && y <= 26 && Math.abs(x - 16) <= (y - 6) * 0.6);
  const design = capture(800, 600, [
    { key: "d-bar", kind: "container", x: 0, y: 0, width: 800, height: 60 },
    { key: "d-body", kind: "container", x: 0, y: 60, width: 800, height: 540 },
    { key: "d-title", kind: "text", x: 20, y: 18, width: 60, height: 24, text: "工作台", fontSize: 16 },
    { key: "d-a", kind: "icon", x: 640, y: 22, width: 16, height: 16 },
    { key: "d-b", kind: "icon", x: 680, y: 22, width: 16, height: 16 },
  ]);
  const actual = capture(800, 600, [
    { key: "a-bar", kind: "container", x: 0, y: 0, width: 800, height: 60 },
    { key: "a-body", kind: "container", x: 0, y: 60, width: 800, height: 540 },
    { key: "a-title", kind: "text", x: 20, y: 18, width: 60, height: 24, text: "工作台", fontSize: 16 },
    // Extra unlabelled icon inserted before d-a, shifting d-a & d-b horizontally by 36px, and d-a is 22×22!
    { key: "a-extra", kind: "icon", x: 600, y: 22, width: 16, height: 16 },
    { key: "a-a", kind: "image", x: 676, y: 19, width: 22, height: 22 },
    { key: "a-b", kind: "icon", x: 716, y: 22, width: 16, height: 16 },
  ]);
  const gridByKey: Record<string, Grid> = {
    "d-a": circle,
    "d-b": cross,
    "a-extra": triangle,
    "a-a": circle,
    "a-b": cross,
  };
  const mockRead = async (_c: Capture, boxes: Box[]) =>
    boxes.map((b) => gridByKey[b.key] ?? cross);
  const res = await auditLocal(
    { page: "p", design, actual, issues: [] },
    new AbortController().signal,
    mockRead,
  );
  assert.ok(
    res.findings.some(
      (f) =>
        f.bounds?.design.key === "d-a" &&
        f.details.some((d) => d.property === "width" && d.actual === "22"),
    ),
    "应通过视觉轮廓找回移位且放大至 22×22 的图标并报尺寸差异",
  );
  assert.ok(res.coverage.summary, "应生成覆盖视图汇总");
  assert.ok(res.coverage.summary!.pass >= 2, "一致元素（标题 + 未变图标）应计入 pass");
  assert.ok(res.coverage.summary!.diff >= 1, "放大图标应计入 diff");
  assert.ok(
    res.coverage.items?.some((item) => item.status === "unmatched" && item.box.x === 600),
    "实测独有的额外图标应在覆盖视图中标为 unmatched 盲区",
  );
});
