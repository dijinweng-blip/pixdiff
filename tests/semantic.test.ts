import { test } from "node:test";
import assert from "node:assert/strict";
import { equivalent, type Capture, type Box } from "../src/core/evidence";
import { measureLocal } from "../src/core/precise";
import { auditLocal } from "../src/core/local-audit";
import { differences } from "../src/core/closeup";
import { appearance, dominant, type Sampler } from "../src/core/pixels";
import { interactive } from "../src/core/report";
import { page } from "../src/core/session";
import { completed } from "../src/core/scope";

const capture = (boxes: Box[]): Capture => ({
  width: 1000,
  height: 900,
  version: "a",
  scale: 1,
  image: "data:image/png;base64,QQ==",
  boxes,
});
const pair = (a: Box[], b: Box[]) => ({
  design: capture(a),
  actual: capture(b),
  issues: [],
  page: "示例",
});
const word: Box = {
  key: "a",
  kind: "text",
  x: 10,
  y: 80,
  width: 104,
  height: 24,
  text: "产品首页",
  fontSize: 13.5,
  color: "#333333",
};
const icon: Box = {
  key: "i",
  kind: "icon",
  x: 130,
  y: 80,
  width: 24,
  height: 24,
};
const signal = new AbortController().signal;
function grid(vertical = false, red = 0) {
  const a = new Uint8ClampedArray(4096).fill(255);
  for (let i = 0; i < 1024; i++) {
    const x = vertical ? i % 32 : Math.floor(i / 32);
    if (x >= 12 && x <= 19) a.set([red, 0, 0, 255], i * 4);
  }
  return a;
}
const sample: Sampler = async (c, boxes) =>
  boxes.map(() => grid(c.version === "b"));
