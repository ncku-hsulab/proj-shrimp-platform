import { execFileSync } from "node:child_process";

const files = execFileSync("gofmt", ["-l", "."], { cwd: "apps/api", encoding: "utf8" }).trim();
if (files) {
  console.error("Run pnpm format to format these Go files in apps/api\n" + files);
  process.exitCode = 1;
}
