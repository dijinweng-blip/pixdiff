import { test } from "node:test";
import assert from "node:assert/strict";
import { cornerPairs } from "../src/core/corners";
import { regionBoxes } from "../src/region";
import { handoff, itemKey } from "../src/handoff";
import { exportHtml } from "../src/export";
import { completed } from "../src/core/scope";
import { tilesIn } from "../src/core/tiles";
import { differences } from "../src/core/closeup";
import type { Box, Capture } from "../src/core/evidence";
import type { Finding } from "../src/core/visual";
import type { RecordQA } from "../src/review";
import { measureLocal } from "../src/core/precise";

const rect = { x: 40, y: 90, width: 200, height: 80 };
const box = (key: string, x: number, y: number): Box => ({
  key,
  x,
  y,
  width: 38,
  height: 24,
  kind: "container",
  role: "按钮",
  background: "#ffffff",
  radius: 6,
});
const cap: Capture = {
  width: 900,
  height: 760,
  boxes: [],
  version: "x",
  scale: 1,
  image: "data:image/png;base64,QQ==",
};
test("四角相对坐标支持宽高变化和反向唯一性", () => {
  const a = { ...rect, width: 680, height: 168 };
  const corners = (f: typeof rect) =>
    [0, 1, 2, 3].map((i) =>
      box(
        String(i),
        f.x + (i % 2 ? f.width - 46 : 8),
        f.y + (i >= 2 ? f.height - 33 : 9),
      ),
    );
  const D = corners(rect),
    A = corners(a).reverse();
  const pairs = cornerPairs(D, A, rect, a);
  assert.equal(pairs.size, 4);
  for (const b of D) assert.equal(pairs.get(b)?.target.key, b.key);
  assert(!cornerPairs(D, [...A, { ...A[0], key: "dup" }], rect, a).has(D[3]));
});
test("组件点选只核对选区和目标子树，排除相交背景和同位置兄弟元素", () => {
  const group = "body>:nth-child(1)";
  const t = {
    ...box("title", 61, 101),
    kind: "text" as const,
    role: undefined,
    fontSize: 14,
    text: "详情",
    selector: group + ">:nth-child(2)",
  };
  const actual = regionBoxes(
    {
      ...cap,
      boxes: [
        { ...t, fontSize: 16, key: "web" },
        { ...t, selector: group + "0" },
        { ...t, y: 80 },
        { ...t, ignored: true },
      ],
    },
    rect,
    group,
  );
  const design = regionBoxes(
    { ...cap, boxes: [t, { ...t, width: 850 }] },
    rect,
  );
  assert.deepEqual(
    actual.map((b) => [b.key, b.x, b.y]),
    [["web", 21, 11]],
  );
  const audit = measureLocal({
    page: "区域",
    issues: [],
    design: { ...cap, ...rect, boxes: design },
    actual: { ...cap, ...rect, boxes: actual },
  });
  assert.equal(audit.findings[0].details[0].property, "fontSize");
});
function finding(title: string, expected: string, actual: string): Finding {
  const b = box(title, 90, 90);
  return {
    id: title,
    title,
    left: { x: 0.12, y: 0.13 },
    right: { x: 0.12, y: 0.13 },
    bounds: { design: b, actual: b },
    details: [
      {
        id: title,
        status: 3,
        key: title,
        property: "height",
        expected,
        actual,
        x: 90,
        y: 90,
        advice: "调整",
      },
    ],
    advice: "调整",
    confidence: "verified",
  };
}
const record = {
  name: "数据面板",
  status: "done",
  matchStatus: "matched",
  design: cap,
  actual: cap,
  issues: [
    { ...finding("工具栏", "24", "32"), affectedRows: [1, 3] },
    finding("次要区域", "24", "26"),
    { ...finding("不可靠", "24", "40"), confidence: "low_confidence" },
    { ...finding("轮播", "24", "40"), state: true },
  ],
} as RecordQA;
test("复制按优先级列出实测值和影响行数，忽略后导出使用相同范围", async () => {
  const p = completed([record])[0];
  const text = handoff(p, new Set());
  assert.match(text, /数据面板/);
  assert.match(text, /影响 2 行/);
  assert.match(text, /24px → 32px/);
  assert(text.indexOf("P1") >= 0 && text.indexOf("P1") < text.indexOf("P2"));
  assert(!text.includes("不可靠") && !text.includes("轮播"));
  const ignored = new Set([
    itemKey(p.issues.find((f) => f.title === "工具栏")!),
  ]);
  assert(!handoff(p, ignored).includes("工具栏"));
  const html = await (await exportHtml(record, ignored)).text();
  assert(!html.includes("工具栏") && html.includes("次要区域"));
});
test("局部双图在接缝处各自引用相交切片", () => {
  const c = {
    ...cap,
    height: 6000,
    tiles: [1, 2].map((index) => ({
      index,
      yStart: (index - 1) * 3000,
      yEnd: index * 3000,
      image: cap.image,
    })),
  };
  const f = finding("样式", "12", "16");
  f.bounds!.design.y = 2990;
  f.bounds!.actual.y = 2989;
  f.left.y = f.right.y = 0.5;
  const { designView, actualView } = differences(c, c, f);
  for (const v of [designView, actualView])
    assert.equal(tilesIn(c, v.viewBox).length, 2);
});
