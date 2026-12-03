import { afterEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { gitDiff, worktrees } from "../packages/collectors/index.ts";

const project = join(import.meta.dir, "..");
const cli = join(project, "packages", "cli", "bin.ts");
const temporary: string[] = [];
function fixture() {
  const path = realpathSync(mkdtempSync(join(tmpdir(), "showme-test-")));
  temporary.push(path);
  return path;
}

afterEach(() => {
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

function run(cwd: string, ...cmd: string[]) {
  const devNull = process.platform === "win32" ? "NUL" : "/dev/null";
  return Bun.spawnSync({ cmd, cwd, env: { ...process.env, GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: "1" } });
}

function git(cwd: string, ...args: string[]) {
  const result = run(cwd, "git", "-c", "user.name=Test", "-c", "user.email=test@example.test", ...args);
  if (result.exitCode !== 0) throw new Error(result.stderr.toString());
  return result.stdout;
}

function showme(cwd: string, ...args: string[]) {
  const result = run(cwd, process.execPath, cli, ...args);
  if (result.exitCode !== 0) throw new Error(result.stderr.toString());
  return result.stdout.toString().trim();
}

test("renders a compound YAML report with local, portable, and hub evidence", () => {
  const cwd = fixture();
  mkdirSync(join(cwd, "subdir"));
  writeFileSync(join(cwd, "subdir", "note.txt"), "nested");
  const input = join(project, "examples/session-review/report.yaml");
  const output = showme(cwd, "render", input, "--portable");
  const html = readFileSync(output, "utf8");
  const portable = readFileSync(join(dirname(output), "portable.html"), "utf8");
  const metadata = JSON.parse(readFileSync(join(dirname(output), "metadata.json"), "utf8"));
  const hub = readFileSync(join(cwd, ".showme", "index.html"), "utf8");
  expect(html).toContain("Extract retry queue into dedicated worker");
  expect(html).toContain("verdict-verified");
  expect(html).toContain("<svg");
  expect(html).toContain("-402 ms");
  expect(html).toContain("-95.7%");
  expect(html).toContain('src="assets/1.png"');
  expect(html).toContain("img-src 'self' data: file:");
  expect(portable).toContain('src="data:image/png;base64,');
  expect(portable).not.toContain('src="assets/');
  expect(hub).toContain("Extract retry queue into dedicated worker");
  expect(readFileSync(join(dirname(output), "manifest.yaml"))).toEqual(readFileSync(input));
  expect(metadata.assets).toHaveLength(2);
  for (const asset of metadata.assets) {
    const bytes = readFileSync(join(dirname(output), asset.path));
    expect(asset.sha256).toBe(createHash("sha256").update(bytes).digest("hex"));
    expect(asset.bytes).toBe(bytes.length);
  }
  expect(readFileSync(showme(cwd, "tree", "--depth", "2", "--no-open"), "utf8")).toContain("note.txt");
  expect(JSON.parse(showme(cwd, "schema")).properties.sections.items.oneOf
    .map((section: { properties: { type: { const: string } } }) => section.properties.type.const))
    .toContain("acceptance-criteria");
});

test("rejects invalid manifests and escapes report content", () => {
  const cwd = fixture();
  writeFileSync(join(cwd, "invalid.yaml"), "title: Example\nsections:\n  - type: html\n    body: markup\n");
  expect(run(cwd, process.execPath, cli, "render", "invalid.yaml").exitCode).toBe(1);
  expect(existsSync(join(cwd, ".showme"))).toBe(false);

  writeFileSync(join(cwd, "bad-media.yaml"), "title: Example\nsections:\n  - type: image-compare\n    before: missing.png\n");
  expect(run(cwd, process.execPath, cli, "render", "bad-media.yaml").exitCode).toBe(1);
  expect(readdirSync(join(cwd, ".showme", "reports"))).toEqual([]);

  const payload = '<img src=x onerror="alert(1)">';
  writeFileSync(join(cwd, "report.json"), JSON.stringify({
    title: payload,
    sections: [{ type: "article", paragraphs: [payload] }],
  }));
  const html = readFileSync(showme(cwd, "render", "report.json"), "utf8");
  expect(html).toContain("&lt;img src=x onerror=");
  expect(html).not.toContain(payload);
});

test("collects staged, unstaged, renamed and untracked paths without leaking untracked contents by default", () => {
  const cwd = fixture();
  git(cwd, "init", "-b", "main");
  mkdirSync(join(cwd, "src"));
  writeFileSync(join(cwd, "src", "data.txt"), "initial\n");
  writeFileSync(join(cwd, "original name.txt"), "renamed\n");
  git(cwd, "add", ".");
  writeFileSync(join(cwd, "src", "data.txt"), "working\n");
  const unborn = gitDiff(cwd, "HEAD");
  expect(unborn.groups.map((group) => group.files.length)).toEqual([2, 1]);
  expect(unborn.revision).toBeNull();

  git(cwd, "commit", "-m", "Baseline");
  git(cwd, "mv", "original name.txt", "new name.txt");
  const untrackedFile = process.platform === "win32" ? "untracked & file.txt" : "<untracked>.txt";
  const escapedUntracked = process.platform === "win32" ? "untracked &amp; file.txt" : "&lt;untracked&gt;.txt";
  writeFileSync(join(cwd, untrackedFile), "do not include this file's contents");
  const linked = fixture();
  git(cwd, "worktree", "add", "-b", "candidate", linked);
  const index = readFileSync(join(cwd, ".git", "index"));
  const diff = gitDiff(cwd, "HEAD");
  expect(diff.groups[0].files.map(({ status, path, from, additions, deletions }) =>
    ({ status, path, from, additions, deletions }))).toEqual([
    { status: "R100", path: "new name.txt", from: "original name.txt", additions: 0, deletions: 0 },
    { status: "M", path: "src/data.txt", from: undefined, additions: 1, deletions: 1 },
  ]);
  expect(diff.untracked).toEqual([untrackedFile]);
  expect(worktrees(cwd)).toEqual(expect.arrayContaining([
    expect.objectContaining({ branch: "main", changes: 3 }),
    expect.objectContaining({ branch: "candidate", changes: 0 }),
  ]));
  const html = readFileSync(showme(cwd, "diff", "--no-open"), "utf8");
  expect(html).toContain("d2h-code-line-ctn");
  expect(html).toContain('data-diff-view="split"');
  expect(html).toContain("src/");
  expect(html).toContain("+1 / -1");
  expect(html).toContain("original name.txt → new name.txt");
  expect(html).toContain(escapedUntracked);
  expect(html).not.toContain("do not include this file");

  const withUntracked = readFileSync(showme(cwd, "diff", "--untracked", "--no-open"), "utf8");
  expect(withUntracked).toContain("do not include this file");
  expect(readFileSync(join(cwd, ".git", "index"))).toEqual(index);
});

test("renders architecture diagrams, session verdict, and real verify checks", () => {
  const cwd = fixture();
  git(cwd, "init", "-b", "main");
  writeFileSync(join(cwd, "app.ts"), "export const v = 1;\n");
  git(cwd, "add", ".");
  git(cwd, "commit", "-m", "Init");
  writeFileSync(join(cwd, "app.ts"), "export const v = 2;\n");

  const checksPath = join(cwd, ".showme", "checks.json");
  showme(cwd, "verify", "--cmd", "echo check-ok", "--name", "Passing check", "--out", checksPath, "--append");
  showme(cwd, "verify", "--cmd", "echo check-fail >&2 && exit 2", "--name", "Failing check", "--out", checksPath, "--append");

  const manifestPath = join(cwd, "report.yaml");
  writeFileSync(manifestPath, `title: Refactor session
summary: Verify diagrams, tree annotations, and real check provenance.
session:
  agent: test-agent
  task: Upgrade app version
  verdict: verified
  gaps:
    - Manual load test skipped
sections:
  - type: git-diff
    annotations:
      app.ts:
        summary: Bump exported version constant
        group: core
  - type: diagram-compare
    title: Request flow
    kind: sequence
    before:
      format: mermaid
      code: |
        sequenceDiagram
          A->>B: old()
    after:
      format: mermaid
      code: |
        sequenceDiagram
          A->>B: validate()
          B->>C: new()
  - type: test-results
    checksFile: .showme/checks.json
`);
  const html = readFileSync(showme(cwd, "render", manifestPath), "utf8");
  expect(html).toContain("<svg");
  expect(html).toContain("validate()");
  expect(html).toContain("Bump exported version constant");
  // Even though session.verdict said "verified", a failing check forces "Failed" verdict.
  expect(html).toContain("verdict-failed");
  expect(html).toContain("check-ok");
  expect(html).toContain("check-fail");
  // Canonical session ordering places Verification before Changed files regardless of YAML order.
  expect(html.indexOf("Verification")).toBeLessThan(html.indexOf("Changed files"));
});

test("installs bundled agent skill into target directory", () => {
  const cwd = fixture();
  const target = showme(cwd, "install-skill", "--project");
  expect(target).toBe(join(cwd, ".agents", "skills", "show-me"));
  expect(readFileSync(join(target, "SKILL.md"), "utf8")).toContain("showme verify");
  expect(readFileSync(join(target, "references", "evidence.md"), "utf8")).toContain("diagram-compare");
  expect(readFileSync(join(target, "agents", "openai.yaml"), "utf8")).toContain("Show Me");
});
