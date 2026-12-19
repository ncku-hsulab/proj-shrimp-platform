import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

// Leave original files in place for clients that need identity or byte ranges.
const root = fileURLToPath(new URL("../apps/dashboard/dist/client/", import.meta.url));
// Source adaptations, fonts and worker binaries may not appear as JS modules.
const notices = join(root, "third-party-notices.txt");
let licenses = readFileSync(notices, "utf8");
for (const [label, file] of [
  ["Animate UI · Highlight, Scroll Fade & Auto Height", "packages/ui/src/Animate-UI-LICENSE.md"],
  ["Noto Sans TC · UI subset", "packages/ui/src/type/OFL.txt"],
  ["Manrope", "node_modules/@fontsource-variable/manrope/LICENSE"],
  ["ZXing WASM", "node_modules/zxing-wasm/LICENSE"],
  ["PDF.js", "node_modules/pdfjs-dist/LICENSE"],
]) {
  const body = readFileSync(new URL("../" + file, import.meta.url), "utf8").trim();
  if (!licenses.includes(body)) licenses += "\n\n# " + label + "\n\n" + body;
}
writeFileSync(notices, licenses + "\n");
let original = 0;
let compressed = 0;
for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || !/\.(js|mjs|css|html|wasm)$/.test(entry.name)) continue;
  const filename = join(entry.parentPath, entry.name);
  const source = readFileSync(filename);
  const encoded = gzipSync(source, { level: 9 });
  original += source.length;
  compressed += Math.min(source.length, encoded.length);
  if (encoded.length >= source.length) continue;
  writeFileSync(filename + ".gz", encoded);
}
console.log(`Precompressed static assets from ${original} to ${compressed} bytes`);
