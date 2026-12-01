import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { bunCLI, checked, checksFixture, diagrams, fixture, standard, temp } from "./fixtures.ts";

const cli = [resolve(process.argv[2] ?? "dist/showme")];
const runs = 30;
const cwd = temp();
const root = join(cwd, ".showme");
function clear() {
  rmSync(join(root, "reports"), { force: true, recursive: true });
}

function bench(label: string, args: string[], count: number, gate?: number) {
  const time = (cmd: string[]) => {
    const start = performance.now();
    checked(cwd, [...cmd, ...args]);
    return performance.now() - start;
  };
  const samples: Record<"bun" | "go", number[]> = { bun: [], go: [] };
  for (let i = 0; i < count; i++) {
    for (const [kind, cmd] of i % 2 ? [["bun", bunCLI], ["go", cli]] as const : [["go", cli], ["bun", bunCLI]] as const) {
      samples[kind].push(time(cmd));
      if (count === runs) clear();
    }
  }
  function median(xs: number[]) {
    xs.sort((a, b) => a - b);
    const mid = Math.floor(xs.length / 2);
    return xs.length % 2 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2;
  }
  const go = median(samples.go);
  const bun = median(samples.bun);
  console.log(`${label} (${count} each): Bun ${bun.toFixed(2)} ms, Go ${go.toFixed(2)} ms (${(go / bun).toFixed(2)}×)`);
  if (gate !== undefined) assert.ok(go < bun * gate, `${label}: Go exceeds ${gate}× Bun`);
}

try {
  fixture(cwd);
  writeFileSync(join(root, "checks.json"), JSON.stringify(checksFixture));
  writeFileSync(join(root, "standard.json"), JSON.stringify(standard));
  bench("--version", ["--version"], runs, 1);
  bench("Standard with Git diff", ["render", ".showme/standard.json", "--no-open"], runs, 1);
  bench("Six diagrams", ["render", diagrams, "--no-open"], runs, 3);

  for (let i = 0; i < 5000; i++) {
    const folder = join(root, "reports", "old-" + i);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "index.html"), "<p>Existing report</p>");
    writeFileSync(join(folder, "metadata.json"), JSON.stringify({
      title: "Existing report " + i, createdAt: new Date(i * 5000).toISOString(),
      rendererVersion: "0.2.0", git: { branch: "main" },
    }));
  }
  bench("Standard with 5,000 prior reports", ["render", ".showme/standard.json", "--no-open"], 5);
} finally {
  rmSync(cwd, { force: true, recursive: true });
}
