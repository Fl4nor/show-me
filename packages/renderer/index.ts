import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import reportCss from "./report.css" with { type: "text" };
import reportJs from "./report.js" with { type: "text" };
import diff2htmlCss from "./vendor/diff2html.min.css" with { type: "text" };
import diff2htmlLicense from "./vendor/diff2html-LICENSE.md" with { type: "text" };
import plexSerifLicense from "./vendor/ibm-plex-serif-LICENSE.txt" with { type: "text" };
import plexMonoLicense from "./vendor/ibm-plex-mono-LICENSE.txt" with { type: "text" };
import plexSerifWoff2 from "./vendor/ibm-plex-serif.woff2" with { type: "file" };
import plexMonoWoff2 from "./vendor/ibm-plex-mono.woff2" with { type: "file" };
import logoDarkSvg from "../../assets/logo-dark.svg" with { type: "text" };
import logoLightSvg from "../../assets/logo-light.svg" with { type: "text" };
import {
  changedFileTree,
  checksList,
  diagramBlock,
  diagramCompareBlock,
  escape,
  executiveHeader,
  mediaCompare,
  metricsTable,
  sectionTitles,
  table,
  treeMarkup,
  type ReportStats,
} from "../components/index.ts";
import type { DiffFileEntry, HubReportEntry, fileTree, gitContext, gitDiff, worktrees } from "../collectors/index.ts";
import type { Section, SessionMeta, TestItem } from "../schema/index.ts";

type GitDiff = ReturnType<typeof gitDiff>;
type MediaSection = Extract<Section, { type: "image-compare" | "video-compare" | "audio-compare" }>;
type Dim = { width: number; height: number } | null;

export type ResolvedMediaSection = MediaSection & {
  beforeDimensions?: Dim;
  afterDimensions?: Dim;
};

export type ResolvedDiagramSection = Extract<Section, { type: "diagram" }> & {
  sourceText: string;
};

export type ResolvedDiagramCompareSection = Omit<Extract<Section, { type: "diagram-compare" }>, "before" | "after"> & {
  before?: { format: "mermaid" | "svg"; sourceText: string; note?: string };
  after?: { format: "mermaid" | "svg"; sourceText: string; note?: string };
};

export type ResolvedTestResultsSection = Extract<Section, { type: "test-results" }> & {
  resolvedItems: (TestItem & { logAsset?: string })[];
};

export type ResolvedDiffFile = Omit<DiffFileEntry, "patch"> & { asset?: string };

export type ResolvedSection =
  | ResolvedMediaSection
  | ResolvedDiagramSection
  | ResolvedDiagramCompareSection
  | ResolvedTestResultsSection
  | Extract<Section, { type: "article" | "metrics" }>
  | (Extract<Section, { type: "git-diff" }> & {
    revision: GitDiff["revision"];
    untracked: GitDiff["untracked"];
    groups: { label: string; files: ResolvedDiffFile[] }[];
  })
  | (Extract<Section, { type: "file-tree" }> & ReturnType<typeof fileTree>)
  | (Extract<Section, { type: "worktrees" }> & { items: ReturnType<typeof worktrees> });

export type Report = {
  title: string;
  summary?: string;
  template: "session" | "custom";
  session?: SessionMeta;
  sections: ResolvedSection[];
  metadata: {
    title: string;
    summary?: string;
    createdAt: string;
    rendererVersion: string;
    git: ReturnType<typeof gitContext>;
    session?: SessionMeta;
    stats?: ReportStats;
    assets: { path: string; sha256: string; bytes: number; mime: string }[];
  };
};

type Assets = { url: (path: string) => string; read: (path: string) => string };

const sessionOrder: Record<Section["type"], number> = {
  article: 0,
  "test-results": 1,
  metrics: 2,
  "image-compare": 3,
  "video-compare": 3,
  "audio-compare": 3,
  diagram: 4,
  "diagram-compare": 4,
  "git-diff": 5,
  "file-tree": 6,
  worktrees: 7,
};

