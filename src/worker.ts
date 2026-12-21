import { sketch } from "./mcp";
chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(console.error);
});
chrome.storage.local
  .setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" })
  .catch(console.error);
chrome.runtime.onMessage.addListener((msg, sender, send) => {
  if (
    sender.url !== chrome.runtime.getURL("index.html") ||
    msg?.type !== "sketch"
  )
    return;
  sketch(msg.board).then(
    (value) => send({ value }),
    (e) =>
      send({
        error:
          e.name === "TimeoutError"
            ? "Sketch 读取超时，请检查画板或服务状态"
            : e.message === "Failed to fetch"
              ? "无法连接本机 Sketch。请打开文稿并在 Sketch 中启用 MCP 服务。"
              : e.message,
      }),
  );
  return true;
});
