import { selectedFrame, figmaLayers } from "./figma";
import type { Board } from "./core/session";
import { listScript, properties } from "./scripts";
type Part = { type: string; text?: string; mimeType?: string; data?: string };
const limit = 96 * 1024 * 1024;
export async function readBody(response: Response, id?: number) {
  if (!response.ok) throw Error("MCP 返回 HTTP " + response.status);
  const stream = response.body?.getReader();
  if (!stream) return;
  let bytes = 0,
    data = "";
  const decoder = new TextDecoder();
  const sse = response.headers
    ?.get("content-type")
    ?.includes("text/event-stream");
  while (true) {
    const { value, done } = await stream.read();
    if (done) break;
    bytes += value.length;
    if (bytes > limit) {
      await stream.cancel();
      throw Error("MCP 响应超过 96 MB，请缩小选区");
    }
    const chunk = decoder.decode(value, { stream: true });
    data += chunk;
    // A Streamable HTTP server may leave the stream open after our reply.
    if (sse && chunk.includes("\n")) {
      const events = data.split(/\r?\n\r?\n/);
      data = events.pop()!;
      for (const event of events) {
        const result = parseRPC(event, id);
        if (result !== undefined) {
          await stream.cancel();
          return result;
        }
      }
    }
  }
  data += decoder.decode();
  if (!data.trim()) return;
  return parseRPC(data, id);
}
export function parseRPC(data: string, id?: number) {
  const raw = data.trim();
  for (const event of raw.startsWith("{") ? [raw] : raw.split(/\r?\n\r?\n/)) {
    const lines = event.split(/\r?\n/).filter((s) => s.startsWith("data:"));
    if (!lines.length && !event.startsWith("{")) continue;
    const msg = JSON.parse(
      lines.length ? lines.map((s) => s.slice(5)).join("\n") : event,
    );
    if (id !== undefined && msg.id !== undefined && msg.id !== id) continue;
    if (msg.error) throw Error(msg.error.message);
    if (msg.result?.isError)
      throw Error(msg.result.content?.[0]?.text || "MCP 执行失败");
    if ("result" in msg) return msg.result;
  }
}
export function unwrap(text = "") {
  const s = text.trim().replace(/^'|'$/g, "");
  if (!/^(%7B|\{)/i.test(s))
    throw Error(s.slice(0, 200) || "请在 Sketch 打开文稿");
  try {
    return JSON.parse(s.startsWith("%") ? decodeURIComponent(s) : s);
  } catch {
    throw Error("画板图层响应被截断或损坏，请分模块选择");
  }
}
export async function sketch(target?: Board) {
  const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
  if (target && (!uuid.test(target.document) || !uuid.test(target.board)))
    throw Error("画板 ID 无效");
  const call = await localTools("http://localhost:31126/mcp");
  await call("get_guide", { topic: "mcp" });
  await call("get_guide", { topic: "use" });
  const [result] = await call("run_code", {
    title: target ? "读取画板属性" : "列出打开的画板",
    script: target ? properties(target) : listScript,
  });
  const value = unwrap(result.text);
  if (!target)
    return value.boards.map((b: Board) => ({
      ...b,
      documentName: b.documentName.replace(/(?:%[0-9a-f]{2})+/gi, (s) => {
        try {
          return decodeURIComponent(s);
        } catch {
          return s;
        }
      }),
    }));
  const parts = await call("get_screenshot", {
    targetDocumentID: target.document,
    layerID: target.board,
  });
  const shot = parts.find((p) => p.type === "image");
  if (!shot && parts[0]?.text) {
    const path = screenshotPath(parts[0].text);
    if (path) return { ...value, path };
  }
  if (!shot?.data || !/^image\/(png|jpeg)$/.test(shot.mimeType || ""))
    throw Error(
      "Sketch 未返回画板图片 · " +
        (parts[0]?.text || "请缩小画板").slice(0, 220),
    );
  return { ...value, image: "data:" + shot.mimeType + ";base64," + shot.data };
}
export function screenshotPath(message: string) {
  const m =
    /^The screenshot has been generated at ((?:\/private)?\/var\/folders\/[a-z0-9_]{2}\/[a-z0-9_-]+\/T\/[A-F0-9-]{36}\/[A-F0-9-]{36}\.(?:png|jpe?g))$/i.exec(
      message.trim(),
    );
  return m?.[1];
}

async function localTools(endpoint: string) {
  let seq = 0,
    session = "";
  const signal = AbortSignal.timeout(
    endpoint === "http://localhost:31126/mcp" ? 90000 : 20000,
  );
  let protocol = "";
  async function rpc(method: string, params: object) {
    const headers = new Headers({
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    });
    if (session) headers.set("Mcp-Session-Id", session);
    if (protocol) headers.set("MCP-Protocol-Version", protocol);
    const request = () =>
      fetch(endpoint, {
        method: "POST",
        signal,
        credentials: "omit",
        redirect: "error",
        headers,
        body: JSON.stringify({
          jsonrpc: "2.0",
          ...(!method.startsWith("notifications/") && { id: ++seq }),
          method,
          params,
        }),
      });
    const response = await request().catch((e) => {
      if (
        endpoint !== "http://localhost:31126/mcp" ||
        method !== "initialize" ||
        signal.aborted ||
        !(e instanceof TypeError)
      )
        throw e;
      endpoint = "http://127.0.0.1:31126/mcp";
      return request();
    });
    session = response.headers.get("Mcp-Session-Id") || session;
    return readBody(response, seq);
  }
  async function call(name: string, args: object): Promise<Part[]> {
    const r = await rpc("tools/call", { name, arguments: args });
    if (!Array.isArray(r?.content)) throw Error("MCP 响应无效");
    return r.content;
  }
  const init = await rpc("initialize", {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "PixDiff", version: "1.4.0" },
  });
  protocol = init?.protocolVersion || "";
  await rpc("notifications/initialized", {});
  return call;
}

