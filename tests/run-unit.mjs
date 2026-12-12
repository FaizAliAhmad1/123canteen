import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = process.cwd();
const outDir = path.join(os.tmpdir(), "campusbite-unit-dist");

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const tscEntry = path.join(ROOT, "node_modules", "typescript", "bin", "tsc");

execFileSync(
  process.execPath,
  [
    tscEntry,
    "-p",
    path.join(ROOT, "tests/tsconfig.unit.json"),
    "--outDir",
    outDir,
  ],
  { stdio: "inherit" }
);

execFileSync(
  process.execPath,
  ["--test", path.join(ROOT, "tests/unit/core-logic.test.mjs")],
  {
    stdio: "inherit",
    env: { ...process.env, CAMPUSBITE_UNIT_DIST: outDir },
  }
);
