import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";

function runGit(cwd: string, args: string[]) {
  return spawnSync("git", ["-c", "core.fsmonitor=false", "-C", cwd, ...args], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
  });
}

function git(cwd: string, ...args: string[]) {
  const result = runGit(cwd, args);
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.trim() || `git ${args[0]} failed`);
  return result.stdout;
}

function tokens(output: string) {
  return output ? output.slice(0, -1).split("\0") : [];
}

export function gitContext(cwd: string) {
  const root = runGit(cwd, ["rev-parse", "--show-toplevel"]);
  if (root.status !== 0) return null;
  const path = root.stdout.replace(/\r?\n$/, "");
  const branch = runGit(path, ["symbolic-ref", "--quiet", "--short", "HEAD"]);
  const commit = runGit(path, ["rev-parse", "--verify", "HEAD"]);
  return {
    worktree: path,
    branch: branch.status === 0 ? branch.stdout.trimEnd() : null,
    commit: commit.status === 0 ? commit.stdout.trim() : null,
  };
}

export function gitDiff(cwd: string, base: string) {
  const context = gitContext(cwd);
  if (!context) throw new Error("Git diff requires a working tree");
  const root = context.worktree;
  const unborn = base === "HEAD" && !context.commit;
  const revision = unborn ? null : git(root, "rev-parse", "--verify", "--end-of-options", `${base}^{commit}`).trim();
  const scope = ["--", ".", ":(top,exclude).showme"];

  function collect(label: string, comparison: string[]) {
    const flags = ["--no-ext-diff", "--no-textconv", "--no-color", "--find-renames", "--submodule=short", "--ignore-submodules=none"];
    const output = git(root, "diff", ...flags, "--raw", "-z", "--patch", "--src-prefix=a/", "--dst-prefix=b/", ...comparison, ...scope);
    if (!output) return { label, files: [] };
    const separator = output.indexOf("\0\0");
    if (separator < 0) throw new Error("Git produced an unsupported diff");
    const names = output.slice(0, separator).split("\0");
    const patch = output.slice(separator + 2);
    const chunks = patch.split(/(?=^diff --git )/m);
    if (chunks[0] === "") chunks.shift();
    const files = [];
    for (let i = 0; i < names.length;) {
      const status = names[i++].split(" ").at(-1)!;
      const original = names[i++];
      const renamed = /^[RC]/.test(status);
      const path = renamed ? names[i++] : original;
      files.push({ status, path, from: renamed ? original : undefined, patch: chunks[files.length] });
    }
    if (files.length !== chunks.length) throw new Error("Git produced an unsupported patch");
    return { label, files };
  }

  return {
    groups: revision
      ? [collect(`${base} (${revision.slice(0, 12)}) → worktree · tracked changes`, [revision])]
      : [collect("Empty baseline → index · staged changes", ["--cached"]), collect("Index → worktree · unstaged changes", [])],
    untracked: tokens(git(root, "ls-files", "--others", "--exclude-standard", "-z", ...scope)),
    revision,
  };
}

export function worktrees(cwd: string) {
  const records = git(cwd, "worktree", "list", "--porcelain", "-z").split("\0\0").filter(Boolean);
  const items = [];
  for (const record of records) {
    const [line, ...fields] = record.split("\0");
    const path = line.slice(9);
    const isBare = fields.includes("bare");
    const prunable = fields.some((field) => field.startsWith("prunable"));
    const status = isBare || prunable ? null : runGit(path, ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--", ".", ":(top,exclude).showme"]);
    const changes = status?.status === 0 ? tokens(status.stdout) : null;
    let changed = 0;
    for (let i = 0; changes && i < changes.length; i++) {
      changed++;
      if (/^[RC]|^.[RC]/.test(changes[i])) i++;
    }
    const branch = fields.find((field) => field.startsWith("branch refs/heads/"));
    const head = fields.find((field) => field.startsWith("HEAD "))?.slice(5);
    items.push({
      path, branch: branch?.slice(18) ?? (isBare ? "Bare" : "Detached"),
      commit: head && !/^0+$/.test(head) ? head : null,
      changes: changes ? changed : null,
      state: prunable ? "Prunable" : fields.some((field) => field.startsWith("locked")) ? "Locked" : null,
    });
  }
  return items;
}

export type TreeNode = { name: string; kind: "file" | "link" | "directory"; children?: TreeNode[] };

export function fileTree(root: string, depth: number) {
  // shortcut: cap large trees at 4,000 entries until reports can page the directory listing.
  let remaining = 4000;
  let truncated = false;

  function collect(path: string, levels: number): TreeNode[] {
    const entries = readdirSync(path, { withFileTypes: true })
      .filter((entry) => ![".git", ".showme", "node_modules"].includes(entry.name))
      .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name, "en"));
    const nodes: TreeNode[] = [];
    for (const entry of entries) {
      if (remaining === 0) {
        truncated = true;
        break;
      }
      remaining--;
      const kind = entry.isDirectory() ? "directory" : entry.isSymbolicLink() ? "link" : "file";
      nodes.push({
        name: entry.name, kind,
        children: kind === "directory" && levels > 1 ? collect(join(path, entry.name), levels - 1) : undefined,
      });
    }
    return nodes;
  }

  return { nodes: collect(root, depth), truncated };
}
