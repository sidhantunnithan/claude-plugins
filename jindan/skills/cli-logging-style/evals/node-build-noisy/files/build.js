const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const src = process.argv[2] || "src";
const out = process.argv[3] || "dist";

console.log("=== BUILD START ===", new Date());
if (fs.existsSync(out)) {
  console.log("removing old dist", out);
  fs.rmSync(out, { recursive: true });
}
fs.mkdirSync(out);

console.log("linting...");
for (const f of fs.readdirSync(src).filter((f) => f.endsWith(".js"))) {
  console.log("lint", f);
  execSync(`node --check "${path.join(src, f)}"`, { stdio: "inherit" });
}

console.log("bundling...");
let bundle = "";
for (const f of fs.readdirSync(src).filter((f) => f.endsWith(".js")).sort()) {
  console.log("add", f, fs.statSync(path.join(src, f)).size);
  bundle += fs.readFileSync(path.join(src, f), "utf8") + "\n";
}
fs.writeFileSync(path.join(out, "bundle.js"), bundle);

console.log("running hook...");
if (process.env.BUILD_HOOK) execSync(process.env.BUILD_HOOK, { stdio: "inherit" });

console.log(path.join(out, "bundle.js"));
console.log("=== BUILD DONE ===", new Date());
