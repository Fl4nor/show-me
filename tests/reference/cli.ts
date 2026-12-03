import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, cpSync, createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import * as z from "zod";
import skillMd from "../../skills/show-me/SKILL.md" with { type: "text" };
import skillEvidenceMd from "../../skills/show-me/references/evidence.md" with { type: "text" };
import skillAgentYaml from "../../skills/show-me/agents/openai.yaml" with { type: "text" };
import {
  collectHubReports,
  fileTree,
  gitContext,
  gitDiff,
  probeImageDimensions,
  runCheck,
  worktrees,
} from "./collectors.ts";
import {
  checkArtifactSchema,
  manifestSchema,
  parseManifest,
  sectionHelp,
  sections,
  type SectionType,
  type TestItem,
} from "./schema.ts";
import type { Report, ResolvedSection } from "./renderer.ts";

const help = `Usage:
  showme version | showme --version
  showme render <report.yaml|report.json> [--open] [--no-open] [--portable]
  showme view <index.html>
  showme verify --cmd <command> [--name <label>] [--out <checks.json>] [--append] [--no-open]
  showme diff [--base HEAD] [--layout unified|split] [--untracked] [--portable] [--no-open]
  showme image <before> <after> [--portable] [--no-open]
  showme video <before> <after> [--portable] [--no-open]
  showme audio <before> <after> [--portable] [--no-open]
  showme tree [directory] [--depth 3] [--portable] [--no-open]
  showme worktrees [--portable] [--no-open]
  showme hub [--no-open]
  showme skill install <claude|codex|opencode|cursor|gemini|copilot> [--project]
  showme install-skill [--project] [--dir <path>]
  showme help <section-type>
  showme schema

Reports write to .showme/reports/ and update .showme/index.html.
--portable also writes portable.html (up to 16 MiB of embedded evidence).
Sections: ${Object.keys(sections).join(", ")}`;

const media = {
  image: new Map(Object.entries({
    ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
    ".webp": "image/webp", ".avif": "image/avif",
  })),
  video: new Map(Object.entries({ ".mp4": "video/mp4", ".webm": "video/webm", ".ogv": "video/ogg" })),
  audio: new Map(Object.entries({
    ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg", ".oga": "audio/ogg",
    ".m4a": "audio/mp4", ".flac": "audio/flac",
  })),
};

async function refreshHub(showmeRoot: string) {
  const { renderHub } = await import("./renderer.ts");
  const reportsRoot = join(showmeRoot, "reports");
  const entries = collectHubReports(reportsRoot);
  const hubPath = join(showmeRoot, "index.html");
  mkdirSync(showmeRoot, { recursive: true });
  writeFileSync(hubPath, renderHub(entries, "0.2.0"));
  return hubPath;
}

