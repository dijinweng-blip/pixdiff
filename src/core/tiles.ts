import type { Capture, Box } from "./evidence";
import { splitPage, SEGMENT_HEIGHT } from "./segments";

export type Tile = {
  index: number;
  yStart: number;
  yEnd: number;
  image: string;
  version?: string;
};
export const imageData = (v: unknown): v is string =>
  typeof v === "string" &&
  /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(v);

export function remaining(c?: Capture) {
  return (c?.tileCount ?? c?.tiles?.length ?? 0) - (c?.tiles?.length ?? 0);
}

export function validateTiles(c: Capture) {
  const parts = splitPage(c.height);
  if (
    !Array.isArray(c.tiles) ||
    !c.tiles.length ||
    (c.tileCount ?? c.tiles.length) !== parts.length
  )
    throw Error("长页切片数量不符");
  let last = 0;
  for (const t of c.tiles) {
    const part = parts[t.index - 1];
    if (
      !part ||
      !Number.isInteger(t.index) ||
      t.index <= last ||
      t.yStart !== part.yStart ||
      t.yEnd !== part.yEnd ||
      !imageData(t.image)
    )
      throw Error("长页切片范围或图片无效");
    last = t.index;
  }
}

// Tile-local DOM ordinals restart at zero. Preserve named keys and parent references.
function globalBox(b: Box, tile: Tile): Box {
  const key = (s: string) =>
    s.replace(
      /^@(dom|layer)-(\d+)$/,
      (_, kind, n) => "@" + kind + "-" + ((tile.index - 1) * 10000 + Number(n)),
    );
  return {
    ...b,
    key: key(b.key),
    parent: b.parent && key(b.parent),
    y: b.y + tile.yStart,
  };
}

export function appendTile<T extends Capture>(
  previous: T | undefined,
  shot: T,
): T {
  const part = shot.segment!;
  const { index, total, yStart, yEnd } = part;
  if (
    !Number.isInteger(total) ||
    total < 2 ||
    (total - 1) * SEGMENT_HEIGHT >= 100000 ||
    (shot.totalWidth != null && shot.totalWidth !== shot.width)
  )
    throw Error("长页分片元数据无效");
  const tile = {
    index,
    yStart,
    yEnd,
    image: shot.image,
    version: shot.version,
  };
  const height =
    shot.totalHeight ??
    (index === total ? yEnd : (previous?.height ?? total * SEGMENT_HEIGHT));
  if (
    previous &&
    (previous.width !== shot.width ||
      previous.tileCount !== total ||
      (shot.totalHeight && Math.abs(previous.height - height) > 2))
  )
    throw Error("同一次采集的长页尺寸不一致，请重新采集");
  const tiles = [
    ...(previous?.tiles ?? []).filter((t) => t.index !== index),
    tile,
  ].sort((a, b) => a.index - b.index);
  const boxes = [
    ...(previous?.boxes ?? []).filter((b) => b.y < yStart || b.y >= yEnd),
    ...shot.boxes.map((b) => globalBox(b, tile)),
  ].sort((a, b) => a.y - b.y);
  const full = {
    ...shot,
    segment: undefined,
    totalHeight: undefined,
    totalWidth: undefined,
    width: shot.width,
    height,
    image: tiles[0].image,
    tiles,
    tileCount: total,
    boxes,
    version: shot.captureGroupId ?? tiles.map((t) => t.version).join(":"),
    truncated: !!(previous?.truncated || shot.truncated),
  };
  validateTiles(full);
  return full;
}

export function joinParts<T extends Capture>(parts: T[]): T {
  let result: T | undefined;
  for (const p of parts) result = appendTile(result, p);
  if (!result || remaining(result)) throw Error("长页切片不完整");
  return result;
}

export function tilesIn(c: Capture, viewBox?: string): Tile[] {
  const tiles = c.tiles ?? [
    { index: 1, yStart: 0, yEnd: c.height, image: c.image },
  ];
  if (!viewBox) return tiles;
  const [, top, , height] = viewBox.split(" ").map(Number);
  return tiles.filter((t) => t.yEnd > top && t.yStart < top + height);
}
