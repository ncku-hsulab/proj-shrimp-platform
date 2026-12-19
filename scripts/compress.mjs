import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

// Leave original files in place for clients that need identity or byte ranges.
const root = fileURLToPath(new URL("../apps/dashboard/dist/client/", import.meta.url));
let original = 0;
let compressed = 0;
for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || !/\.(js|css|html)$/.test(entry.name)) continue;
  const filename = join(entry.parentPath, entry.name);
  const source = readFileSync(filename);
  const encoded = gzipSync(source, { level: 9 });
  original += source.length;
  compressed += Math.min(source.length, encoded.length);
  if (encoded.length >= source.length) continue;
  writeFileSync(filename + ".gz", encoded);
}
console.log(`Precompressed JS, CSS and HTML from ${original} to ${compressed} bytes`);