export function computeReportStats(sections: ResolvedSection[], session?: SessionMeta): ReportStats {
  let filesChanged = 0;
  let additions = 0;
  let deletions = 0;
  let untrackedCount = 0;
  let checksPassed = 0;
  let checksFailed = 0;
  let checksSkipped = 0;
  let checksCollected = 0;
  let metricsImproved = 0;
  let metricsRegressed = 0;

  for (const section of sections) {
    if (section.type === "git-diff") {
      untrackedCount += section.untracked.length;
      for (const group of section.groups) {
        filesChanged += group.files.length;
        for (const file of group.files) {
          additions += file.additions ?? 0;
          deletions += file.deletions ?? 0;
        }
      }
    } else if (section.type === "test-results") {
      for (const item of section.resolvedItems) {
        if (item.status === "passed") checksPassed++;
        else if (item.status === "failed") checksFailed++;
        else checksSkipped++;
        if (item.source === "collected") checksCollected++;
      }
    } else if (section.type === "metrics") {
      for (const item of section.items) {
        const delta = item.after - item.before;
        if (delta === 0 || item.better === "neutral") continue;
        const improved = item.better === "lower" ? delta < 0 : delta > 0;
        if (improved) metricsImproved++;
        else metricsRegressed++;
      }
    }
  }

  let verdict: ReportStats["verdict"] = session?.verdict ?? "unverified";
  if (checksFailed > 0) {
    verdict = "failed";
  } else if (!session?.verdict) {
    if (checksPassed > 0 && checksSkipped === 0) verdict = "verified";
    else if (checksPassed > 0) verdict = "partial";
  }

  return {
    verdict,
    filesChanged,
    additions,
    deletions,
    untrackedCount,
    checksPassed,
    checksFailed,
    checksSkipped,
    checksCollected,
    metricsImproved,
    metricsRegressed,
  };
}

function renderArticle(section: Extract<Section, { type: "article" }>) {
  const paragraphs = (section.paragraphs ?? []).map((p) => `<p>${escape(p)}</p>`).join("");
  const bullets = section.bullets?.length
    ? `<ul class="summary-bullets">${section.bullets.map((b) => `<li>${escape(b)}</li>`).join("")}</ul>`
    : "";
  const callouts = (section.callouts ?? []).map((c) => {
    const label = c.kind[0].toUpperCase() + c.kind.slice(1);
    return `<div class="callout callout-${escape(c.kind)}"><strong>${escape(label)}</strong> ${escape(c.text)}</div>`;
  }).join("");
  return `${paragraphs}${bullets}${callouts}`;
}

