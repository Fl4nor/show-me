import { spawnSync } from "node:child_process";
import { existsSync, openSync, readFileSync, readdirSync, readSync, closeSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import type { TestItem } from "../schema/index.ts";

const IGNORED_DIRS = new Set([
  ".git", ".showme", "node_modules", "dist", "build", ".next", "target", ".venv", "__pycache__",
]);
const MAX_TREE_ENTRIES = 4000;
const MAX_UNTRACKED_PATCH_BYTES = 256 * 1024;
const MAX_CHECK_OUTPUT_BYTES = 64 * 1024;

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

export type DiffFileEntry = {
  status: string;
  path: string;
  from?: string;
  patch: string;
  additions: number | null;
  deletions: number | null;
  binary: boolean;
  untracked?: boolean;
};

function parseNumstat(output: string): Map<string, { additions: number | null; deletions: number | null; binary: boolean }> {
  const stats = new Map<string, { additions: number | null; deletions: number | null; binary: boolean }>();
  const parts = tokens(output);
  for (let i = 0; i < parts.length;) {
    const line = parts[i++];
    const tab1 = line.indexOf("\t");
    const tab2 = line.indexOf("\t", tab1 + 1);
    if (tab1 < 0 || tab2 < 0) continue;
    const addStr = line.slice(0, tab1);
    const delStr = line.slice(tab1 + 1, tab2);
    const tail = line.slice(tab2 + 1);
    let path = tail;
    if (!tail && i + 1 < parts.length) {
      i++; // skip old path
      path = parts[i++];
    }
    const binary = addStr === "-" || delStr === "-";
    stats.set(path, {
      additions: binary ? null : Number(addStr),
      deletions: binary ? null : Number(delStr),
      binary,
    });
  }
  return stats;
}

function buildUntrackedPatch(root: string, relPath: string): DiffFileEntry {
  const fullPath = join(root, relPath);
  const stat = statSync(fullPath);
  if (!stat.isFile() || stat.size > MAX_UNTRACKED_PATCH_BYTES) {
    return {
      status: "?",
      path: relPath,
      patch: "",
      additions: null,
      deletions: null,
      binary: stat.isFile(),
      untracked: true,
    };
  }
  const buf = readFileSync(fullPath);
  if (buf.subarray(0, 8192).includes(0)) {
    return { status: "?", path: relPath, patch: "", additions: null, deletions: null, binary: true, untracked: true };
  }
  const text = buf.toString("utf8");
  const lines = text.length === 0 ? [] : text.endsWith("\n") ? text.slice(0, -1).split("\n") : text.split("\n");
  const hunkHeader = lines.length ? `@@ -0,0 +1,${lines.length} @@\n` : "";
  const body = lines.map((line) => `+${line}`).join("\n") + (lines.length ? "\n" : "");
  const patch = [
    `diff --git a/${relPath} b/${relPath}`,
    "new file mode 100644",
    "--- /dev/null",
    `+++ b/${relPath}`,
    `${hunkHeader}${body}`,
  ].join("\n");
  return {
    status: "?",
    path: relPath,
    patch,
    additions: lines.length,
    deletions: 0,
    binary: false,
    untracked: true,
  };
}

export function gitDiff(
  cwd: string,
  base: string,
  options: { includeUntracked?: boolean; includeUntrackedPatches?: boolean } = {},
) {
  const context = gitContext(cwd);
  if (!context) throw new Error("Git diff requires a working tree");
  const root = context.worktree;
  const unborn = base === "HEAD" && !context.commit;
  const revision = unborn ? null : git(root, "rev-parse", "--verify", "--end-of-options", `${base}^{commit}`).trim();
  const scope = ["--", ".", ":(top,exclude).showme"];
  const includeUntracked = options.includeUntracked ?? true;
  const includeUntrackedPatches = options.includeUntrackedPatches ?? false;

  function collect(label: string, comparison: string[]) {
    const flags = ["--no-ext-diff", "--no-textconv", "--no-color", "--find-renames", "--submodule=short", "--ignore-submodules=none"];
    const numstat = parseNumstat(git(root, "diff", ...flags, "--numstat", "-z", ...comparison, ...scope));
    const rawResult = runGit(root, ["diff", ...flags, "--raw", "-z", "--patch", "--src-prefix=a/", "--dst-prefix=b/", ...comparison, ...scope]);

    let rawNames: string[] = [];
    let chunks: string[] = [];
    if (!rawResult.error && rawResult.status === 0) {
      const output = rawResult.stdout;
      if (!output) return { label, files: [] as DiffFileEntry[] };
      const separator = output.indexOf("\0\0");
      if (separator < 0) throw new Error("Git produced an unsupported diff");
      rawNames = output.slice(0, separator).split("\0");
      const patch = output.slice(separator + 2);
      chunks = patch.split(/(?=^diff --git )/m);
      if (chunks[0] === "") chunks.shift();
    } else if ((rawResult.error as NodeJS.ErrnoException | undefined)?.code === "ENOBUFS") {
      // Large repo diff fallback: read --raw -z without patches, then fetch per-file patches safely.
      const metaOut = git(root, "diff", ...flags, "--raw", "-z", ...comparison, ...scope);
      if (!metaOut) return { label, files: [] as DiffFileEntry[] };
      rawNames = tokens(metaOut);
    } else {
      if (rawResult.error) throw rawResult.error;
      throw new Error(rawResult.stderr.trim() || "git diff failed");
    }

    const files: DiffFileEntry[] = [];
    for (let i = 0; i < rawNames.length;) {
      const status = rawNames[i++].split(" ").at(-1)!;
      const original = rawNames[i++];
      const renamed = /^[RC]/.test(status);
      const path = renamed ? rawNames[i++] : original;
      let patch = chunks.length ? chunks[files.length] : "";
      if (!chunks.length) {
        const single = runGit(root, ["diff", ...flags, "--patch", "--src-prefix=a/", "--dst-prefix=b/", ...comparison, "--", path]);
        patch = single.status === 0 ? single.stdout : "";
      }
      const stat = numstat.get(path);
      files.push({
        status,
        path,
        from: renamed ? original : undefined,
        patch,
        additions: stat?.additions ?? null,
        deletions: stat?.deletions ?? null,
        binary: stat?.binary ?? false,
      });
    }
    if (chunks.length && files.length !== chunks.length) throw new Error("Git produced an unsupported patch");
    return { label, files };
  }

  const untracked = includeUntracked
    ? tokens(git(root, "ls-files", "--others", "--exclude-standard", "-z", ...scope))
    : [];
  const groups = revision
    ? [collect(`${base} (${revision.slice(0, 12)}) → worktree · tracked changes`, [revision])]
    : [collect("Empty baseline → index · staged changes", ["--cached"]), collect("Index → worktree · unstaged changes", [])];

  if (includeUntrackedPatches && untracked.length) {
    groups.push({
      label: "Worktree · untracked new files",
      files: untracked.map((relPath) => buildUntrackedPatch(root, relPath)),
    });
  }

  return {
    groups,
    untracked: includeUntrackedPatches ? [] : untracked,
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

function insertTreePath(rootNodes: TreeNode[], parts: string[]) {
  let list = rootNodes;
  for (let i = 0; i < parts.length; i++) {
    const name = parts[i];
    const isLast = i === parts.length - 1;
    let existing = list.find((node) => node.name === name);
    if (!existing) {
      existing = { name, kind: isLast ? "file" : "directory", children: isLast ? undefined : [] };
      list.push(existing);
    }
    if (!isLast) {
      existing.children ??= [];
      list = existing.children;
    }
  }
}

function sortTree(nodes: TreeNode[]) {
  nodes.sort((a, b) => Number(b.kind === "directory") - Number(a.kind === "directory") || a.name.localeCompare(b.name, "en"));
  for (const node of nodes) {
    if (node.children) sortTree(node.children);
  }
}

export function fileTree(root: string, depth: number) {
  let remaining = MAX_TREE_ENTRIES;
  let truncated = false;

  const ctx = gitContext(root);
  if (ctx) {
    const listed = runGit(root, ["ls-files", "--cached", "--others", "--exclude-standard", "-z"]);
    if (listed.status === 0) {
      const nodes: TreeNode[] = [];
      const paths = tokens(listed.stdout);
      const seen = new Set<string>();
      for (const rel of paths) {
        if (rel.startsWith(".showme/")) continue;
        const segments = rel.split("/").filter(Boolean);
        const bounded = segments.slice(0, depth);
        const key = bounded.join("/");
        if (!key || seen.has(key)) continue;
        seen.add(key);
        if (remaining === 0) {
          truncated = true;
          break;
        }
        remaining--;
        if (segments.length > depth) {
          // Directory boundary at max depth
          let list = nodes;
          for (let i = 0; i < depth; i++) {
            const name = bounded[i];
            let existing = list.find((n) => n.name === name);
            if (!existing) {
              existing = { name, kind: "directory", children: [] };
              list.push(existing);
            }
            existing.children ??= [];
            list = existing.children;
          }
        } else {
          insertTreePath(nodes, segments);
        }
      }
      sortTree(nodes);
      return { nodes, truncated };
    }
  }

  function collect(path: string, levels: number): TreeNode[] {
    const entries = readdirSync(path, { withFileTypes: true })
      .filter((entry) => !IGNORED_DIRS.has(entry.name))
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

export function probeImageDimensions(filePath: string): { width: number; height: number } | null {
  let fd: number | undefined;
  try {
    fd = openSync(filePath, "r");
    const buf = Buffer.alloc(65536);
    const read = readSync(fd, buf, 0, buf.length, 0);
    const slice = buf.subarray(0, read);

    // PNG
    if (read >= 24 && slice[0] === 0x89 && slice[1] === 0x50 && slice[2] === 0x4e && slice[3] === 0x47) {
      return { width: slice.readUInt32BE(16), height: slice.readUInt32BE(20) };
    }
    // GIF
    if (read >= 10 && slice.toString("ascii", 0, 3) === "GIF") {
      return { width: slice.readUInt16LE(6), height: slice.readUInt16LE(8) };
    }
    // WebP
    if (read >= 30 && slice.toString("ascii", 0, 4) === "RIFF" && slice.toString("ascii", 8, 12) === "WEBP") {
      const chunk = slice.toString("ascii", 12, 16);
      if (chunk === "VP8 " && read >= 30) {
        return { width: slice.readUInt16LE(26) & 0x3fff, height: slice.readUInt16LE(28) & 0x3fff };
      }
      if (chunk === "VP8L" && read >= 25) {
        const b = slice.readUInt32LE(21);
        return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
      }
      if (chunk === "VP8X" && read >= 30) {
        return {
          width: 1 + (slice[24] | (slice[25] << 8) | (slice[26] << 16)),
          height: 1 + (slice[27] | (slice[28] << 8) | (slice[29] << 16)),
        };
      }
    }
    // JPEG SOF0..SOF3
    if (read >= 4 && slice[0] === 0xff && slice[1] === 0xd8) {
      let offset = 2;
      while (offset + 9 < read) {
        if (slice[offset] !== 0xff) break;
        const marker = slice[offset + 1];
        if (marker === 0xd9 || marker === 0xda) break;
        const len = slice.readUInt16BE(offset + 2);
        if (marker >= 0xc0 && marker <= 0xc3 && offset + 9 <= read) {
          return { width: slice.readUInt16BE(offset + 7), height: slice.readUInt16BE(offset + 5) };
        }
        if (len < 2) break;
        offset += 2 + len;
      }
    }
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
  return null;
}

export function runCheck(cwd: string, command: string, name?: string): TestItem {
  const started = performance.now();
  const executedAt = new Date().toISOString();
  const shell = process.platform === "win32" ? ["cmd.exe", "/d", "/s", "/c", command] : ["sh", "-c", command];
  const result = spawnSync(shell[0], shell.slice(1), {
    cwd,
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  });
  const durationMs = Math.round(performance.now() - started);
  const exitCode = result.status ?? (result.error ? 1 : 0);
  const combined = [result.stdout, result.stderr, result.error?.message].filter(Boolean).join("\n").trim();
  const output = combined.length > MAX_CHECK_OUTPUT_BYTES
    ? `${combined.slice(0, MAX_CHECK_OUTPUT_BYTES)}\n... [truncated]`
    : combined;

  return {
    name: name ?? command,
    command,
    status: exitCode === 0 ? "passed" : "failed",
    exitCode,
    durationMs,
    executedAt,
    detail: `${exitCode === 0 ? "Exited 0" : `Exited ${exitCode}`} in ${durationMs}ms`,
    output: output || undefined,
    source: "collected",
  };
}

export type HubReportEntry = {
  folder: string;
  href: string;
  title: string;
  summary?: string;
  createdAt: string;
  branch?: string | null;
  commit?: string | null;
  verdict: "verified" | "partial" | "failed" | "blocked" | "unverified";
  filesChanged: number;
  additions: number;
  deletions: number;
  checksPassed: number;
  checksFailed: number;
};

export function collectHubReports(reportsRoot: string): HubReportEntry[] {
  if (!existsSync(reportsRoot)) return [];
  const entries: HubReportEntry[] = [];
  for (const dirent of readdirSync(reportsRoot, { withFileTypes: true })) {
    if (!dirent.isDirectory()) continue;
    const dir = join(reportsRoot, dirent.name);
    const metaPath = join(dir, "metadata.json");
    const indexPath = join(dir, "index.html");
    if (!existsSync(metaPath) || !existsSync(indexPath)) continue;
    try {
      const meta = JSON.parse(readFileSync(metaPath, "utf8"));
      entries.push({
        folder: dirent.name,
        href: `${relative(join(reportsRoot, ".."), indexPath).replaceAll("\\", "/")}`,
        title: meta.title ?? dirent.name,
        summary: meta.summary,
        createdAt: meta.createdAt ?? "",
        branch: meta.git?.branch ?? null,
        commit: meta.git?.commit ?? null,
        verdict: meta.stats?.verdict ?? "unverified",
        filesChanged: meta.stats?.filesChanged ?? 0,
        additions: meta.stats?.additions ?? 0,
        deletions: meta.stats?.deletions ?? 0,
        checksPassed: meta.stats?.checksPassed ?? 0,
        checksFailed: meta.stats?.checksFailed ?? 0,
      });
    } catch {
      // Skip malformed report metadata.
    }
  }
  entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return entries;
}
