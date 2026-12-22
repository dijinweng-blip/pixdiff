import { interactive } from "./core/report";
import type { RecordQA } from "./review";
import type { Capture } from "./core/evidence";
import { tilesIn } from "./core/tiles";
async function reduce<T extends Capture>(c: T, quality: number): Promise<T> {
  const tiles = [];
  for (const tile of tilesIn(c)) {
    const bitmap = await createImageBitmap(
      await (await fetch(tile.image)).blob(),
    );
    const canvas = document.createElement("canvas");
    try {
      const scale = Math.min(1, c.width / bitmap.width, 2000 / bitmap.width);
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const g = canvas.getContext("2d");
      if (!g) throw Error("无法分配报告画布");
      g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const image = canvas.toDataURL("image/webp", quality);
      if (!image.startsWith("data:image/")) throw Error("报告压缩失败");
      tiles.push({ ...tile, image });
    } finally {
      bitmap.close();
      canvas.width = canvas.height = 0;
    }
  }
  return { ...c, image: tiles[0].image, tiles: c.tiles ? tiles : undefined };
}
import { itemKey } from "./handoff";
export async function exportHtml(
  record: RecordQA,
  ignored = new Set<string>(),
) {
  const include = (f: import("./core/visual").Finding) =>
    !ignored.has(itemKey(f));
  try {
    return interactive({ pages: [record] }, undefined, include);
  } catch (e) {
    if (!(e instanceof Error) || !e.message.includes("50 MB")) throw e;
  }
  const design = await reduce(record.design, 0.88),
    actual = await reduce(record.actual, 0.88);
  return interactive(
    { pages: [{ ...record, design, actual }] },
    undefined,
    include,
  );
}
