import { type Capture, parseCapture, type Box } from "./core/evidence";
import { type Board } from "./core/session";
import { splitPage } from "./core/segments";
import {
  outputScaleFor,
  longPage,
  prepareCapture,
  snapshot,
} from "./capture.js";
import { joinParts, type Tile } from "./core/tiles";
export type Design = Capture & {
  name: string;
  board?: Board;
  sourceKind?: "sketch" | "image" | "web" | "figma";
  sourceUrl?: string;
};
export type Metadata = {
  width: number;
  height: number;
  boxes: Box[];
  path?: string;
  image?: string;
};
export async function connect<T>(board?: Board): Promise<T> {
  const r = await chrome.runtime.sendMessage({ type: "sketch", board });
  if (r.error) throw Error(r.error);
  return r.value;
}
export async function designFor(
  file: Blob,
  name: string,
  board?: Board,
  meta?: Metadata,
): Promise<Design> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type))
    throw Error("请选择 PNG、JPG 或 WebP 图片");
  const bmp = await createImageBitmap(file);
  try {
    const width = meta?.width ?? bmp.width,
      height = meta?.height ?? bmp.height;
    if (
      Math.abs(bmp.width - (width * bmp.height) / height) >
      Math.max(3, 0.01 * bmp.width)
    )
      throw Error("图片比例与画板不符，请重选");
    if (!width || !height || width >= 100000 || height >= 100000)
      throw Error("画板或图片尺寸超出范围");
    const tiles: Tile[] = [];
    const parts = splitPage(height);
    for (const { index, yStart, yEnd } of parts) {
      const c = document.createElement("canvas");
      const scale = outputScaleFor(width, yEnd - yStart, bmp.width / width);
      c.width = Math.max(1, Math.round(width * scale));
      c.height = Math.max(1, Math.round((yEnd - yStart) * scale));
      const g = c.getContext("2d");
      if (!g) throw Error("画布内存不足");
      g.drawImage(
        bmp,
        0,
        (yStart * bmp.height) / height,
        bmp.width,
        ((yEnd - yStart) * bmp.height) / height,
        0,
        0,
        c.width,
        c.height,
      );
      tiles.push({ index, yStart, yEnd, image: c.toDataURL("image/png") });
      c.width = c.height = 0;
    }
    return {
      ...parseCapture({
        width,
        height,
        version: crypto.randomUUID(),
        scale: 1,
        boxes: meta?.boxes ?? [],
        image: tiles[0].image,
        ...(tiles.length > 1 && { tiles }),
      }),
      name,
      board,
      sourceKind: board ? "sketch" : "image",
    };
  } finally {
    bmp.close();
  }
}
export async function captureWebAsDesign(
  tab: chrome.tabs.Tab & { id: number; url: string },
  progress: (text: string) => void,
): Promise<Design> {
  const area = await prepareCapture(tab, 0, 0);
  let cap: Capture;
  if (area.bounds.viewport) {
    progress("抓取基准视口");
    cap = parseCapture(await snapshot(tab));
  } else {
    const shots: Capture[] = [];
    await longPage(
      area,
      tab,
      async (frame: Capture) => {
        if (frame.truncated)
          throw Error("可见元素超过 10000 个，请精简后再采集");
        shots.push(parseCapture(frame));
      },
      ({ index, total }: { index: number; total: number }) =>
        progress("抓取基准网页 " + index + " / " + total),
    );
    cap = shots.length === 1 ? shots[0] : joinParts(shots);
  }
  const fallback = (() => {
    try {
      const u = new URL(tab.url);
      return u.hostname || u.pathname.split("/").pop() || "网页基准";
    } catch {
      return "网页基准";
    }
  })();
  return {
    ...cap,
    name: tab.title?.trim() || fallback,
    sourceKind: "web",
    sourceUrl: tab.url,
  };
}
export async function capture(
  tab: chrome.tabs.Tab,
  design: Design,
  progress: (text: string) => void,
) {
  // Bitmap-only designs are compared at the page width, not at Retina pixels.
  const structured = Boolean(
    design.board ||
    design.sourceKind === "web" ||
    (design.sourceKind === "figma" && design.boxes.length),
  );
  const area = await prepareCapture(
    tab,
    design.height,
    structured ? 0 : design.width,
  );
  if (area.bounds.viewport) {
    progress("采集当前视口");
    return parseCapture(await snapshot(tab));
  }
  const shots: Capture[] = [];
  await longPage(
    area,
    tab,
    async (frame: Capture) => {
      if (frame.truncated) throw Error("可见元素超过 10000 个，请精简后再采集");
      shots.push(parseCapture(frame));
    },
    ({ index, total }: { index: number; total: number }) =>
      progress("采集网页 " + index + " / " + total),
  );
  return shots.length === 1 ? shots[0] : joinParts(shots);
}
