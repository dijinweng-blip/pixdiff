import { chromium } from "playwright";
import fs from "node:fs";
const b = await chromium.launch();
const p = await b.newPage();
for (const size of [16, 32, 48, 128]) {
  const data = await p.evaluate((n) => {
    const c = document.createElement("canvas");
    c.width = c.height = n;
    const g = c.getContext("2d");
    g.scale(n / 32, n / 32);
    const gradient = g.createLinearGradient(2, 0, 30, 32);
    gradient.addColorStop(0, "#50adff");
    gradient.addColorStop(1, "#1854ed");
    g.fillStyle = gradient;
    g.beginPath();
    g.roundRect(0, 0, 32, 32, 8);
    g.fill();
    g.lineWidth = 1.8;
    g.lineJoin = "round";
    g.strokeStyle = "white";
    g.stroke(
      new Path2D(
        "M9 7 H23 L28 13 16 26 4 13 Z M4 13 H28 M13 7 L11 13 16 26 21 13 19 7",
      ),
    );
    return c.toDataURL().split(",")[1];
  }, size);
  fs.writeFileSync("public/icon" + size + ".png", Buffer.from(data, "base64"));
}
await b.close();
