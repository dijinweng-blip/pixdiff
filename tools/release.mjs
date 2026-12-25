import { execFileSync } from "node:child_process";
import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from "node:fs";
const { version } = JSON.parse(readFileSync("dist/manifest.json"));
mkdirSync("release", { recursive: true });
// Keep the offline package small. Only the repository has the demo media.
const repo = "dijinweng-blip/pixdiff";
// Acceptance builds can precede the version tag.
for (const file of ["README.md", "README.en.md"]) {
  const readme = readFileSync(file, "utf8")
    .replaceAll("./public/", "./")
    .replaceAll(
      "./docs/assets/",
      `https://raw.githubusercontent.com/${repo}/main/docs/assets/`,
    )
    .replaceAll("./docs/", `https://github.com/${repo}/blob/main/docs/`);
  writeFileSync("dist/" + file, readme);
}
copyFileSync("PRIVACY.md", "dist/PRIVACY.md");
copyFileSync("LICENSE", "dist/LICENSE");
execFileSync(
  "zip",
  [
    "-q",
    "-FS",
    "-r",
    "../release/pixdiff-v" + version + ".zip",
    ".",
    "-x",
    "*.DS_Store",
  ],
  { cwd: "dist" },
);
