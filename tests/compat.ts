import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { bunCLI, checked, diagrams, exec, fixture, repo, standard, temp } from "./fixtures.ts";

const goCLI = [resolve(process.argv[2] ?? "dist/showme")];
const cwd = temp();
const names = ["article", "data", "acceptance-criteria", "image-compare", "video-compare", "audio-compare", "diagram", "diagram-compare", "git-diff", "file-tree", "worktrees", "metrics", "test-results"];

function json(path: string) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function metadata(report: string) {
  const { createdAt, rendererVersion, ...rest } = json(join(dirname(report), "metadata.json"));
  assert.match(createdAt, /Z$/);
  assert.ok(rendererVersion);
  for (const asset of rest.assets) {
    const bytes = readFileSync(join(dirname(report), asset.path));
    assert.equal(bytes.length, asset.bytes);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), asset.sha256);
  }
  return rest;
}

function normalize(path: string) {
  const content = readFileSync(path);
  const normalized = Bun.spawnSync({
    cmd: ["python3", join(repo, "tests", "normalize-html.py")],
    stdin: content,
  });
  assert.equal(normalized.exitCode, 0, normalized.stderr.toString());
  return normalized.stdout.toString().split("\n");
}

function sameReport(bun: string, go: string, portable: boolean) {
  assert.deepEqual(metadata(go), metadata(bun));
  for (const name of portable ? ["index.html", "portable.html"] : ["index.html"]) {
    const older = normalize(join(dirname(bun), name));
    const newer = normalize(join(dirname(go), name));
    const bad = newer.findIndex((line, i) => line !== older[i]);
    if (bad >= 0) {
      const excerpt = (s?: string) => s && (s.length > 700 ? s.slice(0, 700) + "…" : s);
      assert.equal(excerpt(newer[bad]), excerpt(older[bad]), `${name} at token ${bad}`);
    }
    assert.equal(newer.length, older.length);
  }
}

