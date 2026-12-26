import test from "node:test";
import assert from "node:assert/strict";
import { waitForEntrance } from "../src/capture.js";
import { sameShadow } from "../src/core/shadow";
import { parseCapture, type Box } from "../src/core/evidence";
import { figmaReview } from "../src/figma-review";
import { arrows, insets, tokenRows } from "../src/figma-decoration";
import { paragraphs } from "../src/figma-copy";
import { examine } from "../src/review";
import { completed } from "../src/core/scope";
import { handoff } from "../src/handoff";
import { verified } from "../src/core/visual";
import { selectedFrame, figmaLayers } from "../src/figma";

function box(key: string, x: number, y: number, opts: Partial<Box> = {}): Box {
  return {
    key,
    x,
    y,
    width: 80,
    height: 28,
    kind: "container",
    radius: 7,
    ...opts,
  };
}
const capture = (boxes: Box[], width = 1000) =>
  parseCapture({
    version: "test",
    width,
    height: 800,
    scale: 1,
    image: "data:image/png;base64,YWJj",
    boxes,
  });
const path = (n: number) => "body>:nth-child(1)>:nth-child(" + n + ")";
const tags = ["内容整理", "活动策划", "内容运营"];
const design = tags.flatMap((text, i) => [
  box("s" + i, i * 100, 10),
  box("t" + i, i * 100 + 5, 14, {
    width: 70,
    height: 20,
    radius: undefined,
    text,
    kind: "text",
    fontSize: 12,
  }),
]);
const dom = tags.map((t, i) =>
  box("@dom-" + i, i * 100, 10, {
    selector: path(i + 1),
    kind: "text",
    text: i === 1 ? "活动方案" : t,
    fontSize: 13,
  }),
);
function run(nodes: Box[]) {
  return figmaReview({
    design: capture(design),
    actual: capture(nodes),
    issues: [],
    page: "demo",
  });
}
test("A changed chip needs two unique neighboring labels and a single sibling", () => {
  const r = run(dom);
  assert.equal(r.coverage.figma.radii, 3);
  assert.equal(
    r.findings.filter((f) => f.details.some((i) => i.property === "text"))
      .length,
    1,
  );
  for (const altered of [
    [...dom, { ...dom[1], x: 125, key: "extra", selector: path(4) }],
    [dom[0], { ...dom[1], text: "完全不同" }, dom[2]],
    [dom[0], { ...dom[1], ignored: true }, dom[2]],
    [dom[0], { ...dom[1], selector: "body>:nth-child(2)" }, dom[2]],
  ]) {
    assert.equal(run(altered).coverage.figma.radii, 2);
  }
});
test("Handoff uses the literal replacement instead of diff markup", async () => {
  const record = await examine(
    { ...capture(design), name: "tags", sourceKind: "figma" },
    capture(dom),
    "https://example.test",
    new AbortController().signal,
  );
  const text = handoff(completed([record])[0], new Set(), record.url, "en");
  assert.match(text, /活动策划 → 活动方案/);
  assert.doesNotMatch(text, /活动【/);
});
test("Aligned lines combine only for a unique near-identical paragraph", () => {
  const lines = [
    "围绕选题策划和日常办公，先梳理任务目标与已有资料，",
    "再协助搭建提纲、组织内容，形成报告或工作计划。",
  ].map((text, i) =>
    box("d" + i, 20, 40 + i * 24, { text, fontSize: 14, height: 20 }),
  );
  const para = box("p", 10, 30, {
    selector: path(1),
    text: lines
      .map((l) => l.text)
      .join("")
      .replace("办公", "工作"),
  });
  assert.equal(paragraphs(lines, [para], [])[0]?.label.members, 2);
  assert.equal(
    paragraphs(lines, [para, { ...para, selector: path(2) }], []).length,
    0,
  );
  assert.equal(
    paragraphs([lines[0], { ...lines[1], fontSize: 18 }], [para], []).length,
    0,
  );
});
test("Inset matches require unique geometry, a verified ancestor and DOM containment", () => {
  const frame = box("f", 20, 20, { width: 240, height: 160 });
  const node = { ...frame, key: "a", selector: path(1) };
  const d = box("d", 36, 36, { width: 32, height: 32 });
  const a = { ...d, key: "i", selector: path(1) + ">:nth-child(1)", radius: 5 };
  const check = (boxes: Box[]) =>
    insets(new Map([[node, frame]]), [d], boxes, []);
  assert.equal(check([a]).get(a), d);
  assert.equal(
    check([a, { ...a, key: "dupe", selector: a.selector + ">span" }]).size,
    0,
  );
  assert.equal(check([{ ...a, selector: path(2) }]).size, 0);
  assert.equal(check([{ ...a, x: 60 }]).size, 0);
});
test("Arrow controls match in pairs only, never as moving slides", () => {
  const buttons = [40, 90].map((x) =>
    box("b" + x, x, 30, { width: 36, height: 36 }),
  );
  const words = buttons.map((b, i) => ({ ...b, text: i ? "→" : "←" }));
  const controls = words.map((b, i) => ({
    ...b,
    role: "按钮",
    carousel: true,
    selector: path(i + 1),
  }));
  assert.equal(arrows(buttons, words, controls).size, 2);
  assert.equal(
    arrows(buttons, words, [controls[0], { ...controls[1], ignored: true }])
      .size,
    0,
  );
  assert.equal(arrows(buttons, words, controls.concat(controls)).size, 0);
});
test("Icon rows require distinctive fills and positions beside a matched label", () => {
  const base = box("root", 0, 0, { text: "试用", selector: path(1) });
  const left = ["#ff0000", "#00ff00", "#0000ff"].map((background, i) =>
    box("a" + i, 90 + i * 30, 0, { background, width: 28 }),
  );
  const right = left.map((b, i) => ({
    ...b,
    selector: path(2) + ">:nth-child(" + (i + 1) + ")",
  }));
  const match = () => tokenRows(new Map([[base, base]]), left, right).size;
  assert.equal(match(), 3);
  right[1].background = right[0].background;
  assert.equal(match(), 0);
});
test("Different viewport widths put preview geometry in manual review only", async () => {
  const xml =
    '<frame id="1:1" width="1000" height="800"><rectangle id="1:2" name="插图" x="20" y="40" width="320" height="200"/><text id="1:3" x="500" y="40" width="80" height="28"/></frame>';
  const layers = figmaLayers(selectedFrame([{ text: xml }])!.layers, [
    { text: '<p data-node-id="1:3" className="text-[14px]">预览详情</p>' },
  ]);
  const d = box("d", 0, 0, { width: 800, height: 300, background: "#ffffff" });
  const a = { ...d, key: "@dom-1", width: 720, height: 270, selector: path(1) };
  const img = box("@dom-2", 20, 40, {
    kind: "image",
    width: 288,
    height: 180,
    selector: path(1) + ">:nth-child(1)",
  });
  const label = box("@dom-3", 450, 40, {
    kind: "text",
    fontSize: 16,
    text: "预览详情",
    selector: path(1) + ">:nth-child(2)",
  });
  const rec = await examine(
    { ...capture([...layers, d]), name: "preview", sourceKind: "figma" },
    capture([a, img, label], 900),
    "https://example.test",
    new AbortController().signal,
  );
  const page = completed([rec])[0];
  assert.equal(page.issues.filter((f) => !verified(f)).length, 2);
  const md = handoff(page, new Set(), rec.url, "en");
  assert.match(md, /14px/);
  assert.doesNotMatch(md, /288px|320px|270px/);
});
test("Shadow tolerance only absorbs one alpha step", () => {
  const base = "0px 4px 10px 0px #252d4014";
  assert.ok(sameShadow(base, base.slice(0, -1) + "5"));
  assert.ok(!sameShadow(base, base.slice(0, -1) + "6"));
  assert.ok(!sameShadow(base, base.replace("4px", "5px")));
});
test("Capture waits for visible entrance animations and skips loops and offscreen motion", async () => {
  const original = Object.getOwnPropertyDescriptors(globalThis);
  let awaited = 0;
  const animation = (top: number, endTime: number) => ({
    playState: "running",
    effect: {
      target: {
        getBoundingClientRect: () => ({
          top,
          left: 0,
          bottom: top + 50,
          right: 50,
        }),
      },
      getComputedTiming: () => ({ endTime }),
    },
    get finished() {
      awaited++;
      return Promise.resolve();
    },
  });
  try {
    Object.assign(globalThis, {
      innerWidth: 800,
      innerHeight: 500,
      document: {
        getAnimations: () => [
          animation(1, 900),
          animation(700, 500),
          animation(4, Infinity),
        ],
      },
    });
    await waitForEntrance();
    assert.equal(awaited, 1);
  } finally {
    for (const k of ["document", "innerWidth", "innerHeight"])
      if (original[k]) Object.defineProperty(globalThis, k, original[k]);
      else Reflect.deleteProperty(globalThis, k);
  }
});
test("Missing duplicates in other sections do not invalidate a unique local match", () => {
  const more = design
    .slice(0, 2)
    .map((b) => ({ ...b, key: b.key + "-far", y: b.y + 500 }));
  const run = (other: Box[]) =>
    figmaReview({
      design: capture([...design, ...other]),
      actual: capture(dom),
      issues: [],
      page: "test",
    });
  assert.ok(
    run(more).findings.some((f) => f.bounds?.actual.text === "内容整理"),
  );
  assert.ok(
    !run(more.map((b) => ({ ...b, y: b.y - 495 }))).findings.some(
      (f) => f.bounds?.actual.text === "内容整理",
    ),
  );
});
test("A label centered on the first line can own a tight control, never a loose text frame", () => {
  const text = { ...design[1], y: 10, height: 56, lineHeight: 28 };
  const run = (x: number) =>
    figmaReview({
      design: capture([design[0], { ...text, x }]),
      actual: capture([dom[0]]),
      issues: [],
      page: "test",
    });
  assert.equal(run(5).coverage.figma.radii, 1);
  assert.equal(run(10).coverage.figma.radii, 0);
});
