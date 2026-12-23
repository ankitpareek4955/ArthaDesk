import { buildSync } from "esbuild";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpOut = path.join(os.tmpdir(), `arthadesk-test-${Date.now()}.cjs`);

try {
  buildSync({
    entryPoints: ["tests/hardening.test.ts"],
    bundle: true,
    platform: "node",
    format: "cjs",
    outfile: tmpOut,
  });

  const res = spawnSync(process.execPath, ["--test", tmpOut], {
    stdio: "inherit",
  });
  process.exitCode = res.status ?? 1;
} finally {
  try {
    fs.unlinkSync(tmpOut);
  } catch {
    // Ignore cleanup errors
  }
}
