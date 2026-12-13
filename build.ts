// bun run build.ts  →  dist/ (static site)
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";

// Include local edits and untracked generator sources. Only the digest ships.
const sources = readdirSync("src", { recursive: true, encoding: "utf8" })
  .filter(path => path.endsWith(".ts")).map(path => "src/" + path.replaceAll("\\", "/"));
sources.push("build.ts", "bun.lock", "node_modules/manifold-3d/manifold.wasm");
const generator = createHash("sha256");
for (const path of sources.sort()) {
  const hash = createHash("sha256").update(readFileSync(path)).digest("hex");
  generator.update(hash + "  " + path + "\n");
}

rmSync("dist", { recursive: true, force: true }); mkdirSync("dist");
const r = await Bun.build({
  define: { GENERATOR_SOURCE_DIGEST: JSON.stringify(generator.digest("hex")) },
  entrypoints: ["src/main.ts", "src/worker.ts", "src/inspection-worker.ts", "src/legacy-uniform.ts"],
  outdir: "dist", target: "browser", format: "esm", minify: true, sourcemap: "linked",
  naming: "[name].[ext]",
});
if (!r.success) { for (const l of r.logs) console.error(l); process.exit(1); }
cpSync("node_modules/manifold-3d/manifold.wasm", "dist/manifold.wasm");
cpSync("index.html", "dist/index.html"); cpSync("styles.css", "dist/styles.css");
cpSync("profiles", "dist/profiles", { recursive: true });
console.log("built:", r.outputs.map((o) => `${o.path.split("/").pop()} ${(o.size / 1024).toFixed(0)} KB`).join(", "));
