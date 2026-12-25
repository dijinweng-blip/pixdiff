import { chromium } from "playwright";
import fs from "node:fs";

function renderIcon(size) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");

  function tile(x, width, radius, top, bottom, border) {
    const fill = ctx.createLinearGradient(x, x, x + width * 0.55, x + width);
    fill.addColorStop(0, top);
    fill.addColorStop(1, bottom);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x, x, width, width, radius);
    ctx.fill();
    if (border) {
      ctx.strokeStyle = border;
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
  }

  // Leave a 16px transparent margin on the Chrome Web Store icon.
  const padding = size === 128 ? 16 : 0;
  const scale = (size - padding * 2) / 48;
  ctx.translate(padding, padding);
  ctx.scale(scale, scale);
  tile(0, 48, 11, "#1744a3", "#061641");

  if (size === 16) {
    // Snap the viewfinder and cross to whole pixels at toolbar size.
    ctx.resetTransform();
    tile(3, 8, 2, "#579fff", "#165aff");
    tile(6, 7, 2, "#60e7ff", "#1383ff");
    ctx.fillStyle = "#a4eaff";
    ctx.fillRect(10, 2, 4, 1);
    ctx.fillRect(13, 2, 1, 4);
    ctx.fillRect(2, 13, 4, 1);
    ctx.fillRect(2, 10, 1, 4);
    ctx.fillStyle = "#fff";
    ctx.fillRect(6, 8, 5, 1);
    ctx.fillRect(8, 6, 1, 5);
  } else {
    ctx.strokeStyle = "#98e5ff";
    ctx.lineWidth = 2.4;
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.stroke(new Path2D("M14 6H6V14 M34 6H42V14 M6 34V42H14 M34 42H42V34"));
    tile(10, 21, 4.5, "#409bff", "#104afa", "#82c6ff");
    tile(17, 21, 4.5, "#5be2ff", "#1973ff", "#e2faff");
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2.8;
    ctx.stroke(new Path2D("M20 24.5H29 M24.5 20V29"));
  }
  return canvas.toDataURL().split(",")[1];
}

const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL,
});
try {
  const page = await browser.newPage();
  for (const size of [16, 32, 48, 128]) {
    const data = await page.evaluate(renderIcon, size);
    fs.writeFileSync(`public/icon${size}.png`, Buffer.from(data, "base64"));
  }
} finally {
  await browser.close();
}