export const defaultFigmaPort = 3845;
export function validPort(value: string) {
  return /^\d{1,5}$/.test(value) && Number(value) > 0 && Number(value) <= 65535;
}

export async function figmaScreenshot(port = defaultFigmaPort) {
  return (await figmaSelection(port, false)).image;
}

export async function figmaSelection(
  port = defaultFigmaPort,
  withLayers = true,
) {
  let frame: ReturnType<typeof selectedFrame>;
  let context: Part[] = [];
  if (!validPort(String(port))) throw Error("请输入 1 到 65535 之间的本机端口");
  let parts: Part[];
  const empty = "请在 Figma 中选中一个画板或图层，再重试。";
  try {
    const call = await localTools("http://127.0.0.1:" + Number(port) + "/mcp");
    // A page listing indicates *no selection*. Some desktop versions still
    // return a page screenshot in this state. Never accept it as a frame.
    if (withLayers) {
      const metadata = await call("get_metadata", {}).catch((e) => {
        // Older servers may expose screenshots only. Never swallow selection
        // or transport errors and accidentally capture the entire page.
        if (
          /unknown tool|unsupported tool|(?:tool|get_metadata|method).*?(?:not found|not supported|not available)/i.test(
            e.message,
          )
        )
          return [];
        throw e;
      });
      frame = selectedFrame(metadata);
    }
    const target = frame ? { nodeId: frame.id } : {};
    parts = await call("get_screenshot", target);
    if (frame?.layers.length && parts.some((p) => p.type === "image"))
      context = await call("get_design_context", target).catch(() => []);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.startsWith("请在 Figma 中只选中")) throw error;
    if (/select|no node|选中|选区/i.test(message)) throw Error(empty);
    if (message.includes("96 MB")) throw error;
    throw Error(
      "无法读取 Figma 选区。打开桌面端设计文件，按 Shift + D 进入开发模式，在右侧启用 Desktop MCP，检查本机端口后重试。也可拖入 PNG 或抓取 HTML 原型。",
    );
  }
  const image = parts.find((p) => p.type === "image");
  if (!image?.data) throw Error(empty);
  if (
    !/^image\/(png|jpeg|webp)$/.test(image.mimeType || "") ||
    !/^[a-zA-Z0-9+/]+=*$/.test(image.data)
  )
    throw Error("Figma 截图无效，请重选画板或拖入 PNG。");
  let bytes;
  try {
    bytes = atob(image.data);
  } catch {
    throw Error("Figma 截图无效，请重选画板或拖入 PNG。");
  }
  const buffer = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) buffer[i] = bytes.charCodeAt(i);
  return {
    image: new Blob([buffer], { type: image.mimeType }),
    name: frame?.name ?? "Figma",
    meta: frame && {
      width: frame.width,
      height: frame.height,
      boxes: figmaLayers(frame.layers, context),
    },
  };
}
