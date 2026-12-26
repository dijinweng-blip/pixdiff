import { shadowValue } from "./core/shadow";
import type { Box } from "./core/evidence";

type TextPart = { text?: string };
const entities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  "#39": "'",
};
const decode = (value: string) =>
  value.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, key) => entities[key]);
function attributes(tag: string) {
  return Object.fromEntries(
    Array.from(tag.matchAll(/\s([\w-]+)="([^"]*)"/g), (m) => [
      m[1],
      decode(m[2]),
    ]),
  );
}

export function selectedFrame(parts: TextPart[]) {
  const intro = parts.find((p) =>
    /^(Currently selected nodes:|No nodeId was provided|No nodes? selected)/i.test(
      p.text?.trim() ?? "",
    ),
  )?.text;
  const ids = Array.from(intro?.matchAll(/^- (\d+:\d+):/gm) ?? [], (m) => m[1]);
  if (
    intro &&
    (!/^Currently selected nodes:/i.test(intro.trim()) || ids.length !== 1)
  )
    throw Error("请在 Figma 中只选中一个画板或图层，再重试。");
  const roots = parts.filter((p) => /^\s*<[\w-]+\s/.test(p.text ?? ""));
  if (roots.length > 1)
    throw Error("请在 Figma 中只选中一个画板或图层，再重试。");
  const xml = roots[0]?.text?.trim();
  if (!xml) return;
  const root = attributes(xml.split(">", 1)[0]);
  if (ids.length && root.id !== ids[0])
    throw Error("请在 Figma 中只选中一个画板或图层，再重试。");
  if (!/^\d+:\d+$/.test(root.id)) return;
  const width = Math.round(Number(root.width)),
    height = Math.round(Number(root.height));
  if (!(width > 0 && height > 0 && width < 100000 && height < 100000)) return;
  const layers: Box[] = [];
  // Desktop MCP reports every layer in the same coordinate system,
  // including children of a nested selection. Subtract the root only once.
  for (const m of xml.matchAll(
    /<(text|rounded-rectangle|rectangle|frame|component|instance|group)\s[^<>]+>/g,
  )) {
    const a = attributes(m[0]);
    const x = Number(a.x) - Number(root.x ?? 0),
      y = Number(a.y) - Number(root.y ?? 0),
      w = Number(a.width),
      h = Number(a.height);
    if (
      !a.id ||
      a.id.length > 120 ||
      a.visible === "false" ||
      w <= 0 ||
      h <= 0 ||
      ![x, y, w, h].every((n) => Math.abs(n) < 100000)
    )
      continue;
    layers.push({
      key: a.id,
      kind: m[1] === "text" ? "text" : "container",
      ...(m[1] === "rectangle" &&
      /插画|预览|插图|illustration|preview/i.test(a.name ?? "") &&
      w >= 180 &&
      h >= 120
        ? { role: "插图" }
        : {}),
      x,
      y,
      width: w,
      height: h,
    });
    if (layers.length >= 10000) break;
  }
  return {
    id: root.id,
    name: root.name?.trim().slice(0, 120) || "Figma",
    width,
    height,
    layers,
  };
}