async function collectReport(data: unknown, input: { path: string; source: string } | undefined, cwd: string, portable: boolean) {
  const manifest = parseManifest(data);
  const createdAt = new Date().toISOString();
  const slug = manifest.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 56).replace(/^-|-$/g, "") || "report";
  const showmeRoot = join(cwd, ".showme");
  const root = join(showmeRoot, "reports");
  mkdirSync(root, { recursive: true });
  const directory = mkdtempSync(join(root, `${createdAt.slice(0, 10)}-${slug}-`));
  const assetsDir = join(directory, "assets");
  const assets: Report["metadata"]["assets"] = [];
  const mediaFiles = new Map<string, string>();
  const baseDir = input ? dirname(input.path) : cwd;
  let bytes = 0;

  async function saveAsset(extension: string, mime: string, source: { file: string } | { text: string }) {
    const relativePath = `assets/${assets.length + 1}${extension}`;
    const output = join(directory, relativePath);
    const size = "file" in source ? statSync(source.file).size : Buffer.byteLength(source.text);
    bytes += size;
    if (portable && bytes > 16 * 1024 * 1024) throw new Error("Portable export is limited to 16 MiB of evidence");
    if ("file" in source) copyFileSync(source.file, output);
    else writeFileSync(output, source.text);
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(output)) hash.update(chunk);
    assets.push({ path: relativePath, sha256: hash.digest("hex"), bytes: statSync(output).size, mime });
    return relativePath;
  }

  async function saveMedia(kind: keyof typeof media, ref?: string) {
    if (!ref) return undefined;
    const file = resolve(baseDir, ref);
    const extension = extname(file).toLowerCase();
    const mime = media[kind].get(extension);
    if (!mime) throw new Error(`Unsupported ${kind} format: ${ref}`);
    const previous = mediaFiles.get(file);
    if (previous) return previous;
    if (!statSync(file).isFile()) throw new Error(`Expected a regular media file: ${ref}`);
    const path = await saveAsset(extension, mime, { file });
    mediaFiles.set(file, path);
    return path;
  }

  function resolveDiagramText(side: { format: "mermaid" | "svg"; code?: string; path?: string }) {
    if (side.code) return side.code;
    const file = resolve(baseDir, side.path!);
    if (!statSync(file).isFile()) throw new Error(`Expected a regular diagram file: ${side.path}`);
    return readFileSync(file, "utf8");
  }

  try {
    mkdirSync(assetsDir);
    const resolved: ResolvedSection[] = [];
    for (const section of manifest.sections) {
      switch (section.type) {
        case "image-compare":
        case "video-compare":
        case "audio-compare": {
          const kind = section.type === "image-compare" ? "image" : section.type === "video-compare" ? "video" : "audio";
          const beforeDims = kind === "image" && section.before ? probeImageDimensions(resolve(baseDir, section.before)) : undefined;
          const afterDims = kind === "image" && section.after ? probeImageDimensions(resolve(baseDir, section.after)) : undefined;
          resolved.push({
            ...section,
            before: await saveMedia(kind, section.before),
            after: await saveMedia(kind, section.after),
            beforePath: section.before,
            afterPath: section.after,
            beforeDimensions: beforeDims,
            afterDimensions: afterDims,
          });
          break;
        }
        case "diagram":
          resolved.push({ ...section, sourceText: resolveDiagramText(section) });
          break;
        case "diagram-compare":
          resolved.push({
            ...section,
            before: section.before ? {
              format: section.before.format,
              sourceText: resolveDiagramText(section.before),
              note: section.before.note,
              path: section.before.code ? undefined : section.before.path,
            } : undefined,
            after: section.after ? {
              format: section.after.format,
              sourceText: resolveDiagramText(section.after),
              note: section.after.note,
              path: section.after.code ? undefined : section.after.path,
            } : undefined,
          });
          break;
        case "git-diff": {
          const diff = gitDiff(cwd, section.base, {
            includeUntracked: section.includeUntracked,
            includeUntrackedPatches: section.includeUntrackedPatches,
          });
          const groups = [];
          for (const group of diff.groups) {
            const files = [];
            for (const { patch, ...file } of group.files) {
              const asset = patch
                ? await saveAsset(".patch", "text/plain;charset=utf-8", { text: patch })
                : undefined;
              files.push({ ...file, asset });
            }
            groups.push({ label: group.label, files });
          }
          resolved.push({ ...section, groups, revision: diff.revision, untracked: diff.untracked });
          break;
        }
        case "file-tree":
          resolved.push({ ...section, ...fileTree(resolve(baseDir, section.path), section.depth) });
          break;
        case "worktrees":
          resolved.push({ ...section, items: worktrees(cwd) });
          break;
        case "test-results": {
          const collected: TestItem[] = [];
          if (section.checksFile) {
            const file = resolve(baseDir, section.checksFile);
            const raw = JSON.parse(readFileSync(file, "utf8"));
            const parsed = checkArtifactSchema.parse(raw);
            collected.push(...parsed.checks);
          }
          if (section.items) collected.push(...section.items);
          const resolvedItems = [];
          for (const item of collected) {
            let logAsset: string | undefined;
            if (item.logFile) {
              const logPath = resolve(baseDir, item.logFile);
              logAsset = await saveAsset(".log", "text/plain;charset=utf-8", { file: logPath });
            } else if (item.output && item.output.length > 2048) {
              logAsset = await saveAsset(".log", "text/plain;charset=utf-8", { text: item.output });
            }
            resolvedItems.push({ ...item, logAsset });
          }
          resolved.push({ ...section, resolvedItems });
          break;
        }
        default:
          resolved.push(section);
      }
    }

    const { computeReportStats, renderReport } = await import("./renderer.ts");
    const stats = computeReportStats(resolved, manifest.session);
    const report: Report = {
      title: manifest.title,
      summary: manifest.summary,
      template: manifest.template,
      session: manifest.session,
      sources: manifest.sources,
      sections: resolved,
      metadata: {
        title: manifest.title,
        summary: manifest.summary,
        createdAt,
        rendererVersion: "0.2.0",
        git: gitContext(cwd),
        session: manifest.session,
        stats,
        assets,
      },
    };
    const output = join(directory, "index.html");
    writeFileSync(output, renderReport(report, directory, false, baseDir));
    const manifestName = input && extname(input.path).toLowerCase() === ".json" ? "manifest.json" : "manifest.yaml";
    writeFileSync(join(directory, manifestName), input?.source ?? JSON.stringify(manifest, null, 2) + "\n");
    writeFileSync(join(directory, "metadata.json"), JSON.stringify(report.metadata, null, 2) + "\n");
    if (portable) writeFileSync(join(directory, "portable.html"), renderReport(report, directory, true, baseDir));
    await refreshHub(showmeRoot);
    return output;
  } catch (error) {
    rmSync(directory, { recursive: true, force: true });
    throw error;
  }
}

