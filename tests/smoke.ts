import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { checked, diagrams, exec, temp } from "./fixtures.ts";

const cli = resolve(process.argv[2] ?? "dist/showme");
const cwd = temp();
try {
  const bin = join(cwd, "Empty path");
  mkdirSync(bin);
  const env = { PATH: bin };
  const version = checked(cwd, [cli, "--version"], env);
  assert.match(version, /^\d+\.\d+\.\d+(?:-rc\.\d+)?$/);
  assert.equal(checked(cwd, [cli, "version"], env), version);
  const help = checked(cwd, [cli, "--help"], env);
  assert.match(help, /^DESCRIPTION\n  Build HTML reports with evidence\n\nUSAGE\n  showme <subcommand> \[flags\]/);
  assert.match(help, /^GLOBAL FLAGS\n  --help, -h +Show help information\n  --version +Show version information\n\nSUBCOMMANDS\n  render +Build an HTML report from an evidence manifest/m);
  assert.doesNotMatch(help, /\x1b/);
  assert.equal(checked(cwd, [cli, "help"], env), help);
  assert.equal(checked(cwd, [cli], env), help);
  const renderHelp = checked(cwd, [cli, "render", "-h"], env);
  assert.match(renderHelp, /^USAGE\n  showme render \[flags\] <manifest\.yaml\|manifest\.json>\n\nARGUMENTS\n  file string +Path to a YAML or JSON evidence manifest/m);
  assert.match(renderHelp, /^FLAGS\n  --open +Open the report after rendering\n  --no-open +Keep the report closed\n  --portable +Write portable\.html/m);
  assert.match(renderHelp, /^GLOBAL FLAGS\n  --help, -h +Show help information$/m);
  assert.equal(checked(cwd, [cli, "help", "render"], env), renderHelp);
  assert.match(checked(cwd, [cli, "skill", "--help"], env), /showme skill show/);
  assert.match(checked(cwd, [cli, "worktrees", "--help"], env), /^USAGE\n  showme worktrees \[flags\]\n\nFLAGS\n  --no-open /m);
  assert.match(checked(cwd, [cli, "help", "worktrees"], env), /"const": "worktrees"/);
  assert.match(checked(cwd, [cli, "browse"], env), /No reports yet/);
  assert.deepEqual(JSON.parse(checked(cwd, [cli, "browse", "--json"], env)), []);
  const path = checked(cwd, [cli, "render", diagrams, "--portable", "--no-open"], env);
  const html = readFileSync(join(dirname(path), "portable.html"), "utf8");
  assert.equal((html.match(/class="diagram-canvas"[^>]* data-mermaid><svg/g) || []).length, 6);
  assert.match(readFileSync(join(cwd, ".showme", "index.html"), "utf8"), /Six Mermaid diagrams/);
  const reports = JSON.parse(checked(cwd, [cli, "browse", "--json"], env));
  assert.equal(reports.length, 1);
  assert.equal(reports[0].title, "Six Mermaid diagrams");
  assert.equal(reports[0].path, path);
  const skill = checked(cwd, [cli, "install-skill", "--dir", "Skill with spaces"], env);
  assert.match(readFileSync(join(skill, "SKILL.md"), "utf8"), /showme verify/);
  for (const name of ["SKILL.md", "references/evidence.md", "references/reading/sample.html", "references/reading/theme.css"]) {
    const args = name === "SKILL.md" ? [] : [name];
    const result = exec(cwd, [cli, "skill", "show", ...args], env);
    assert.equal(result.exitCode, 0, result.stderr.toString());
    assert.deepEqual(result.stdout, readFileSync(join(skill, name)));
  }
  const headless = exec(cwd, [cli, "browse"], env);
  assert.equal(headless.exitCode, 1);
  assert.match(headless.stderr.toString(), /requires an interactive terminal/);
  for (const [agent, directory] of Object.entries({ claude: ".claude", codex: ".agents", opencode: ".opencode", cursor: ".cursor", gemini: ".gemini", copilot: ".github" })) {
    const target = checked(cwd, [cli, "skill", "install", agent, "--project"], env);
    assert.equal(target, join(cwd, directory, "skills", "show-me"));
    assert.match(readFileSync(join(target, "SKILL.md"), "utf8"), /showme verify/);
  }
  const home = join(cwd, "home");
  const userSkill = checked(cwd, [cli, "skill", "install", "opencode"], { ...env, HOME: home, USERPROFILE: home });
  assert.equal(userSkill, join(home, ".config", "opencode", "skills", "show-me"));
  assert.match(readFileSync(join(userSkill, "references", "evidence.md"), "utf8"), /evidence/i);
  const invalid = exec(cwd, [cli, "skill", "install", "unknown"], env);
  assert.equal(invalid.exitCode, 1);
  assert.match(invalid.stderr.toString(), /Unknown skill agent/);
  const artifact = checked(cwd, [cli, "verify", "--cmd", 'echo "quoted value" && echo ERR >&2 && exit 7', "--out", "my checks.json"]);
  const check = JSON.parse(readFileSync(artifact, "utf8")).checks[0];
  assert.equal(check.exitCode, 7);
  assert.equal(check.status, "failed");
  assert.match(check.output, /quoted value[\s\S]+ERR/);
  const writes = ["first", "second", "third"].map((name) =>
    Bun.spawn([cli, "verify", "--cmd", "echo " + name, "--out", artifact, "--append"], {
      cwd, stdout: "ignore",
    }).exited);
  assert.deepEqual(await Promise.all(writes), [0, 0, 0]);
  assert.equal(JSON.parse(readFileSync(artifact, "utf8")).checks.length, 4);
  console.log("CLI, diagrams, checks and skill passed. Portable rendering succeeded with an empty PATH.");
} finally {
  rmSync(cwd, { force: true, recursive: true });
}
