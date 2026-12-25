export type Config = {
  language?: import("./i18n").Language;
  url: string;
  model: string;
  key: string;
};
export type PluginContext = {
  models: {
    generateText: (request: {
      signal: AbortSignal;
      model: string;
      system: string;
      prompt: string;
      references: { url: string }[];
    }) => Promise<{ text: string }>;
  };
};
export function endpoint(base: string) {
  const u = new URL(base.trim());
  if (
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    !(
      u.protocol === "https:" ||
      (u.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(u.hostname))
    )
  )
    throw Error("请输入 HTTPS 或本机模型接口地址");
  if (!u.pathname.endsWith("/chat/completions"))
    u.pathname = u.pathname.replace(/\/+$/, "") + "/chat/completions";
  return u;
}
export function client(cfg: Config): PluginContext["models"] {
  return {
    async generateText({ signal, model, system, prompt, references }) {
      const res = await fetch(endpoint(cfg.url), {
        method: "POST",
        redirect: "error",
        credentials: "omit",
        signal: AbortSignal.any([signal, AbortSignal.timeout(120000)]),
        headers: {
          "Content-Type": "application/json",
          ...(cfg.key ? { Authorization: "Bearer " + cfg.key } : {}),
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: "system",
              content:
                system +
                (cfg.language === "en"
                  ? " Return all JSON title and advice values in English."
                  : ""),
            },
            {
              role: "user",
              content: [
                { type: "text", text: prompt },
                ...references.map((r) => ({ type: "image_url", image_url: r })),
              ],
            },
          ],
        }),
      });
      if (!res.ok)
        throw Error(
          "模型接口返回 HTTP " + res.status + "，请检查地址、密钥与余额",
        );
      const text = (await res.json()).choices?.[0]?.message?.content;
      if (!text || typeof text !== "string") throw Error("模型未返回有效结果");
      return { text };
    },
  };
}