try {
  assert.deepEqual(JSON.parse(checked(cwd, [...goCLI, "schema"])), JSON.parse(checked(cwd, [...bunCLI, "schema"])));
  for (const args of [[], ["-h"], ["render", "--help"], ...names.map((name) => ["help", name])]) {
    const help = checked(cwd, [...goCLI, ...args])
      .replace("  showme update\n", "")
      .replace("  showme browse [--json]\n", "")
      .replace("  showme skill show [references/evidence.md]\n", "");
    assert.equal(help, checked(cwd, [...bunCLI, ...args]));
  }
  for (const args of [
    ["help"], ["--unknown"], ["schema", "unexpected"], ["render"], ["render", "--wat"], ["render", "--open=false"],
    ["view"], ["verify"], ["image", "one"], ["video", "one"], ["audio", "one"], ["tree", "--depth", "11"],
    ["tree", "--depth"], ["worktrees", "extra"], ["hub", "extra"], ["install-skill", "extra"],
  ]) {
    assert.equal(exec(cwd, [...goCLI, ...args]).exitCode, exec(cwd, [...bunCLI, ...args]).exitCode);
  }

  fixture(cwd);
  const data = {
    ...standard,
    sections: [
      ...standard.sections,
      { type: "diagram", format: "svg", code: '<svg xmlns="http://www.w3.org/2000/svg"><title>Standalone</title></svg>' },
      {
        type: "diagram-compare", kind: "sequence", summary: "Two versions",
        before: { code: "sequenceDiagram\n  A->>B: Before" },
        after: { path: "after.mmd", note: "After evidence" },
      },
    ],
  };
  writeFileSync(join(cwd, ".showme", "after.mmd"), "sequenceDiagram\n  A->>B: After\n");
  const checks = ".showme/checks.json";
  const oldArtifact = { version: 1, checks: [{ name: "Old check", status: "skipped" }] };
  const expectedChecks = [];
  for (const cli of [bunCLI, goCLI]) {
    writeFileSync(join(cwd, checks), JSON.stringify(oldArtifact));
    for (const [command, name] of [["echo passed", "Passing"], ["echo failed >&2 && exit 2", "Failing"]]) {
      checked(cwd, [...cli, "verify", "--cmd", command, "--name", name, "--out", checks, "--append"]);
    }
    const artifact = json(join(cwd, checks));
    assert.equal(artifact.version, 1);
    expectedChecks.push(artifact.checks.map(({ durationMs, executedAt, detail, ...rest }: any) => rest));
  }
  assert.deepEqual(expectedChecks[0], expectedChecks[1]);
  assert.equal(expectedChecks[1][2].exitCode, 2);

  for (const [args, portable] of [
    [["render", ".showme/spec.json", "--portable"], true],
    [["render", diagrams, "--portable"], true],
    [["diff", "--untracked", "--no-open", "--portable"], true],
    [["image", "evidence/before.png", "evidence/after.png", "--no-open"], false],
    [["video", "evidence/before.webm", "evidence/after.webm", "--no-open"], false],
    [["audio", "evidence/after.wav", "evidence/after.wav", "--no-open"], false],
    [["tree", "evidence", "--depth=2", "--no-open"], false],
    [["worktrees", "--no-open"], false],
  ] as const) {
    writeFileSync(join(cwd, ".showme", "spec.json"), JSON.stringify(data));
    sameReport(checked(cwd, [...bunCLI, ...args]), checked(cwd, [...goCLI, ...args]), portable);
  }
  const hub = checked(cwd, [...goCLI, "hub", "--no-open"]);
  assert.match(readFileSync(hub, "utf8"), /16 generated reports/);
  assert.match(readFileSync(hub, "utf8"), /Full report/);

  const research = Bun.YAML.parse(readFileSync(join(repo, "examples/research/report.yaml"), "utf8")) as {
    sources: Record<string, unknown>;
    sections: Record<string, unknown>[];
  };
  research.sources.working = { title: "Working file", path: "evidence/example.txt", lines: [1], revision: "working-tree" };
  research.sections[0].sourceRefs = ["working", "schema", "charts"];
  writeFileSync(join(cwd, ".showme", "research.json"), JSON.stringify(research));
  const researchArgs = ["render", ".showme/research.json", "--portable"];
  const researchReport = checked(cwd, [...goCLI, ...researchArgs]);
  sameReport(checked(cwd, [...bunCLI, ...researchArgs]), researchReport, true);
  const researchHTML = readFileSync(researchReport, "utf8");
  assert.match(researchHTML, /<ol><li>Write the answer/);
  assert.match(researchHTML, /<a href="file:[^"]+example.txt" data-source>Working file<\/a>/);
  assert.match(researchHTML, /evidence\/example\.txt:1 · working-tree/);
  assert.doesNotMatch(researchHTML, /<section class="verdict-strip"/);
  assert.doesNotMatch(readFileSync(join(dirname(researchReport), "portable.html"), "utf8"), /<a[^>]+>Working file<\/a>/);

  const verified = checked(cwd, [...goCLI, "verify", "--cmd", "echo visible", "--no-open"]);
  assert.match(readFileSync(verified, "utf8"), /visible/);

  const invalid = [
    { title: "Empty sections", sections: [] },
    { title: "Bad field", sections: [{ type: "article", paragraphs: ["OK"], invalid: true }] },
    { title: "Remote", sections: [{ type: "image-compare", before: "https://example.test/a.png" }] },
    { title: "Invalid null", sections: [{ type: "diagram", code: null }] },
    { title: "Missing side", sections: [{ type: "diagram-compare", before: {} }] },
    { title: "Unknown type", sections: [{ type: ["article"] }] },
    { title: "Unknown source", sections: [{ type: "article", steps: ["One step"], sourceRefs: ["unknown"] }] },
    { title: "Unsafe link", sources: { ref: { title: "Ref", url: "javascript:alert(1)" } }, sections: research.sections },
    { title: "Outside repo", sources: { ref: { title: "Ref", path: "../elsewhere" } }, sections: research.sections },
    { title: "Wrong data type", sections: [{ type: "data", columns: [{ label: "Size", type: "number" }], rows: [["small"]] }] },
  ];
  for (const data of invalid) {
    writeFileSync(join(cwd, ".showme", "invalid.json"), JSON.stringify(data));
    for (const cli of [bunCLI, goCLI]) {
      assert.equal(exec(cwd, [...cli, "render", ".showme/invalid.json"]).exitCode, 1);
    }
  }

  writeFileSync(join(cwd, ".showme", "multiple.yaml"), [
    "title: First", "sections: [{type: article, paragraphs: [First]}]", "---",
    "title: Second", "sections: [{type: article, paragraphs: [Second]}]",
  ].join("\n"));
  for (const cli of [bunCLI, goCLI]) {
    assert.equal(exec(cwd, [...cli, "render", ".showme/multiple.yaml"]).exitCode, 1);
  }

  const before = readdirSync(join(cwd, ".showme", "reports")).length;
  const path = join(cwd, ".showme", "big.png");
  writeFileSync(path, "");
  truncateSync(path, 16 * 1024 * 1024 + 1);
  const failed = exec(cwd, [...goCLI, "image", path, path, "--portable", "--no-open"]);
  assert.equal(failed.exitCode, 1);
  assert.match(failed.stderr.toString(), /16 MiB/);
  assert.equal(readdirSync(join(cwd, ".showme", "reports")).length, before);
  assert.ok(!readdirSync(join(cwd, ".showme")).some((path) => path.startsWith(".stage-")));

  const reports = await Promise.all(Array.from({ length: 10 }, async () => {
    const child = Bun.spawn([...goCLI, "tree", "evidence", "--no-open"], { cwd, stdout: "pipe" });
    assert.equal(await child.exited, 0);
    return (await new Response(child.stdout).text()).trim();
  }));
  const rebuilt = readFileSync(hub, "utf8");
  for (const report of reports) {
    assert.ok(rebuilt.includes(dirname(report).split("/").at(-1)!));
  }
  const append = Array.from({ length: 10 }, () => Bun.spawn([...goCLI, "verify", "--cmd", "echo concurrent", "--out", checks, "--append"], {
    cwd, stdout: "ignore",
  }).exited);
  assert.deepEqual(await Promise.all(append), Array(10).fill(0));
  assert.equal(json(join(cwd, checks)).checks.length, 13);

  const projectSkill = checked(cwd, [...goCLI, "install-skill", "--project"]);
  const explicitSkill = checked(cwd, [...goCLI, "install-skill", "--dir", "other skill"]);
  mkdirSync(join(cwd, "home"));
  const homeSkill = checked(cwd, [...goCLI, "install-skill"], { HOME: join(cwd, "home") });
  for (const path of [projectSkill, explicitSkill, homeSkill]) {
    assert.ok(existsSync(join(path, "SKILL.md")));
    assert.ok(existsSync(join(path, "agents", "openai.yaml")));
    assert.ok(existsSync(join(path, "references", "evidence.md")));
  }
  console.log("CLI, HTML, assets, history, atomic writes and migration checks passed");
} finally {
  rmSync(cwd, { force: true, recursive: true });
}
