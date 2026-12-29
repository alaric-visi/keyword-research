// Runs every check side by side and reports each one's output when it finishes.
// The browser tests build the app first, so they cover the build too.
import { spawn } from "node:child_process";

const checks = ["typecheck", "lint", "test", "test:e2e"];

const run = (name) =>
  new Promise((resolve) => {
    const child = spawn("npm", ["run", "--silent", name], { shell: process.platform === "win32" });
    let output = "";
    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (output += d));
    child.on("error", (err) => (output += err.message));
    child.on("close", (code) => {
      console.log(`${code === 0 ? "PASS" : "FAIL"}  ${name}\n${output}`);
      resolve(code === 0);
    });
  });

const results = await Promise.all(checks.map(run));
process.exitCode = results.every(Boolean) ? 0 : 1;
