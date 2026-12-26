import test from "node:test";
import assert from "node:assert/strict";
import { selectedFrame, figmaLayers } from "../src/figma";
import { figmaReview } from "../src/figma-review";
import { parseCapture, type Box } from "../src/core/evidence";
import { shadowValue } from "../src/core/shadow";
import { coverageLabel } from "../src/core/coverage";
import { interactive } from "../src/core/report";
import { completed } from "../src/core/scope";
import { handoff } from "../src/handoff";
import { examine } from "../src/review";

const xml =
  '<frame id="1:1" x="100" y="40" width="1280" height="800"><rounded-rectangle id="1:2" x="120" y="60" width="140" height="40"/><text id="1:3" x="150" y="70" width="80" height="20"/></frame>';
const frame = selectedFrame([{ text: xml }])!;
const paint =
  "rounded-[20px] bg-[#112233] border border-[#454545] border-solid shadow-[0px_4px_10px_0px_#10203080]";
function layers(css = paint) {
  return figmaLayers(frame.layers, [
    {
      text: `<div data-node-id="1:2" className="${css}"/><p className="font-['Family:Semibold'] text-[16px]" data-node-id="1:3">Start</p>`,
    },
  ]);
}
const capture = (boxes: Box[], width = 1280) =>
  parseCapture({
    version: "demo",
    image: "data:image/png;base64,YWJj",
    width,
    height: 800,
    scale: 1,
    boxes,
  });
const design = capture(layers());
const button: Box = {
  key: "@dom-0",
  kind: "text",
  selector: "body>:nth-child(1)",
  semantic: "button.start",
  role: "按钮",
  x: 20,
  y: 20,
  width: 140,
  height: 40,
  text: "Start",
  fontSize: 16,
  fontWeight: 600,
  background: "#112233",
  borderWidth: 1,
  borderColor: "#454545",
  radius: 999,
  shadow: "rgba(16, 32, 48, 0.5) 0px 4px 10px 0px",
};
function run(boxes: Box[], width = 1280, base = design) {
  return figmaReview({
    design: base,
    actual: capture(boxes, width),
    page: "demo",
    issues: [],
  });
}
test("Desktop node IDs bind literal paints to their own shapes and font weights to text", () => {
  assert.equal(design.boxes[0].fontWeight, 600);
  const b = design.boxes[1];
  assert.deepEqual(
    [b.x, b.y, b.radius, b.background, b.borderWidth, b.borderColor, b.shadow],
    [20, 20, 20, "#112233", 1, "#454545", "0px 4px 10px 0px #10203080"],
  );
  assert.deepEqual(run([button]).findings, []);
  const cov = run([button]).coverage;
  assert.deepEqual(cov.figma, { radii: 1, available: 1 });
  assert.match(coverageLabel([{ coverage: cov }]), /圆角 1\/1/);
});
test("Cross-width capsules match by effective shape; measure dimensions only at matching widths", () => {
  const compact = { ...button, width: 120, height: 34, radius: 17 };
  assert.equal(run([compact], 1126).findings.length, 0);
  assert.deepEqual(
    run([compact]).findings[0].details.map((d) => d.property),
    ["width", "height"],
  );
  assert.deepEqual(
    run([{ ...compact, radius: 6 }], 1126).findings[0].details.map(
      (d) => d.property,
    ),
    ["radius"],
  );
});
test("Single-element text and paint changes share one precise DOM fix and one offline card", async () => {
  const actual = capture([
    {
      ...button,
      fontWeight: 400,
      radius: 6,
      background: "#445566",
      borderWidth: 2,
      borderColor: "#abcdef",
      shadow: "none",
    },
  ]);
  const record = await examine(
    { ...design, name: "demo", sourceKind: "figma" },
    actual,
    "https://example.test",
    new AbortController().signal,
  );
  assert.equal(record.issues.length, 1);
  assert.deepEqual(
    record.issues[0].details.map((d) => d.property),
    [
      "radius",
      "background",
      "borderWidth",
      "borderColor",
      "shadow",
      "fontWeight",
    ],
  );
  const page = completed([record])[0];
  const en = handoff(page, new Set(), record.url, "en");
  assert.match(en, /Border radius 20px → 6px/);
  assert.match(en, /Box shadow 0px 4px 10px 0px #10203080 → none/);
  assert.match(en, /Font weight 600 → 400/);
  assert.match(en, /button\.start/);
  const html = await interactive(
    { pages: [record] },
    undefined,
    undefined,
    "en",
  ).text();
  assert.match(html, /Radius 1\/1/);
  assert.match(html, /Box shadow/);
  assert.match(html, /#10203080/);
});
test("Nested label targets the child for typography and its ancestor for surface styles", () => {
  const parent = {
    ...button,
    kind: "container" as const,
    text: undefined,
    radius: 8,
  };
  const child: Box = {
    key: "@dom-1",
    kind: "text",
    text: "Start",
    x: 50,
    y: 30,
    width: 80,
    height: 20,
    fontWeight: 400,
    selector: button.selector + ">:nth-child(1)",
    semantic: "span.caption",
  };
  const r = run([parent, child]);
  assert.deepEqual(
    r.findings.map((f) => [f.bounds?.actual.semantic, f.details[0].property]),
    [
      ["span.caption", "fontWeight"],
      ["button.start", "radius"],
    ],
  );
  assert.equal(
    run([{ ...parent, selector: "body>:nth-child(2)" }, child]).coverage
      .visuals,
    0,
  );
});
test("Repeated labels require unambiguous reciprocal positions and matching controls", () => {
  const second = design.boxes.map((b) => ({
    ...b,
    key: b.key + "B",
    y: b.y + 350,
  }));
  const both = capture([...design.boxes, ...second]);
  const other = {
    ...button,
    key: "@dom-1",
    y: 370,
    radius: 5,
    selector: "body>:nth-child(2)",
    semantic: "button.second",
  };
  const result = run([other, button], 1280, both);
  assert.equal(result.coverage.visuals, 2);
  assert.equal(result.findings.length, 1);
  assert.equal(result.findings[0].bounds?.actual.semantic, "button.second");
  assert.deepEqual(run([{ ...other, y: 20 }, button], 1280, both).findings, []);
});
test("No verified paint when ownership overlaps or the observed control is moving", () => {
  const duplicate = { ...design.boxes[1], key: "1:4" };
  const base = capture([...design.boxes, duplicate]);
  assert.equal(run([{ ...button, radius: 4 }], 1280, base).coverage.visuals, 0);
  assert.equal(
    run([{ ...button, radius: 4, carousel: true }]).findings.length,
    0,
  );
  assert.equal(
    run([{ ...button, radius: 4, ignored: true }]).findings.length,
    0,
  );
});
test("Omitted and unsupported effects cannot become inferred fixes", () => {
  assert.equal(
    layers(
      "rounded-[6px] rounded-t-[8px] bg-[var(--tone)] shadow-[var(--s)] border-2 border-dashed",
    ).length,
    1,
  );
  assert.equal(
    shadowValue("rgb(1, 2, 3) 0px 0px 0px 0px, inset 0px 1px 4px red"),
    undefined,
  );
  assert.equal(
    shadowValue("0px 1px 2px 0px url(https://example.test)"),
    undefined,
  );
  assert.equal(shadowValue("0px 2px 3px 0px #aabbcc00"), "none");
  const absent = run([
    { ...button, borderWidth: 0, borderColor: "#eeeeee", shadow: undefined },
  ]);
  assert.deepEqual(
    absent.findings[0].details.map((d) => d.property),
    ["borderWidth"],
  );
});
