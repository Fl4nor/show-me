import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, createReadStream, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import * as z from "zod";
import pkg from "../../package.json";
import { fileTree, gitContext, gitDiff, worktrees } from "../collectors/index.ts";
import { manifestSchema, parseManifest, sectionHelp, sections, type SectionType } from "../schema/index.ts";
import { renderReport, type Report, type ResolvedSection } from "../renderer/index.ts";

const help = `Usage:
  showme image <before> <after> [--no-open]
  showme video <before> <after> [--no-open]
  showme audio <before> <after> [--no-open]
  showme diff [--base HEAD] [--layout unified|split] [--no-open]
  showme tree [directory] [--depth 3] [--no-open]
  showme worktrees [--no-open]
  showme render <report.yaml|report.json> [--open] [--portable]
  showme help <section-type>
  showme schema

Reports are written to .showme/reports/ in the current directory.
--portable also writes portable.html, with up to 16 MiB of embedded evidence.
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

async function collectReport(data: unknown, input: { path: string; source: string } | undefined, cwd: string, portable: boolean) {
  const manifest = parseManifest(data);
  const createdAt = new Date().toISOString();
  const slug = manifest.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 56).replace(/^-|-$/g, "") || "report";
  const root = join(cwd, ".showme", "reports");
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

  try {
    mkdirSync(assetsDir);
    const resolved: ResolvedSection[] = [];
    for (const section of manifest.sections) {
      switch (section.type) {
        case "image-compare":
        case "video-compare":
        case "audio-compare": {
          const kind = section.type === "image-compare" ? "image" : section.type === "video-compare" ? "video" : "audio";
          resolved.push({ ...section, before: await saveMedia(kind, section.before), after: await saveMedia(kind, section.after) });
          break;
        }
        case "git-diff": {
          const diff = gitDiff(cwd, section.base);
          const groups = [];
          for (const group of diff.groups) {
            const files = [];
            for (const { patch, ...file } of group.files) {
              files.push({ ...file, asset: await saveAsset(".patch", "text/plain;charset=utf-8", { text: patch }) });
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
        default:
          resolved.push(section);
      }
    }

    const report: Report = {
      title: manifest.title,
      summary: manifest.summary,
      sections: resolved,
      metadata: { createdAt, rendererVersion: pkg.version, git: gitContext(cwd), assets },
    };
    const output = join(directory, "index.html");
    writeFileSync(output, renderReport(report, directory, false));
    writeFileSync(join(directory, "manifest.yaml"), input?.source ?? JSON.stringify(manifest, null, 2) + "\n");
    writeFileSync(join(directory, "metadata.json"), JSON.stringify(report.metadata, null, 2) + "\n");
    if (portable) writeFileSync(join(directory, "portable.html"), renderReport(report, directory, true));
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
  if (command === "--version") {
    console.log(pkg.version);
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
  const noOpen = { "no-open": { type: "boolean" } } as const;
  let data: unknown;
  let input: { path: string; source: string } | undefined;
  let portable = false;
  let open = true;
  if (command === "render") {
    const { positionals, values } = parseArgs({
      args: rest, allowPositionals: true, options: { open: { type: "boolean" }, portable: { type: "boolean" } },
    });
    if (positionals.length !== 1) throw new Error("Usage: showme render <report.yaml|report.json> [--open] [--portable]");
    const path = resolve(cwd, positionals[0]);
    const source = readFileSync(path, "utf8");
    input = { path, source };
    data = extname(path).toLowerCase() === ".json" ? JSON.parse(source) : Bun.YAML.parse(source);
    portable = values.portable ?? false;
    open = values.open ?? false;
  } else if (command === "image" || command === "video" || command === "audio") {
    const { positionals, values } = parseArgs({ args: rest, allowPositionals: true, options: noOpen });
    if (positionals.length !== 2) throw new Error(`Usage: showme ${command} <before> <after> [--no-open]`);
    const [before, after] = positionals;
    data = { title: `${command[0].toUpperCase()}${command.slice(1)} comparison`, sections: [{ type: `${command}-compare`, before, after }] };
    open = !values["no-open"];
  } else if (command === "diff") {
    const { values } = parseArgs({ args: rest, options: { ...noOpen, base: { type: "string" }, layout: { type: "string" } } });
    data = { title: "Worktree changes", sections: [{ type: "git-diff", title: "Changed files", base: values.base, layout: values.layout }] };
    open = !values["no-open"];
  } else if (command === "tree") {
    const { positionals, values } = parseArgs({
      args: rest, allowPositionals: true, options: { ...noOpen, depth: { type: "string" } },
    });
    if (positionals.length > 1) throw new Error("Usage: showme tree [directory] [--depth 3] [--no-open]");
    data = { title: "File tree", sections: [{ type: "file-tree", path: positionals[0], depth: values.depth === undefined ? undefined : Number(values.depth) }] };
    open = !values["no-open"];
  } else if (command === "worktrees") {
    const { values } = parseArgs({ args: rest, options: noOpen });
    data = { title: "Git worktrees", sections: [{ type: "worktrees", title: "Worktree status" }] };
    open = !values["no-open"];
  } else {
    throw new Error(`Unknown command: ${command}. Run showme --help.`);
  }

  const output = await collectReport(data, input, cwd, portable);
  console.log(output);
  if (open) await openReport(output);
}