test("文字同排组合使用联合范围，字号独立比较，不再把碎片宽度当成整行", () => {
  const a = { ...word, width: 426, text: "将所有数据，" },
    b = { ...word, key: "b", x: 436, width: 107, text: "装进" };
  const actual = {
    ...word,
    key: "target",
    width: 532.01,
    text: "将所有数据，装进",
  };
  const p = pair([a, b], [actual]);
  const m = measureLocal(p);
  assert.equal(m.findings.length, 0);
  assert.equal(m.prepared.boxes[0].width, 533);
  assert.equal(m.coverage.fonts, 2);
  actual.fontSize = 14;
  const result = measureLocal(p);
  assert.deepEqual(
    result.findings[0].details.map((d) => d.property),
    ["fontSize"],
  );
  assert.equal(
    differences(p.design, p.actual, result.findings[0]).designView.rect?.width,
    533,
  );
  b.y += 20;
  assert.throws(() => measureLocal(p), /未找到/);
});
test("字号、几何、色彩分别使用工程容差", () => {
  assert.equal(equivalent("fontSize", 13.5, 13.7), true);
  assert.equal(equivalent("fontSize", 13.5, 14), false);
  for (const k of ["x", "y", "width", "height"]) {
    assert.ok(equivalent(k, 520.53, 519.19));
    assert.ok(!equivalent(k, 15, 16.5));
  }
  assert.ok(equivalent("background", "#eeffee", "#eefcec"));
  assert.ok(!equivalent("color", "#eeffee", "#e0ffee"));
});
test("静态文案差异在两个值内定位，离线报告转义原文并带覆盖率", async () => {
  const p = pair([word], [{ ...word, text: "产品<首页>" }]);
  const { findings, coverage } = await auditLocal(p, signal);
  assert.equal(findings.length, 1);
  assert.ok(!findings[0].state);
  const row = differences(p.design, p.actual, findings[0]).rows[0];
  assert.equal(row.label, "文案");
  assert.equal(row.actual, "产品【<首页>】");
  const html = await interactive({
    pages: [
      {
        ...page(),
        design: p.design,
        actual: { ...p.actual, source: "extension" },
        status: "done",
        matchStatus: "matched",
        issues: findings,
        coverage,
      },
    ],
  }).text();
  assert.ok(!html.includes("<首页>"));
  assert.match(html, /字号 1\/1 · 文案 1 项/);
  assert.match(html, /&#60;首页&#62;/);
});
test("图标组只数外层，背景、图标及文案联动时标记状态，不冒充静态缺陷", async () => {
  const icons = Array.from({ length: 6 }, (_, i) => ({
    ...icon,
    key: "i" + i,
    x: 130 + i * 24,
  }));
  const p = pair(
    [
      { ...word, background: "#d6f9b8" },
      ...icons,
      { ...icon, key: "inner", width: 15, height: 16 },
    ],
    [{ ...word, text: "产品上新", background: "#e3e0fb" }, icon],
  );
  const { findings, coverage } = await auditLocal(p, signal, sample);
  const state = findings.filter((f) => f.state);
  assert.equal(state.length, 1);
  assert.deepEqual(
    state[0].details.map((d) => [d.expected, d.actual]),
    [
      ["#d6f9b8", "#e3e0fb"],
      ["6 个", "1 个"],
      ["产品首页", "产品上新"],
    ],
  );
  assert.ok(coverage.visuals);
  const work = {
    ...page(),
    design: p.design,
    actual: { ...p.actual, source: "extension" as const },
    status: "done" as const,
    matchStatus: "matched" as const,
    issues: findings,
    coverage,
  };
  assert.equal(completed([work])[0].issues.length, 0);
  const html = await interactive({ pages: [work] }).text();
  assert.match(html, /状态\/轮播差异/);
  assert.match(html, /图标数量/);
});
test("同尺寸图标形状和颜色变化，原图相同无差异，采样失败明确提示", async () => {
  assert.equal(appearance(grid(), grid()), undefined);
  assert.match(appearance(grid(), grid(true))!, /轮廓/);
  assert.match(appearance(grid(), grid(false, 245))!, /颜色/);
  assert.equal(dominant(grid()), "#ffffff");
  const p = pair([icon], [icon]);
  p.actual.version = "b";
  const m = await auditLocal(p, signal, sample);
  assert.equal(m.coverage.visuals, 1);
  assert.match(m.findings[0].title, /图标.*轮廓/);
  const fail = await auditLocal(p, signal, async () => {
    throw Error("解码失败");
  });
  assert.match(fail.coverage.warning!, /解码失败/);
  assert.equal(fail.coverage.visuals, 0);
});

test("同一文案仅改变分词边界，保留样式差异，去掉两个方向的增删误报", () => {
  const a = { ...word, text: "页面标题", width: 100 },
    b = { ...word, key: "b", x: 110, text: "文字测试", width: 100 };
  const v = measureLocal(
    pair(
      [a, b],
      [
        { ...a, text: "页面标题文", width: 125 },
        { ...b, text: "字测试", x: 135, width: 75, fontSize: 14 },
      ],
    ),
  );
  assert.deepEqual(
    v.findings.flatMap((f) => f.details.map((i) => i.property)),
    ["fontSize"],
  );
});
test("单独一排图标数量变化不要求有相同 key 或文字锚点", async () => {
  const p = pair(
    Array.from({ length: 6 }, (_, i) => ({
      ...icon,
      key: "d" + i,
      x: 130 + i * 24,
    })),
    [{ ...icon, x: 190 }],
  );
  const m = await auditLocal(p, signal, sample);
  assert.equal(m.findings[0].details[0].expected, "6 个");
  assert.equal(m.findings[0].details[0].actual, "1 个");
  assert.equal(m.findings[0].state, false);
});

test("超长文案只跳过内容并提示，不误报文案差异，字号仍核对", async () => {
  const p = pair(
    [{ ...word, textOmitted: true, text: undefined }],
    [{ ...word, fontSize: 14 }],
  );
  const result = await auditLocal(p, signal);
  assert.match(result.coverage.warning!, /2048/);
  assert.equal(result.coverage.text, 0);
  assert.equal(result.coverage.fonts, 1);
  assert.deepEqual(
    result.findings[0].details.map((d) => d.property),
    ["fontSize"],
  );
});

test("历史资料提示重新读取来源，不把缺少的文案和图标当作已测", async () => {
  const { coverageLabel } = await import("../src/core/coverage");
  const legacy = capture([{ ...icon, kind: undefined }]);
  const hint = coverageLabel([
    { method: "local", design: legacy, actual: legacy },
  ]);
  assert.match(hint, /换画板/);
  assert.match(hint, /重新采集/);
});

test("图标四周留白或亚像素抗锯齿不应当成轮廓变化，异形与异色仍检出", () => {
  function glyph(pad: number) {
    const a = new Uint8ClampedArray(4096).fill(255);
    for (let y = pad; y < 32 - pad; y++)
      for (let x = pad; x < 32 - pad; x++)
        if (Math.abs(x - 15.5) > 1 && Math.abs(y - 15.5) > 1)
          a.set([48, 48, 48, 255], 4 * (32 * y + x));
    return a;
  }
  assert.equal(appearance(glyph(1), glyph(5), true), undefined);
  assert.match(appearance(grid(), grid(true), true)!, /轮廓/);
  assert.match(appearance(grid(), grid(false, 255), true)!, /颜色/);
});
