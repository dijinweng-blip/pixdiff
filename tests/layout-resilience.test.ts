import test from "node:test";
import assert from "node:assert/strict";
import { measureLocal } from "../src/core/precise";
import type { Box, Capture } from "../src/core/evidence";

const img =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function capture(width: number, height: number, boxes: Box[]): Capture {
  return { version: "1", width, height, scale: 1, image: img, boxes };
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
