// Keep shared sizes shared. New breakpoints, corner sizes and type below 12 px
// drift apart quietly, and each one adds a layout nobody tests.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const roots = ["apps/dashboard/src", "packages/ui/src"];
const widths = new Set([374, 540, 640, 760, 960, 1180]);
const problems = [];

for (const root of roots) {
  for (const entry of readdirSync(root, { recursive: true })) {
    const file = join(root, String(entry));
    if (!file.endsWith(".css")) continue;
    // Printed sheets follow physical paper sizes.
    const paper = /features\/paper\/(form|print)|print/.test(file.replaceAll("\\", "/"));
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, i) => {
        const at = file + ":" + (i + 1) + " ";
        if (line.includes("@media") && !/print|height/.test(line))
          for (const [, kind, raw] of line.matchAll(/(max|min)-width: *(\d+)px/g)) {
            const edge = kind === "max" ? Number(raw) : Number(raw) - 1;
            if (!widths.has(edge) && Number(raw) !== 540)
              problems.push(at + "斷點 " + raw + "px，請用 " + [...widths].join("、"));
          }
        if (paper) return;
        const corner = /border-radius: (\d+)px;/.exec(line);
        if (corner && Number(corner[1]) >= 5 && Number(corner[1]) <= 28)
          problems.push(at + "圓角 " + corner[1] + "px，請用 --round-s、m、l、xl");
        const type = /font-size: ([\d.]+)px/.exec(line);
        if (type && Number(type[1]) > 0 && Number(type[1]) < 12)
          problems.push(at + "字級 " + type[1] + "px，畫面最小 12px");
      });
  }
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
