import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { diffPatch, escape, mediaCompare, sectionTitles, table, treeMarkup } from "../components/index.ts";
import type { gitDiff, fileTree, worktrees, gitContext } from "../collectors/index.ts";
import type { Section } from "../schema/index.ts";

type GitDiff = ReturnType<typeof gitDiff>;
type MediaSection = Extract<Section, { type: `${string}-compare` }>;
export type ResolvedSection =
  | MediaSection
  | Extract<Section, { type: "article" | "metrics" | "test-results" }>
  | Extract<Section, { type: "git-diff" }> & {
    revision: GitDiff["revision"];
    untracked: GitDiff["untracked"];
    groups: { label: string; files: { path: string; status: string; from?: string; asset: string }[] }[];
  }
  | Extract<Section, { type: "file-tree" }> & ReturnType<typeof fileTree>
  | Extract<Section, { type: "worktrees" }> & { items: ReturnType<typeof worktrees> };

export type Report = {
  title: string;
  summary?: string;
  sections: ResolvedSection[];
  metadata: {
    createdAt: string;
    rendererVersion: string;
    git: ReturnType<typeof gitContext>;
    assets: { path: string; sha256: string; bytes: number; mime: string }[];
  };
};
type Assets = { url: (path: string) => string; read: (path: string) => string };

function renderSection(section: ResolvedSection, id: string, assets: Assets): string {
  switch (section.type) {
    case "image-compare":
    case "audio-compare":
    case "video-compare": {
      const kind = section.type === "image-compare" ? "image" : section.type === "audio-compare" ? "audio" : "video";
      return mediaCompare(kind, [
        { label: "Before", src: section.before && assets.url(section.before), note: section.beforeNote, capturedAt: section.beforeCapturedAt },
        { label: "After", src: section.after && assets.url(section.after), note: section.afterNote, capturedAt: section.afterCapturedAt },
      ], id);
    }
    case "article":
      return section.paragraphs.map((paragraph) => `<p>${escape(paragraph)}</p>`).join("");
    case "git-diff": {
      const groups = section.groups.map(({ label, files }) => `
        <h3>${escape(label)}</h3>${files.length
          ? `<ul class="changes">${files.map(({ path, from, status, asset }) => `<li><details class="changed-file" id="${id}-${asset.split("/")[1]}">
              <summary><code>${escape(from ? `${from} → ${path}` : path)}</code>
              <small>${escape(status)}</small></summary>
              ${diffPatch(assets.read(asset), assets.url(asset), section.layout)}</details></li>`).join("")}</ul>`
          : "<p>No tracked changes.</p>"}`).join("");
      return groups + (section.untracked.length ? `
        <details class="untracked"><summary>Untracked files (${section.untracked.length})</summary>
        ${treeMarkup(section.untracked.map((name) => ({ name, kind: "file" })))}</details>` : "");
    }
    case "file-tree":
      return `<p>Directory <code>${escape(section.path)}</code> · Depth ${section.depth}</p>${section.truncated
        ? "<p>Showing the first 4,000 entries.</p>" : ""}${section.nodes.length
        ? `<div data-tree><label class="toolbar" hidden data-enhance>Filter files <input type="search"></label>
          <p role="status" hidden>No matching paths.</p>${treeMarkup(section.nodes)}</div>` : "<p>No entries.</p>"}`;
    case "worktrees":
      return table(["Worktree", "Branch", "Commit", "Changes", "State"], section.items.map((item) =>
        [item.path, item.branch, item.commit?.slice(0, 12) ?? "—", item.changes ?? "—", item.state ?? "—"]));
    case "metrics":
      return table(["Measurement", "Before", "After", "Delta", "Unit"], section.items.map((item) => {
        const delta = Number((item.after - item.before).toPrecision(12));
        const signed = delta > 0 ? `+${delta}` : String(delta);
        return [item.name, item.before, item.after, signed, item.unit ?? "—"];
      }));
    case "test-results":
      return `<ul class="checks">${section.items.map(({ name, status, detail }) => `<li>
        ${detail ? `<details><summary>${escape(name)} <small>${status}</small></summary><pre>${escape(detail)}</pre></details>`
          : `<span>${escape(name)} <small>${status}</small></span>`}</li>`).join("")}</ul>`;
  }
}

