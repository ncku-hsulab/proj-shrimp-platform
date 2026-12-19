import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const group = process.platform !== "win32";
const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) {
    if (!child.pid || child.exitCode !== null) continue;
    try {
      if (group) process.kill(-child.pid, "SIGTERM");
      else child.kill("SIGTERM");
    } catch (err) {
      if (err.code !== "ESRCH") console.error(err);
    }
  }
}
function start(bin, args, dir) {
  const child = spawn(bin, args, { stdio: "inherit", detached: group, cwd: root + dir });
  children.push(child);
  child.on("error", (err) => {
    console.error(err);
    stop(1);
  });
  child.on("exit", (code) => stop(code ?? 1));
}
process.once("SIGINT", () => stop());
process.once("SIGTERM", () => stop());
start("go", ["run", "./cmd/api", "-demo"], "apps/api");
start(process.execPath, [root + "node_modules/vite/bin/vite.js"], "apps/dashboard");
