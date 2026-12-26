import { shadowValue } from "./shadow";
import {
  desktopPair,
  layoutPlan,
  type Decision,
  type Notice,
  type ZonePlan,
} from "./layout";
import {
  paintIndex,
  labelIn,
  withInsets,
  isControl,
  differentScript,
} from "./paint";
import { reflowed, textPairs } from "./text-pairs";
import { alignment, longPair, desktopEdges } from "./alignment";
import { validateTiles, imageData, type Tile } from "./tiles";
import { sameTail, sameOutline, styled, tailOffset } from "./tail";
export const properties = [
  "x",
  "y",
  "width",
  "height",
  "fontSize",
  "fontWeight",
  "lineHeight",
  "letterSpacing",
  "text",
  "radius",
  "color",
  "background",
  "borderWidth",
  "borderColor",
  "insetLeft",
  "insetRight",
  "align",
] as const;
type Property = (typeof properties)[number];
export type Box = Record<"x" | "y" | "width" | "height", number> &
  Partial<Record<Property, number | string>> & {
    key: string;
    kind?: "text" | "container" | "image" | "icon";
    text?: string;
    shadow?: string;
    textOmitted?: boolean;
    carousel?: boolean;
    members?: number;
    role?: string;
    parent?: string;
    selector?: string;
    semantic?: string;
    component?: string;
    endSelector?: string;
    ignored?: boolean;
  };
