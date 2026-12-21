import { readFileSync, writeFileSync } from "node:fs";
const bundled = ["react", "react-dom", "scheduler", "lucide-react"];
const text = bundled.map(
  (name) =>
    name + "\n\n" + readFileSync("node_modules/" + name + "/LICENSE", "utf8"),
);
writeFileSync("public/BUNDLED_LICENSES.txt", text.join("\n\n"));
