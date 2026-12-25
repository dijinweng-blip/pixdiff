import { execFileSync } from "node:child_process";
import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from "node:fs";
const { version } = JSON.parse(readFileSync("dist/manifest.json"));
mkdirSync("release", { recursive: true });
// Keep the offline package small. Only the repository has the demo media.
const repo = "dijinweng-blip/ui-pixel-qa-extension";
const readme = readFileSync("README.md", "utf8")
  .replaceAll("./public/", "./")
  .replaceAll(
    "./docs/assets/",
    `https://raw.githubusercontent.com/${repo}/v${version}/docs/assets/`,
  )
  .replaceAll("./docs/", `https://github.com/${repo}/blob/v${version}/docs/`);
writeFileSync("dist/README.md", readme);
copyFileSync("PRIVACY.md", "dist/PRIVACY.md");
copyFileSync("LICENSE", "dist/LICENSE");
execFileSync(
  "zip",
  [
    "-q",
    "-FS",
    "-r",
    "../release/sketch-web-qa-extension-v" + version + ".zip",
    ".",
    "-x",
    "*.DS_Store",
  ],
  { cwd: "dist" },
);
