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
  for (const m of xml.matchAll(/<text\s[^>]+>/g)) {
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
    layers.push({ key: a.id, kind: "text", x, y, width: w, height: h });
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
    for (const m of text.matchAll(/<p\s[^>]*>([^<>{}]{1,4096})<\/p>/g)) {
      const attrs = attributes(m[0].split(">", 1)[0]);
      const id = attrs["data-node-id"],
        content = decode(m[1]).trim();
      if (!id || !content || !attrs.className) continue;
      const style: Partial<Box> = { text: content };
      for (const token of attrs.className.split(/\s+/)) {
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
    const style = values.get(b.key);
    return style ? [{ ...b, ...style }] : [];
  });
}