const vendor = join(import.meta.dir, "legacy/vendor");
const toData = (file: string, mime: string) => `data:${mime};base64,${readFileSync(file).toString("base64")}`;
const fonts = ["serif", "mono"].map((face) =>
  `@font-face { font-family: "Plex ${face}"; src: url("${toData(join(vendor, `ibm-plex-${face}.woff2`), "font/woff2")}") format("woff2"); font-display: swap; }`).join("\n");
const css = [fonts, readFileSync(join(vendor, "diff2html.min.css"), "utf8"),
  readFileSync(join(import.meta.dir, "report.css"), "utf8")].join("\n");
const notices = ["diff2html-LICENSE.md", "ibm-plex-serif-LICENSE.txt", "ibm-plex-mono-LICENSE.txt"]
  .map((file) => readFileSync(join(vendor, file), "utf8")).join("\n").replaceAll("--", "&#45;&#45;");
const script = readFileSync(join(import.meta.dir, "report.js"), "utf8");
const scriptHash = createHash("sha256").update(script).digest("base64");

export function renderReport(report: Report, directory: string, portable: boolean) {
  const byPath = new Map(report.metadata.assets.map((asset) => [asset.path, asset]));
  const assets = {
    url: (path: string) => portable ? toData(join(directory, path), byPath.get(path)!.mime) : path,
    read: (path: string) => readFileSync(join(directory, path), "utf8"),
  };
  const entries = report.sections.map((section, index) => ({
    id: `section-${index + 1}`,
    title: escape(section.title ?? sectionTitles[section.type]),
    section,
  }));
  const { git, createdAt, rendererVersion } = report.metadata;
  const checks = report.sections.flatMap((section) => section.type === "test-results" ? section.items : []);
  const status = checks.length ? (["passed", "failed", "skipped"] as const).map((name) =>
    `${checks.filter((item) => item.status === name).length} ${name}`).join(" · ") : "";
  const facts = [
    ["Generated", createdAt], ["Renderer", rendererVersion],
    ["Branch", git?.branch], ["Commit", git?.commit], ["Worktree", git?.worktree], ["Verification", status],
  ].filter((fact) => fact[1]).map(([name, value]) => `<dt>${escape(name!)}</dt><dd>${escape(value!)}</dd>`).join("");
  const links = entries.map((entry) => `<li><a href="#${entry.id}">${entry.title}</a></li>`).join("");
  const changed = entries.flatMap(({ id, section }) => section.type === "git-diff"
    ? section.groups.flatMap(({ files }) => files.map(({ path, asset }) =>
      `<li><a href="#${id}-${asset.split("/")[1]}">${escape(path)}</a></li>`)) : []);
  const html = entries.map(({ id, title, section }) =>
    `<section id="${id}"><h2>${title}</h2>${renderSection(section, id, assets)}</section>`).join("\n");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${scriptHash}'; style-src 'unsafe-inline'; img-src data: file:; media-src data: file:; font-src data:; base-uri 'none'; form-action 'none'; object-src 'none'">
<title>${escape(report.title)} · Show Me</title>
<!-- Bundled asset notices
${notices}
-->
<style>${css}</style>
</head>
<body>
<a class="skip" href="#report">Skip to report</a>
<header class="site-head"><div><a class="wordmark" href="#report">Show Me</a>
  <label data-enhance hidden>Theme <select data-theme-picker><option value="system">System</option>
    <option value="light">Light</option><option value="dark">Dark</option></select></label></div></header>
<div class="layout">
  <aside class="sections"><details open data-preference="sections"><summary>Contents</summary>
    <nav aria-label="Report contents"><ul>${links}</ul></nav>
    ${changed.length ? `<details class="changed-paths"><summary>Changed files</summary><nav aria-label="Changed files">
      <ul>${changed.join("")}</ul></nav></details>` : ""}
  </details></aside>
  <main id="report" tabindex="-1">
    <header class="intro"><h1>${escape(report.title)}</h1>${report.summary ? `<p>${escape(report.summary)}</p>` : ""}</header>
    <article>${html}</article>
  </main>
  <aside class="context"><details open data-preference="context"><summary>Report details</summary>
    <dl>${facts}</dl>${portable ? "" : '<a href="metadata.json">View provenance</a>'}
  </details></aside>
</div>
<script>${script}</script>
</body>
</html>\n`;
}
