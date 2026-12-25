import { interactive } from "./core/report";
import type { RecordQA } from "./review";
import type { Capture } from "./core/evidence";
import { tilesIn } from "./core/tiles";
import { itemKey } from "./handoff";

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

export type ExportEntry = {
  record: RecordQA;
  ignored: ReadonlySet<string>;
};

export async function exportHtml(
  recordOrEntries: RecordQA | readonly ExportEntry[],
  ignored = new Set<string>(),
  lang: import("./i18n").Language = "zh-CN",
) {
  const entries: readonly ExportEntry[] = Array.isArray(recordOrEntries)
    ? recordOrEntries
    : [{ record: recordOrEntries as RecordQA, ignored }];
  const pages = entries.map(({ record, ignored: hidden }) =>
    hidden.size
      ? {
          ...record,
          issues: record.issues.filter((f) => !hidden.has(itemKey(f))),
        }
      : record,
  );
  try {
    return interactive({ pages }, undefined, undefined, lang);
  } catch (e) {
    if (!(e instanceof Error) || !e.message.includes("50 MB")) throw e;
  }
  const shrunk = await Promise.all(
    pages.map(async (page) => ({
      ...page,
      design: await reduce(page.design, 0.88),
      actual: await reduce(page.actual, 0.88),
    })),
  );
  return interactive({ pages: shrunk }, undefined, undefined, lang);
}