// Treat design context as inert text. Never execute JSX, load assets or use
// layer names as copy. Only accept literal styles linked by Figma node ID.
export function textLayers(layers: Box[], parts: TextPart[]): Box[] {
  const values = new Map<string, Partial<Box> | null>();
  for (const { text } of parts) {
    if (!text || text.length > 4_000_000) continue;
    for (const m of text.matchAll(/<p\s[^<>]*>([^<>{}]{1,4096})<\/p>/g)) {
      const attrs = attributes(m[0].split(">", 1)[0]);
      const id = attrs["data-node-id"],
        content = decode(m[1]).trim();
      if (!id || !content || !attrs.className) continue;
      const style: Partial<Box> = { text: content };
      for (const token of attrs.className.split(/\s+/)) {
        const weight = fontWeight(token);
        if (weight) style.fontWeight = weight;
        const px = /^(text|leading|tracking)-\[(-?\d+(?:\.\d+)?)px\]$/.exec(
          token,
        );
        if (px) {
          const key =
            px[1] === "text"
              ? "fontSize"
              : px[1] === "leading"
                ? "lineHeight"
                : "letterSpacing";
          const n = Number(px[2]);
          if (Math.abs(n) < 10000 && (key === "letterSpacing" || n > 0))
            style[key] = n;
        }
        const color = /^text-\[(#[\da-f]{6})\]$/i.exec(token);
        if (color) style.color = color[1].toLowerCase();
        if (token === "text-white" || token === "text-black")
          style.color = token === "text-white" ? "#ffffff" : "#000000";
      }
      values.set(id, values.has(id) ? null : style);
    }
  }
  return layers.flatMap((b) => {
    const style = b.kind === "text" ? values.get(b.key) : undefined;
    return style ? [{ ...b, ...style }] : [];
  });
}

// Only explicit weight utilities or the style suffix of a Figma font name.
function fontWeight(token: string) {
  const named = /^font-(?:\['[^']+:([\w-]+)'\]|([a-z]+))$/i.exec(token);
  const numeric = /^font-\[([1-9]00)\]$/.exec(token);
  if (numeric) return Number(numeric[1]);
  if (!named) return;
  const weights: Record<string, number> = {
    thin: 100,
    extralight: 200,
    light: 300,
    normal: 400,
    regular: 400,
    medium: 500,
    semibold: 600,
    demibold: 600,
    bold: 700,
    extrabold: 800,
    black: 900,
  };
  const key = (named[1] || named[2]).replace(/[_-]/g, "").toLowerCase();
  return Object.hasOwn(weights, key) ? weights[key] : undefined;
}

function paintStyle(tokens: string[], box: Box) {
  const style: Partial<Box> = {};
  for (const token of tokens) {
    const radius = /^rounded-\[(\d+(?:\.\d+)?)px\]$/.exec(token);
    if (radius && Number(radius[1]) < 100000) style.radius = Number(radius[1]);
    if (token === "rounded-full")
      style.radius = Math.min(box.width, box.height) / 2;
    if (token === "rounded-none") style.radius = 0;
    const paint =
      /^(bg|border)-(?:\[(#[a-f\d]{6}(?:ff)?)\]|(white|black))$/i.exec(token);
    if (paint)
      style[paint[1] === "bg" ? "background" : "borderColor"] =
        paint[2]?.slice(0, 7).toLowerCase() ??
        (paint[3] === "white" ? "#ffffff" : "#000000");
    const stroke = /^border(?:-(?:\[(\d+(?:\.\d+)?)px\]|(0|2|4|8)))?$/.exec(
      token,
    );
    if (stroke) style.borderWidth = Number(stroke[1] ?? stroke[2] ?? 1);
    const shadow = /^shadow-\[([^\]]+)\]$/.exec(token);
    if (shadow) style.shadow = shadowValue(shadow[1].replaceAll("_", " "));
    if (token === "shadow-none") style.shadow = "none";
  }
  if (tokens.some((t) => /^rounded-(?:t|r|b|l|s|e)/.test(t)))
    delete style.radius;
  if (
    tokens.some((t) =>
      /^border-(?:dashed|dotted|double|[trblxyse](?:-|$))/.test(t),
    )
  ) {
    delete style.borderWidth;
    delete style.borderColor;
  }
  return style;
}

export function figmaLayers(layers: Box[], parts: TextPart[]) {
  const text = textLayers(layers, parts);
  const classes = new Map<string, string[] | null>();
  for (const { text: source } of parts) {
    if (!source || source.length > 4_000_000) continue;
    for (const m of source.matchAll(
      /<(?:div|button|a|section|article|span)\s[^<>]+>/g,
    )) {
      const attrs = attributes(m[0]),
        id = attrs["data-node-id"];
      if (!id || !attrs.className) continue;
      classes.set(id, classes.has(id) ? null : attrs.className.split(/\s+/));
    }
  }
  const shapes: Box[] = [];
  for (const b of layers) {
    const tokens = classes.get(b.key);
    if (b.kind !== "container") continue;
    if (!tokens && text.length && b.role === "插图")
      shapes.push({ ...b, kind: "image" });
    if (!tokens) continue;
    const paint = paintStyle(tokens, b);
    if (Object.values(paint).some((v) => v != null))
      shapes.push({ ...b, ...paint });
  }
  return [...text, ...shapes];
}
