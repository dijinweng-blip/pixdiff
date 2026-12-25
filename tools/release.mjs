import { execFileSync } from "node:child_process";
import { mkdirSync, copyFileSync, readFileSync } from "node:fs";
const { version } = JSON.parse(readFileSync("dist/manifest.json"));
mkdirSync("release", { recursive: true });
copyFileSync("README.md", "dist/README.md");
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
