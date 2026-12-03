import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export const repo = resolve(import.meta.dir, "..");
export const bunCLI = [process.execPath, join(repo, "tests", "reference", "bin.ts")];
export const diagrams = join(repo, "tests", "fixtures", "diagrams.yaml");

export function exec(cwd: string, cmd: string[], extraEnv: Record<string, string> = {}) {
  const devNull = process.platform === "win32" ? "NUL" : "/dev/null";
  const env = { ...process.env };
  if (process.platform === "win32") {
    const keys = new Set(Object.keys(extraEnv).map((name) => name.toUpperCase()));
    for (const key of Object.keys(env)) {
      if (keys.has(key.toUpperCase())) delete env[key];
    }
  }
  return Bun.spawnSync({
    cmd, cwd,
    env: { ...env, GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: "1", ...extraEnv },
  });
}

export function checked(cwd: string, cmd: string[], env?: Record<string, string>) {
  const result = exec(cwd, cmd, env);
  assert.equal(result.exitCode, 0, `${cmd.join(" ")}\n${result.stderr}`);
  return result.stdout.toString().trimEnd();
}

export function temp() {
  return realpathSync(mkdtempSync(join(tmpdir(), "showme gate ")));
}

export function fixture(cwd: string) {
  function git(...args: string[]) {
    return checked(cwd, ["git", "-c", "user.name=Test", "-c", "user.email=test@example.test", ...args]);
  }
  mkdirSync(join(cwd, "evidence"));
  writeFileSync(join(cwd, "old name.txt"), "rename me\n");
  writeFileSync(join(cwd, "evidence", "example.txt"), "old\n");
  writeFileSync(join(cwd, ".gitignore"), "protected\n");
  for (const name of ["before.png", "after.png"]) {
    copyFileSync(join(repo, "examples", "session-review", name), join(cwd, "evidence", name));
  }
  // The collectors only inspect the path and copy these bytes.
  writeFileSync(join(cwd, "evidence", "after.wav"), "audio evidence");
  writeFileSync(join(cwd, "evidence", "before.webm"), "video before");
  writeFileSync(join(cwd, "evidence", "after.webm"), "video after");
  writeFileSync(join(cwd, "evidence", "check.log"), "local log");
  git("init", "-b", "main");
  git("add", ".");
  git("commit", "-m", "baseline");
  git("mv", "old name.txt", "new name.txt");
  writeFileSync(join(cwd, "evidence", "example.txt"), "new\n");
  writeFileSync(join(cwd, "untracked.txt"), "untracked evidence\n");
  mkdirSync(join(cwd, ".showme"));
  return git;
}

export const standard = {
  title: "Full report <&>",
  summary: "All evidence types",
  session: { agent: "Codex", durationMs: 1250, risks: ["One risk"], gaps: ["One gap"] },
  sections: [
    { type: "worktrees" },
    { type: "git-diff", layout: "split", annotations: { "new name.txt": { summary: "Renamed", group: "Core" } } },
    { type: "file-tree", path: "../evidence", depth: 2 },
    { type: "article", paragraphs: ["Paragraph <&>"], bullets: ["Bullet"], callouts: [{ kind: "decision", text: "Record this" }] },
    {
      type: "acceptance-criteria", items: [
        {
          requirement: "Link verification and captured evidence", status: "met", evidence: [
            { label: "Verification result", section: "Verification", check: "Read a log" },
            { label: "First hunk", section: "Changed files", file: "evidence/example.txt", hunk: 1 },
            { label: "Screenshots", section: "Image comparison" },
            { label: "Original text file", path: "../evidence/example.txt" },
          ],
        },
        { requirement: "Demonstrate staging coverage", status: "met", evidence: [{ label: "Staging trace", path: "../missing.trace" }] },
      ],
    },
    { type: "image-compare", before: "../evidence/before.png", after: "../evidence/after.png", area: "Toolbar" },
    { type: "audio-compare", after: "../evidence/after.wav" },
    { type: "video-compare", before: "../evidence/before.webm", after: "../evidence/after.webm" },
    { type: "metrics", items: [{ name: "Install size", before: 12, after: 3, unit: "MB", better: "lower", target: 5 }] },
    {
      type: "test-results", checksFile: "checks.json",
      items: [{ name: "Read a log", status: "skipped", logFile: "../evidence/check.log" }],
    },
  ],
};

export const checksFixture = { checks: [{ name: "Existing v1 check", status: "passed", detail: "Passed", source: "reported" }] };