function renderSection(section: ResolvedSection, id: string, assets: Assets): string {
  switch (section.type) {
    case "image-compare":
    case "audio-compare":
    case "video-compare": {
      const kind = section.type === "image-compare" ? "image" : section.type === "audio-compare" ? "audio" : "video";
      return mediaCompare(kind, [
        {
          label: "Before",
          src: section.before && assets.url(section.before),
          note: section.beforeNote,
          capturedAt: section.beforeCapturedAt,
          dimensions: section.beforeDimensions,
        },
        {
          label: "After",
          src: section.after && assets.url(section.after),
          note: section.afterNote,
          capturedAt: section.afterCapturedAt,
          dimensions: section.afterDimensions,
        },
      ], id, section.area);
    }
    case "article":
      return renderArticle(section);
    case "diagram":
      return diagramBlock(section.kind, section.format, section.sourceText, section.note);
    case "diagram-compare":
      return diagramCompareBlock(
        section.kind,
        [
          { label: "Before", format: section.before?.format, sourceText: section.before?.sourceText, note: section.before?.note },
          { label: "After", format: section.after?.format, sourceText: section.after?.sourceText, note: section.after?.note },
        ],
        section.summary,
      );
    case "git-diff": {
      const resolvedGroups = section.groups.map(({ label, files }) => ({
        label,
        files: files.map((file) => ({
          ...file,
          patchText: file.asset ? assets.read(file.asset) : "",
          assetUrl: file.asset ? assets.url(file.asset) : "",
        })),
      }));
      return changedFileTree(id, resolvedGroups, section.untracked, section.layout, section.annotations);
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
      return metricsTable(section.items);
    case "test-results":
      return checksList(section.resolvedItems.map((item) => ({
        ...item,
        logUrl: item.logAsset ? assets.url(item.logAsset) : undefined,
      })));
  }
}

const toData = (file: string, mime: string) => `data:${mime};base64,${readFileSync(file).toString("base64")}`;
const fonts = [
  { face: "serif", file: plexSerifWoff2 },
  { face: "mono", file: plexMonoWoff2 },
].map(({ face, file }) =>
  `@font-face { font-family: "Plex ${face}"; src: url("${toData(resolve(import.meta.dir, file), "font/woff2")}") format("woff2"); font-display: swap; }`).join("\n");
const css = [fonts, diff2htmlCss, reportCss].join("\n");
const notices = [diff2htmlLicense, plexSerifLicense, plexMonoLicense].join("\n").replaceAll("--", "&#45;&#45;");
const scriptHash = createHash("sha256").update(reportJs).digest("base64");

function documentShell(title: string, body: string, homeHref = "#report") {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${scriptHash}'; style-src 'unsafe-inline'; img-src 'self' data: file:; media-src 'self' data: file:; font-src data:; base-uri 'none'; form-action 'none'; object-src 'none'">
<title>${escape(title)} · Show Me</title>
<!-- Bundled asset notices
${notices}
-->
<style>${css}</style>
</head>
<body>
<a class="skip" href="#report">Skip to report</a>
<header class="site-head"><div><a class="wordmark" href="${escape(homeHref)}" aria-label="Show Me"><span class="logo-dark" aria-hidden="true">${logoDarkSvg}</span><span class="logo-light" aria-hidden="true">${logoLightSvg}</span></a>
  <label data-enhance hidden>Theme <select data-theme-picker><option value="system">System</option>
    <option value="light">Light</option><option value="dark">Dark</option></select></label></div></header>
${body}
<script>${reportJs}</script>
</body>
</html>\n`;
}

export function renderReport(report: Report, directory: string, portable: boolean) {
  const byPath = new Map(report.metadata.assets.map((asset) => [asset.path, asset]));
  const assets: Assets = {
    url: (path: string) => portable ? toData(`${directory}/${path}`, byPath.get(path)!.mime) : path,
    read: (path: string) => readFileSync(`${directory}/${path}`, "utf8"),
  };

  const ordered = report.template === "session"
    ? [...report.sections].sort((a, b) => sessionOrder[a.type] - sessionOrder[b.type])
    : report.sections;

  const entries = ordered.map((section, index) => ({
    id: `section-${index + 1}`,
    title: escape(section.title ?? sectionTitles[section.type]),
    section,
  }));
  const stats = computeReportStats(ordered, report.session);
  const { git, createdAt, rendererVersion } = report.metadata;
  const checkTotal = stats.checksPassed + stats.checksFailed + stats.checksSkipped;
  const status = checkTotal
    ? `${stats.checksPassed} passed · ${stats.checksFailed} failed · ${stats.checksSkipped} skipped`
    : "";
  const facts = [
    ["Generated", createdAt], ["Renderer", rendererVersion],
    ["Branch", git?.branch], ["Commit", git?.commit], ["Worktree", git?.worktree], ["Verification", status],
  ].filter((fact) => fact[1]).map(([name, value]) => `<dt>${escape(name!)}</dt><dd>${escape(value!)}</dd>`).join("");
  const links = entries.map((entry) => `<li><a href="#${entry.id}">${entry.title}</a></li>`).join("");
  const changed = entries.flatMap(({ id, section }) => section.type === "git-diff"
    ? section.groups.flatMap(({ files }) => files
      .filter((file) => file.asset)
      .map(({ path, asset }) => `<li><a href="#${id}-${asset!.split("/")[1]}">${escape(path)}</a></li>`))
    : []);
  const htmlBody = entries.map(({ id, title, section }) =>
    `<section id="${id}"><h2>${title}</h2>${renderSection(section, id, assets)}</section>`).join("\n");

  const verdictHtml = report.template === "session" || report.session || checkTotal > 0 || stats.filesChanged > 0
    ? executiveHeader(report.session, stats)
    : "";
  const hubLink = portable ? "" : '<a class="hub-back" href="../../index.html">← All session reports</a>';

  const body = `<div class="layout">
  <aside class="sections"><details open data-preference="sections"><summary>Contents</summary>
    <nav aria-label="Report contents"><ul>${links}</ul></nav>
    ${changed.length ? `<details class="changed-paths"><summary>Changed files (${changed.length})</summary><nav aria-label="Changed files">
      <ul>${changed.join("")}</ul></nav></details>` : ""}
    ${hubLink}
  </details></aside>
  <main id="report" tabindex="-1">
    <header class="intro"><h1>${escape(report.title)}</h1>${report.summary ? `<p>${escape(report.summary)}</p>` : ""}</header>
    ${verdictHtml}
    <article>${htmlBody}</article>
  </main>
  <aside class="context"><details open data-preference="context"><summary>Report details</summary>
    <dl>${facts}</dl>${portable ? "" : '<a href="metadata.json">View provenance</a>'}
  </details></aside>
</div>`;

  return documentShell(report.title, body);
}

export function renderHub(entries: HubReportEntry[], rendererVersion: string) {
  const rows = entries.map((entry) => {
    const verdict = `<span class="badge verdict-${escape(entry.verdict)}">${escape(entry.verdict)}</span>`;
    const checks = entry.checksPassed + entry.checksFailed > 0
      ? `${entry.checksPassed} passed${entry.checksFailed ? ` · ${entry.checksFailed} failed` : ""}`
      : "—";
    const code = entry.filesChanged > 0
      ? `${entry.filesChanged} files (+${entry.additions}/-${entry.deletions})`
      : "—";
    const search = [entry.title, entry.summary, entry.branch, entry.verdict, entry.createdAt].filter(Boolean).join(" ").toLowerCase();
    return `<tr data-hub-row data-verdict="${escape(entry.verdict)}" data-search="${escape(search)}">
      <th scope="row"><a href="${escape(entry.href)}">${escape(entry.title)}</a>${entry.summary ? `<p class="hub-summary">${escape(entry.summary)}</p>` : ""}</th>
      <td>${verdict}</td>
      <td>${escape(checks)}</td>
      <td>${escape(code)}</td>
      <td><code>${escape(entry.branch ?? "—")}</code></td>
      <td><time datetime="${escape(entry.createdAt)}">${escape(entry.createdAt.slice(0, 19).replace("T", " "))}</time></td>
    </tr>`;
  }).join("");

  const body = `<div class="hub-shell">
  <main id="report" tabindex="-1">
    <header class="intro">
      <h1>Session Reports</h1>
      <p>${entries.length} generated ${entries.length === 1 ? "report" : "reports"} · Show Me ${escape(rendererVersion)}</p>
    </header>
    <div class="toolbar" data-enhance hidden>
      <label>Filter <input type="search" data-hub-filter placeholder="title, branch, verdict..."></label>
      <label>Verdict <select data-hub-verdict>
        <option value="">All</option>
        <option value="verified">Verified</option>
        <option value="partial">Partial</option>
        <option value="failed">Failed</option>
        <option value="blocked">Blocked</option>
        <option value="unverified">Unverified</option>
      </select></label>
    </div>
    ${entries.length
      ? `<div class="table-scroll" tabindex="0"><table>
          <thead><tr><th scope="col">Session</th><th scope="col">Verdict</th><th scope="col">Checks</th><th scope="col">Code</th><th scope="col">Branch</th><th scope="col">Generated</th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>`
      : "<p>No reports generated yet.</p>"}
  </main>
</div>`;

  return documentShell("Session Reports", body, "index.html");
}