async function openReport(file: string) {
  const url = pathToFileURL(file).href;
  const [command, ...args] = process.platform === "darwin" ? ["open", url]
    : process.platform === "win32" ? ["rundll32.exe", "url.dll,FileProtocolHandler", url]
      : ["xdg-open", url];
  if (process.platform === "linux" && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
    console.error("showme: no graphical session detected");
    return;
  }
  await new Promise<void>((done) => {
    const child = spawn(command, args, { detached: true, stdio: "ignore" });
    const timer = setTimeout(done, 500);
    function finish(failed: boolean) {
      if (failed) console.error(`showme: browser launch failed (${command})`);
      clearTimeout(timer);
      done();
    }
    child.once("error", () => finish(true));
    child.once("exit", (code) => finish(code !== 0));
    child.unref();
  });
}

export async function main(args: string[]) {
  const [command, ...rest] = args;
  if (!command || command === "--help" || command === "-h" || rest.includes("--help")) {
    console.log(help);
    return;
  }
  if (command === "version" || command === "--version") {
    console.log("0.2.0");
    return;
  }
  if (command === "schema") {
    if (rest.length) throw new Error("Usage: showme schema");
    console.log(JSON.stringify(z.toJSONSchema(manifestSchema, { io: "input" }), null, 2));
    return;
  }
  if (command === "help") {
    const type = rest[0] as SectionType;
    if (rest.length !== 1 || !Object.hasOwn(sections, type)) throw new Error("Usage: showme help <section-type>");
    console.log(sectionHelp[type] + "\n\n" + JSON.stringify(z.toJSONSchema(sections[type], { io: "input" }), null, 2));
    return;
  }

  const cwd = process.cwd();
  if (command === "view") {
    if (rest.length !== 1) throw new Error("Usage: showme view <index.html>");
    const binary = resolve(import.meta.dir, "../../dist", process.platform === "win32" ? "showme.exe" : "showme");
    if (!existsSync(binary)) throw new Error("Native viewing requires the built Show Me executable");
    const child = Bun.spawn([binary, command, ...rest], { stdin: "inherit", stdout: "inherit", stderr: "inherit" });
    process.exitCode = await child.exited;
    return;
  }
  const commonOpts = {
    "no-open": { type: "boolean" },
    portable: { type: "boolean" },
  } as const;

  if (command === "hub") {
    const { values } = parseArgs({ args: rest, options: { "no-open": { type: "boolean" } } });
    const hubPath = await refreshHub(join(cwd, ".showme"));
    console.log(hubPath);
    if (!values["no-open"]) await openReport(hubPath);
    return;
  }

  if (command === "skill" || command === "install-skill") {
    const { values, positionals } = parseArgs({
      args: rest,
      allowPositionals: command === "skill",
      options: { project: { type: "boolean" }, dir: { type: "string" } },
    });
    let directory = ".agents";
    if (command === "skill") {
      const usage = "Usage: showme skill install <claude|codex|opencode|cursor|gemini|copilot> [--project]";
      if (positionals.length !== 2 || positionals[0] !== "install" || values.dir !== undefined) throw new Error(usage);
      const directories = {
        claude: ".claude",
        codex: ".agents",
        opencode: values.project ? ".opencode" : join(".config", "opencode"),
        cursor: ".cursor",
        gemini: ".gemini",
        copilot: values.project ? ".github" : ".copilot",
      };
      const agent = positionals[1] as keyof typeof directories;
      if (!Object.hasOwn(directories, agent)) throw new Error(`Unknown skill agent ${JSON.stringify(agent)}. ${usage}`);
      directory = directories[agent];
    }
    const baseDir = values.dir
      ? resolve(cwd, values.dir)
      : join(values.project ? cwd : homedir(), directory, "skills", "show-me");
    mkdirSync(join(baseDir, "references"), { recursive: true });
    mkdirSync(join(baseDir, "agents"), { recursive: true });
    writeFileSync(join(baseDir, "SKILL.md"), skillMd);
    writeFileSync(join(baseDir, "references", "evidence.md"), skillEvidenceMd);
    cpSync(new URL("../../skills/show-me/references/reading", import.meta.url), join(baseDir, "references", "reading"), { recursive: true });
    writeFileSync(join(baseDir, "agents", "openai.yaml"), skillAgentYaml);
    console.log(baseDir);
    return;
  }

  if (command === "verify") {
    const { values } = parseArgs({
      args: rest,
      options: {
        cmd: { type: "string" },
        name: { type: "string" },
        out: { type: "string" },
        append: { type: "boolean" },
        portable: { type: "boolean" },
        "no-open": { type: "boolean" },
      },
    });
    if (!values.cmd) throw new Error('Usage: showme verify --cmd "<command>" [--name <label>] [--out <checks.json>] [--append] [--no-open]');
    const item = runCheck(cwd, values.cmd, values.name);
    if (values.out) {
      const outPath = resolve(cwd, values.out);
      mkdirSync(dirname(outPath), { recursive: true });
      let existing: TestItem[] = [];
      if (values.append && existsSync(outPath)) {
        existing = checkArtifactSchema.parse(JSON.parse(readFileSync(outPath, "utf8"))).checks;
      }
      writeFileSync(outPath, JSON.stringify({ version: 1, checks: [...existing, item] }, null, 2) + "\n");
      console.log(outPath);
      return;
    }
    const reportData = {
      title: `Verification: ${item.name}`,
      template: "custom",
      sections: [{ type: "test-results", title: "Collected verification", items: [item] }],
    };
    const output = await collectReport(reportData, undefined, cwd, values.portable ?? false);
    console.log(output);
    if (!values["no-open"]) await openReport(output);
    return;
  }

  let data: unknown;
  let input: { path: string; source: string } | undefined;
  let portable = false;
  let open = true;
  if (command === "render") {
    const { positionals, values } = parseArgs({
      args: rest,
      allowPositionals: true,
      options: { open: { type: "boolean" }, "no-open": { type: "boolean" }, portable: { type: "boolean" } },
    });
    if (positionals.length !== 1) throw new Error("Usage: showme render <report.yaml|report.json> [--open] [--no-open] [--portable]");
    const path = resolve(cwd, positionals[0]);
    const source = readFileSync(path, "utf8");
    input = { path, source };
    data = extname(path).toLowerCase() === ".json" ? JSON.parse(source) : Bun.YAML.parse(source);
    portable = values.portable ?? false;
    open = values["no-open"] ? false : (values.open ?? false);
  } else if (command === "image" || command === "video" || command === "audio") {
    const { positionals, values } = parseArgs({ args: rest, allowPositionals: true, options: commonOpts });
    if (positionals.length !== 2) throw new Error(`Usage: showme ${command} <before> <after> [--portable] [--no-open]`);
    const [before, after] = positionals;
    data = {
      title: `${command[0].toUpperCase()}${command.slice(1)} comparison`,
      template: "custom",
      sections: [{ type: `${command}-compare`, before, after }],
    };
    portable = values.portable ?? false;
    open = !values["no-open"];
  } else if (command === "diff") {
    const { values } = parseArgs({
      args: rest,
      options: { ...commonOpts, base: { type: "string" }, layout: { type: "string" }, untracked: { type: "boolean" } },
    });
    data = {
      title: "Worktree changes",
      template: "custom",
      sections: [{
        type: "git-diff",
        title: "Changed files",
        base: values.base,
        layout: values.layout,
        includeUntrackedPatches: values.untracked ?? false,
      }],
    };
    portable = values.portable ?? false;
    open = !values["no-open"];
  } else if (command === "tree") {
    const { positionals, values } = parseArgs({
      args: rest, allowPositionals: true, options: { ...commonOpts, depth: { type: "string" } },
    });
    if (positionals.length > 1) throw new Error("Usage: showme tree [directory] [--depth 3] [--portable] [--no-open]");
    let parsedDepth: number | undefined;
    if (values.depth !== undefined) {
      parsedDepth = Number(values.depth);
      if (!Number.isInteger(parsedDepth) || parsedDepth < 1 || parsedDepth > 10) {
        throw new Error("Invalid --depth: expected integer between 1 and 10");
      }
    }
    data = {
      title: "File tree",
      template: "custom",
      sections: [{ type: "file-tree", path: positionals[0], depth: parsedDepth }],
    };
    portable = values.portable ?? false;
    open = !values["no-open"];
  } else if (command === "worktrees") {
    const { values } = parseArgs({ args: rest, options: commonOpts });
    data = {
      title: "Git worktrees",
      template: "custom",
      sections: [{ type: "worktrees", title: "Worktree status" }],
    };
    portable = values.portable ?? false;
    open = !values["no-open"];
  } else {
    throw new Error(`Unknown command: ${command}. Run showme --help.`);
  }

  const output = await collectReport(data, input, cwd, portable);
  console.log(output);
  if (open) await openReport(output);
}