export type Capture = {
  tiles?: Tile[];
  tileCount?: number;
  captureGroupId?: string;
  totalWidth?: number;
  totalHeight?: number;
  truncated?: boolean;
  segment?: import("./segments").Segment;
  version: string;
  width: number;
  height: number;
  image: string;
  boxes: Box[];
  scale: number;
};
export const levels = ["未能核对", "建议检查", "已核对一致", "已核实差异"];
export type Issue = {
  id: string;
  key: string;
  status: 0 | 1 | 2 | 3;
  property: string;
  expected: string;
  actual: string;
  x: number;
  y: number;
  selector?: string;
  advice: string;
  origin?: { x: number; y: number };
};
export type Pair = {
  page: string;
  design: Capture;
  actual: Capture;
  issues: Issue[];
};
const numeric = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n) && Math.abs(n) < 100000;
export function parseCapture(input: unknown): Capture {
  const c = input as Capture;
  if (
    !c ||
    !numeric(c.width) ||
    !numeric(c.height) ||
    c.width <= 0 ||
    c.height <= 0 ||
    !numeric(c.scale) ||
    c.scale <= 0 ||
    typeof c.version !== "string" ||
    !c.version ||
    (!c.tiles && !imageData(c.image)) ||
    !Array.isArray(c.boxes) ||
    c.boxes.length >
      (Array.isArray(c.tiles) ? Math.max(30000, c.tiles.length * 10000) : 10000)
  )
    throw new Error("采集版本、画板或图像无效");
  if (c.tiles) validateTiles(c);
  const scale = (input as { units?: string }).units === "pixel" ? c.scale : 1;
  const boxes = c.boxes.map((b, i) => {
    if (b && !b.key) b = { ...b, key: "@layer-" + i };
    if (
      !b ||
      typeof b.key !== "string" ||
      !b.key ||
      b.key.length > 120 ||
      ![b.x, b.y, b.width, b.height].every(numeric) ||
      b.width <= 0 ||
      b.height <= 0
    )
      throw new Error("图层边界无效");
    const clean: Box = {
      key: b.key,
      x: b.x / scale,
      y: b.y / scale,
      width: b.width / scale,
      height: b.height / scale,
      ignored: !!b.ignored,
      selector:
        typeof b.selector === "string"
          ? b.selector.length <= 1024
            ? b.selector
            : undefined
          : undefined,
    };
    for (const key of ["semantic", "component"] as const) {
      const value = b[key];
      if (
        typeof value === "string" &&
        value.length <= 360 &&
        !/[\x00-\x1f`]/.test(value)
      )
        clean[key] = value;
    }
    if (b.kind && ["icon", "text", "container", "image"].includes(b.kind))
      clean.kind = b.kind;
    if (
      b.textOmitted === true ||
      (typeof b.text === "string" &&
        b.text.length > 2048 &&
        Array.from(b.text).length > 2048)
    )
      clean.textOmitted = true;
    else if (typeof b.text === "string" && b.text.trim())
      clean.text = b.text.replace(/\s+/gu, " ").trim();
    if (["左对齐", "居中", "右对齐"].includes(String(b.align)))
      clean.align = b.align;
    if (b.carousel === true) clean.carousel = true;
    if (
      typeof b.role === "string" &&
      /^(按钮|标题|导航|链接|输入框|页脚|插图|下载区|卡片|页头|列表|标签|选项卡)$/.test(
        b.role,
      )
    )
      clean.role = b.role;
    if (typeof b.parent === "string" && /^@dom-\d+$/.test(b.parent))
      clean.parent = b.parent;
    const shadow = shadowValue(b.shadow);
    if (shadow) clean.shadow = shadow;
    if (numeric(b.fontWeight) && b.fontWeight > 0 && b.fontWeight <= 1000)
      clean.fontWeight = b.fontWeight;
    for (const p of [
      "fontSize",
      "lineHeight",
      "letterSpacing",
      "radius",
      "borderWidth",
      "insetLeft",
      "insetRight",
    ] as const)
      if (numeric(b[p])) clean[p] = b[p] / scale;
    // Sketch's fully rounded corner sentinel can be Float.MAX_VALUE.
    if (
      typeof b.radius === "number" &&
      Number.isFinite(b.radius) &&
      b.radius >= 0
    ) {
      clean.radius = Math.min(
        b.radius / scale,
        clean.width / 2,
        clean.height / 2,
      );
    }
    for (const p of ["color", "background", "borderColor"] as const) {
      const value = b[p];
      if (typeof value === "string" && /^#[\da-f]{6}(ff)?$/i.test(value))
        clean[p] = value.slice(0, 7).toLowerCase();
    }
    return clean;
  });
  const part = c.segment;
  if (
    part &&
    (![part.index, part.total, part.yStart, part.yEnd].every(Number.isFinite) ||
      !Number.isInteger(part.index) ||
      !Number.isInteger(part.total) ||
      part.index < 1 ||
      part.index > part.total ||
      part.yStart < 0 ||
      Math.abs(part.yEnd - part.yStart - c.height / scale) > 0.01)
  )
    throw Error("分段范围无效");
  return {
    ...(part && { segment: part }),
    ...(c.tiles && { tiles: c.tiles, tileCount: c.tileCount }),
    ...(c.captureGroupId && {
      captureGroupId: c.captureGroupId,
      totalHeight: c.totalHeight,
      totalWidth: c.totalWidth,
    }),
    width: c.width / scale,
    height: c.height / scale,
    version: c.version.slice(0, 100),
    scale: c.scale,
    image: c.tiles?.[0].image ?? c.image,
    boxes,
  };
}

export function hit(c: Capture, x: number, y: number) {
  return c.boxes
    .filter(
      (b) => x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height,
    )
    .sort((a, b) => a.width * a.height - b.width * b.height)[0];
}

type Size = Pick<Capture, "width" | "height" | "segment" | "tiles">;
export function viewportNote(d: Size, a: Size) {
  if (Math.abs(d.width - a.width) < 1 && Math.abs(d.height - a.height) < 1)
    return "";
  const size = (c: Size) =>
    Number(c.width.toFixed(2)) + "×" + Number(c.height.toFixed(2));
  return (
    "视口不同（设计 " +
    size(d) +
    " vs 实测 " +
    size(a) +
    "），仅核对样式与局部尺寸。" +
    (!longPair(d, a) && !sameTail(d, a) && Math.abs(d.width - a.width) < 1
      ? "按顶部对齐，仅核对前 " + Math.min(d.height, a.height) + " px。"
      : "")
  );
}
export function overlapHeight(d: Size, a: Size) {
  if (
    Math.abs(d.width - a.width) < 1 &&
    d.height !== a.height &&
    "boxes" in d &&
    "boxes" in a &&
    desktopPair(d as Capture, a as Capture)
  )
    return Infinity;
  return !longPair(d, a) &&
    !sameTail(d, a) &&
    Math.abs(d.width - a.width) < 1 &&
    Math.abs(d.height - a.height) >= 1
    ? Math.min(d.height, a.height)
    : Infinity;
}
export function fluidWidth(size: Size, width: number) {
  return width >= size.width * 0.9;
}

// Reserve explicit unique IDs before geometry matching. Generated ordinals never identify a layer.
function geometry(
  master: Map<string, Box | null>,
  measured: Map<string, Box | null>,
  d: Capture,
  a: Capture,
  skip: Set<string>,
  offset?: { dx: number; shiftY: (b: Box) => number },
) {
  const pairs = new Map<string, Box>();
  const available: Box[] = [];
  const named = (key: string) => !key.startsWith("@");
  for (const [key, box] of measured) {
    if (named(key) && master.has(key)) {
      if (box) pairs.set(key, box);
    } else if (box && !box.ignored && !skip.has(key)) available.push(box);
  }
  // Keep vertical positions in logical pixels, including on long pages.
  const edges = desktopEdges(d, a);
  const norm = (b: Box, c: Capture) => {
    const width = fluidWidth(c, b.width) ? c.width : Math.max(d.width, a.width);
    const shift = c === a ? offset : undefined;
    const right = edges?.right(b, c);
    const x =
      b.x -
      (edges && right && c === a
        ? edges.dx
        : shift && !fluidWidth(c, b.width)
          ? shift.dx
          : 0);
    return {
      right,
      x: x / width,
      y: b.y - (shift?.shiftY(b) ?? 0),
      w: b.width / width,
      h: b.height,
    };
  };
  const hasPaint = (b: Box) => !!b.background || !!b.borderWidth;
  const candidates = available
    .map((box) => ({ box, ...norm(box, a) }))
    .sort((l, r) => l.x - r.x);
  // Tall pages can contain thousands of rows. A >= 50% overlap implies
  // that the candidate crosses the design element’s vertical midpoint.
  const bands = new Map<number, typeof candidates>();
  const band = (y: number) => Math.floor(y / 128);
  for (const r of candidates) {
    for (let i = band(r.y); i <= band(r.y + r.h); i++) {
      const rows = bands.get(i) ?? [];
      rows.push(r);
      bands.set(i, rows);
    }
  }
  const used = new Map<Box, Box | null>();
  for (const [key, box] of master) {
    if (
      !box ||
      box.ignored ||
      skip.has(key) ||
      (named(key) && measured.has(key))
    )
      continue;
    const q = norm(box, d);
    let best: Box | undefined,
      score = 0,
      runner = 0;
    for (const r of bands.get(band(q.y + q.h / 2)) ?? []) {
      if (r.x >= q.x + q.w) break;
      if (r.right !== q.right) continue;
      if (
        box.kind &&
        r.box.kind &&
        box.kind !== r.box.kind &&
        !(
          ["icon", "image"].includes(box.kind) &&
          ["icon", "image"].includes(r.box.kind)
        )
      )
        continue;
      if (
        box.text &&
        r.box.text &&
        box.text !== r.box.text &&
        (box.text.includes(r.box.text) || r.box.text.includes(box.text)) &&
        Math.max(box.width / r.box.width, r.box.width / box.width) > 1.18
      )
        continue;
      const w = Math.min(q.x + q.w, r.x + r.w) - Math.max(q.x, r.x);
      const h = Math.min(q.y + q.h, r.y + r.h) - Math.max(q.y, r.y);
      const smallVisual =
        (box.kind === "icon" || box.kind === "image") &&
        Math.max(box.width, box.height) <= 48;
      const maxRatio = smallVisual ? 1.85 : 1.5;
      const minIou = smallVisual ? 0.36 : 0.5;
      if (
        w <= 0 ||
        h <= 0 ||
        Math.max(r.w / q.w, q.w / r.w, r.h / q.h, q.h / r.h) > maxRatio
      )
        continue;
      const iou = (w * h) / (q.w * q.h + r.w * r.h - w * h);
      const distance = Math.hypot(
        (r.x - q.x + (r.w - q.w) / 2) / q.w,
        (r.y - q.y + (r.h - q.h) / 2) / q.h,
      );
      if (iou < minIou || distance > 0.35) continue;
      // Prefer a painted descendant to an equal transparent wrapper, but
      // never break a tie between unrelated identical-looking elements.
      const wrapper = r.box.parent && measured.get(r.box.parent);
      const nested =
        wrapper &&
        !hasPaint(wrapper) &&
        !wrapper.ignored &&
        Math.abs(wrapper.x - r.box.x) < 2 &&
        Math.abs(wrapper.y - r.box.y) < 2 &&
        Math.abs(wrapper.width - r.box.width) < 3 &&
        Math.abs(wrapper.height - r.box.height) < 3;
      const rank =
        iou / (1 + distance) +
        (nested && hasPaint(box) && hasPaint(r.box) ? 0.1 : 0);
      if (rank > score) {
        runner = score;
        score = rank;
        best = r.box;
      } else runner = Math.max(runner, rank);
    }
    if (!best || score - runner < 0.08) continue;
    const prior = used.get(best);
    if (prior === null) continue;
    if (prior) {
      const wrapper =
        offset && sameOutline(prior, box) && (!styled(prior) || !styled(box));
      if (wrapper && !styled(box)) continue;
      pairs.delete(prior.key);
      if (!wrapper) {
        used.set(best, null);
        continue;
      }
    }
    used.set(best, box);
    pairs.set(key, best);
  }
  return pairs;
}

function correspond(
  master: Map<string, Box | null>,
  measured: Map<string, Box | null>,
  d: Capture,
  a: Capture,
  skip: Set<string>,
) {
  const direct = geometry(master, measured, d, a, skip);
  const bands = alignment(d, a, skip);
  if (bands) {
    const shifted = geometry(master, measured, d, a, skip, bands);
    return shifted.size >= direct.size ? shifted : direct;
  }
  const offset = tailOffset(d, a, skip);
  if (!offset) return direct;
  const aligned = geometry(master, measured, d, a, skip, offset);
  if (
    aligned.size <= direct.size ||
    aligned.get(offset.left.key) !== offset.right
  )
    return direct;
  // A height delta alone is not evidence. Require a second, independent local landmark.
  for (const [key, r] of aligned) {
    const l = master.get(key);
    if (
      !l ||
      l.ignored ||
      r.ignored ||
      skip.has(key) ||
      skip.has(r.key) ||
      fluidWidth(d, l.width) ||
      l.width < 16 ||
      l.height < 8
    )
      continue;
    if (
      Math.abs(l.x + offset.dx - r.x) <= 3 &&
      Math.abs(l.y + offset.shiftY(r) - r.y) <= 3 &&
      Math.abs(l.width - r.width) <= 3 &&
      Math.abs(l.height - r.height) <= 3
    )
      return aligned;
  }
  return direct;
}

export function equivalent(
  key: string,
  a: string | number,
  b: string | number | undefined,
) {
  if (typeof a === "number" && typeof b === "number") {
    const diff = Math.abs(a - b);
    if (["x", "y", "width", "height", "insetLeft", "insetRight"].includes(key))
      return diff < 1.5;
    return (
      diff <= (key === "fontSize" || key === "letterSpacing" ? 0.2000001 : 0.5)
    );
  }
  if (
    (key === "color" || key === "background" || key === "borderColor") &&
    typeof a === "string" &&
    typeof b === "string" &&
    [a, b].every((v) => /^#[a-f0-9]{6}$/i.test(v))
  )
    return [1, 3, 5].every(
      (i) =>
        Math.abs(
          parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16),
        ) <= 3,
    );
  return a === b;
}
export function inspect(
  page: string,
  design: Capture,
  actual: Capture,
  skip: string[] = [],
  matched?: Map<string, Box>,
  decisions = new Map<string, Decision>(),
  notes: Notice[] = [],
  checks: import("./landmarks").StructureCheck[] = [],
  zones: ZonePlan[] = [],
): Pair {
  const issues: Issue[] = [];
  const frozen = new Set(skip);
  const index = (c: Capture) => {
    const map = new Map<string, Box | null>();
    for (const b of c.boxes) map.set(b.key, map.has(b.key) ? null : b);
    return map;
  };
  const overlap = overlapHeight(design, actual);
  const visible = (c: Capture) =>
    Number.isFinite(overlap)
      ? {
          ...c,
          boxes: c.boxes.filter((b) => b.y < overlap && b.y + b.height > 0),
        }
      : c;
  const left = visible(design),
    right = visible(actual);
  const plan = layoutPlan(left, right);
  const prepared = plan
    ? { design: left, matches: new Map<string, Box>() }
    : textPairs(left, right, frozen);
  design = prepared.design;
  const master = index(design),
    measured = index(right);
  const reserved = new Set([...prepared.matches.values()].map((b) => b.key));
  const matches = plan
    ? new Map<string, Box>()
    : correspond(
        new Map([...master].filter(([key]) => !prepared.matches.has(key))),
        new Map([...measured].filter(([key]) => !reserved.has(key))),
        design,
        actual,
        frozen,
      );
  if (plan) {
    notes.push(...plan.notes);
    checks.push(...plan.checks);
    zones.push(...plan.zones);
    for (const [key, decision] of plan.decisions) {
      decisions.set(key, decision);
      if (
        decision.confidence === "verified" &&
        decision.target &&
        measured.get(decision.target.key)
      )
        matches.set(key, decision.target);
    }
  }
  for (const [key, b] of prepared.matches) matches.set(key, b);
  const resolve = paintIndex(right);
  let rejected = 0;
  const reflow = reflowed(design.boxes, matches);
  const note = viewportNote(design, actual);
  for (const [key, box] of master) {
    let match = matches.get(key);
    const decision = decisions.get(key);
    // Geometry alone cannot establish the identity of unrelated text.
    if (
      box &&
      match &&
      !plan &&
      !design.tiles &&
      !actual.tiles &&
      box.key !== match.key &&
      box.text &&
      match.text &&
      box.text !== match.text &&
      !prepared.matches.has(key) &&
      !reflow.has(key) &&
      !isControl(box) &&
      !isControl(match) &&
      !box.carousel &&
      !match.carousel &&
      ![...box.text].some((c) => c.trim() && match!.text!.includes(c))
    ) {
      match = undefined;
      rejected++;
    }
    const accepted =
      !!box &&
      !!match &&
      !box.ignored &&
      !match.ignored &&
      !frozen.has(key) &&
      !frozen.has(match.key);
    if (!decision || (decision.confidence === "verified" && !accepted))
      decisions.set(key, {
        zone: decision?.zone ?? "页面",
        confidence: accepted ? "verified" : "low_confidence",
        target: accepted ? match : undefined,
      });

    const source = match ?? box;
    const x = source?.x ?? 0,
      y = source?.y ?? 0;
    const place = { key, x, y, selector: match?.selector };
    if (
      !match ||
      !box ||
      box.ignored ||
      match.ignored ||
      frozen.has(key) ||
      frozen.has(match.key)
    ) {
      issues.push({
        ...place,
        id: JSON.stringify([page, key, "match"]),
        status: 0,
        property: "匹配",
        expected: "",
        actual: "",
        advice:
          !box || !match
            ? "缺少唯一对应元素，请点选检查"
            : "动态区域或不可直接比较的图层",
      });
      continue;
    }
    matched?.set(key, match);
    const slot = decision?.slot;
    // When both DOM nodes are the same transparent wrapper, compare their
    // own CSS. Paint-owner inference is for layers without a DOM counterpart.
    const sameWrapper =
      box.kind === "container" &&
      match.kind === "container" &&
      !box.background &&
      !match.background &&
      !!box.selector &&
      (box.selector === match.selector ||
        (!!box.semantic && box.semantic === match.semantic));
    let expected = box,
      observed = sameWrapper ? match : resolve(match);
    const screen = !design.tiles && !actual.tiles;
    const l = screen && labelIn(box, design.boxes),
      r = screen && labelIn(match, actual.boxes);
    if (
      l &&
      r &&
      (l.text === r.text ||
        (differentScript(l.text!, r.text!) &&
          (isControl(box) || isControl(match) || !!box.background)))
    ) {
      expected = withInsets(box, l);
      observed = withInsets(observed, r);
    }
    const flexible =
      decision?.fluid || (l && r) || isControl(box) || isControl(match);

    for (const p of properties) {
      if (
        note &&
        (p === "x" ||
          p === "y" ||
          (p === "width" &&
            (fluidWidth(design, box.width) ||
              fluidWidth(actual, match.width))) ||
          (p === "height" &&
            (box.height >= design.height * 0.9 ||
              match.height >= actual.height * 0.9 ||
              box.y + box.height > overlap ||
              match.y + match.height > overlap)))
      )
        continue;
      if (
        slot &&
        ![
          "fontSize",
          "fontWeight",
          "lineHeight",
          "letterSpacing",
          "color",
        ].includes(p)
      )
        continue;
      if (
        flexible &&
        (p === "width" ||
          p === "x" ||
          p === "y" ||
          (p === "text" &&
            box.text &&
            match.text &&
            (decision?.dynamicText || differentScript(box.text, match.text))))
      )
        continue;
      const a = expected[p],
        b = observed[p];
      if (a === undefined) continue;
      // Adjacent reflowed spans have already been checked as joined copy.
      if (p === "text" && box.text && match.text)
        decisions.get(key)!.textChecked = true;
      if (reflow.has(key) && ["x", "y", "text", "width", "height"].includes(p))
        continue;
      if (p === "text" && !match.text) continue;
      // A changed string and different line metrics naturally change its frame.
      if (
        box.text &&
        match.text &&
        ((p === "width" &&
          (box.text !== match.text ||
            match.width > box.width * 1.3 ||
            (!!match.background && !box.background) ||
            (box.fontSize != null &&
              match.fontSize != null &&
              !equivalent("fontSize", box.fontSize, match.fontSize)))) ||
          (p === "height" &&
            ((box.lineHeight != null && match.lineHeight != null) ||
              match.height > 1.25 * box.height ||
              match.role === "按钮")))
      )
        continue;
      const same = equivalent(p, a, b);
      const status = b === undefined ? 0 : same ? 2 : 3;
      issues.push({
        ...place,
        id: JSON.stringify([page, key, p]),
        property: p,
        status,
        expected: String(a),
        actual: String(b ?? ""),
        advice:
          note +
          (match.key !== key || key.startsWith("@")
            ? "按位置和尺寸配对，请确认对应关系。"
            : "") +
          (status === 3
            ? "核对 " + p + "，目标 " + a + (typeof a === "number" ? "px" : "")
            : status === 2
              ? "该属性在容差内"
              : "实测值不可用"),
      });
    }
  }
  if (rejected)
    notes.push({
      confidence: "low_confidence",
      zone: "页面",
      count: rejected,
      reason: "文字不同且缺少独立锚点，未核对",
    });
  if (!issues.length)
    issues.push({
      key: "",
      id: JSON.stringify([page, "missing"]),
      property: "图层",
      status: 0,
      x: 0,
      y: 0,
      expected: "",
      actual: "",
      advice: "没有可比图层",
    });
  return { page, design, actual, issues };
}
