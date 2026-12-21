import type { Board } from "./core/session";
import { listScript, properties } from "./scripts";
type Part = { type: string; text?: string; mimeType?: string; data?: string };
const limit = 96 * 1024 * 1024;
export async function readBody(response: Response) {
  if (!response.ok) throw Error("Sketch MCP 返回 HTTP " + response.status);
  const stream = response.body?.getReader();
  if (!stream) return;
  let bytes = 0,
    data = "";
  const decoder = new TextDecoder();
  while (true) {
    const { value, done } = await stream.read();
    if (done) break;
    bytes += value.length;
    if (bytes > limit) {
      await stream.cancel();
      throw Error(
        "Sketch 画板属性或图像响应超过 96 MB，请精简画板或分模块选择",
      );
    }
    data += decoder.decode(value, { stream: true });
  }
  data += decoder.decode();
  if (!data.trim()) return;
  return parseRPC(data);
}
export function parseRPC(data: string) {
  const lines = data.split(/\r?\n/).filter((s) => s.startsWith("data:"));
  const msg = JSON.parse(lines.length ? lines.at(-1)!.slice(5) : data);
  if (msg.error) throw Error(msg.error.message);
  if (msg.result?.isError)
    throw Error(msg.result.content?.[0]?.text || "Sketch 执行失败");
  return msg.result;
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
  let seq = 0,
    session = "";
  const signal = AbortSignal.timeout(90000);
  let endpoint = "http://localhost:31126/mcp";
  async function rpc(method: string, params: object) {
    const headers = new Headers({
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    });
    if (session) headers.set("Mcp-Session-Id", session);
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
        method !== "initialize" ||
        signal.aborted ||
        !(e instanceof TypeError)
      )
        throw e;
      endpoint = "http://127.0.0.1:31126/mcp";
      return request();
    });
    session = response.headers.get("Mcp-Session-Id") || session;
    return readBody(response);
  }
  async function call(name: string, args: object): Promise<Part[]> {
    const r = await rpc("tools/call", { name, arguments: args });
    if (!Array.isArray(r?.content)) throw Error("Sketch MCP 响应无效");
    return r.content;
  }
  await rpc("initialize", {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "sketch-web-qa", version: "1.0.0" },
  });
  await rpc("notifications/initialized", {});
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
