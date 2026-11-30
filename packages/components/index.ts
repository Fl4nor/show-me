import { html, parse } from "../renderer/legacy/vendor/diff2html.min.js";
import type { TreeNode } from "../collectors/index.ts";
import type { SectionType } from "../schema/index.ts";

export const escape = (value: string | number) => String(value).replace(/[&<>"']/g, (character) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);

export const sectionTitles = {
  article: "Overview",
  "image-compare": "Image comparison",
  "video-compare": "Video comparison",
  "audio-compare": "Audio comparison",
  "git-diff": "Git diff",
  "file-tree": "File tree",
  worktrees: "Worktrees",
  metrics: "Measurements",
  "test-results": "Verification",
} satisfies Record<SectionType, string>;

export function mediaCompare(
  kind: "image" | "video" | "audio",
  sides: { label: string; src?: string; note?: string; capturedAt?: string }[],
  id: string,
) {
  const pairedImages = kind === "image" && sides.every((side) => side.src);
  const panels = sides.map(({ label, src, note, capturedAt }, index) => {
    const noteId = `${id}-note-${index}`;
    const caption = `<figcaption id="${noteId}"><strong>${label}</strong>${src
      ? ` <a href="${escape(src)}" download>Download</a>` : ""}${note || !src
      ? `<p>${escape(note ?? "Capture unavailable.")}</p>` : ""}${capturedAt
      ? `<p>Captured <time datetime="${escape(capturedAt)}">${escape(capturedAt)}</time></p>` : ""}</figcaption>`;
    if (!src) return `<figure>${caption}</figure>`;
    const media = kind === "image"
      ? `<img src="${escape(src)}" alt="${escape(note ?? `${label} capture`)}">`
      : `<${kind} controls preload="metadata" src="${escape(src)}" aria-describedby="${noteId}"${kind === "video" ? " playsinline" : ""}></${kind}>`;
    return `<figure>${caption}${media}</figure>`;
  }).join("");
  const controls = kind === "image" ? `<div class="toolbar" data-enhance hidden>
    ${pairedImages ? `<label>View <select data-image-mode>
      <option value="side">Side by side</option><option value="swipe">Swipe</option>
      <option value="overlay">Overlay</option><option value="difference">Visual difference</option>
    </select></label>
    <label data-blend-label hidden>Blend <input data-blend type="range" min="0" max="100" value="50"></label>` : ""}
    <label>Zoom <input data-zoom type="range" min="100" max="300" value="100" step="10"></label>
    <button type="button" data-fullscreen hidden>Fullscreen</button>
  </div>` : "";
  return `<div class="media-compare"${kind === "image" ? " data-image-compare" : ""}>${controls}
    <div class="media-scroll"><div class="pair" data-mode="side">${panels}</div></div>
  </div>`;
}

export function diffPatch(patch: string, assetUrl: string, layout: "split" | "unified") {
  // shortcut: download large patches until the browser can render hunks on demand.
  if (patch.length > 160_000) {
    return `<p>Patch exceeds the inline limit. <a href="${escape(assetUrl)}" download>Download patch</a></p>`;
  }
  const parsed = parse(patch);
  if (!parsed.length) return `<a href="${escape(assetUrl)}" download>Download patch</a><pre>${escape(patch)}</pre>`;
  const views = (["unified", "split"] as const).map((mode) =>
    `<div data-diff-view="${mode}"${layout === mode ? "" : " hidden"}>
      ${html(parsed, {
        colorScheme: "auto", drawFileList: false, outputFormat: mode === "split" ? "side-by-side" : "line-by-line",
      }).replace(/ id="d2h-[^"]*"/g, "")}
    </div>`).join("");
  return `<div data-diff>
    <div class="toolbar"><label data-enhance hidden>Layout <select data-diff-layout>
      <option value="unified"${layout === "unified" ? " selected" : ""}>Unified</option>
      <option value="split"${layout === "split" ? " selected" : ""}>Split</option>
    </select></label><a href="${escape(assetUrl)}" download>Download patch</a></div>
    <div class="patch-view" tabindex="0" role="region" aria-label="Patch">${views}</div>
  </div>`;
}

export function treeMarkup(nodes: TreeNode[]): string {
  return `<ul class="file-tree">${nodes.map(({ name, kind, children }) => {
    const label = escape(name) + (kind === "directory" ? "/" : kind === "link" ? " ↗" : "");
    return children?.length
      ? `<li data-entry="${escape(name)}"><details><summary>${label}</summary>${treeMarkup(children)}</details></li>`
      : `<li data-entry="${escape(name)}"><span>${label}</span></li>`;
  }).join("")}</ul>`;
}

export function table(headers: string[], rows: (string | number)[][]) {
  return `<div class="table-scroll" tabindex="0"><table><thead><tr>${headers.map((heading) =>
    `<th scope="col">${escape(heading)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((row) => `<tr>${row.map((value, index) => index === 0
      ? `<th scope="row">${escape(value)}</th>` : `<td>${escape(value)}</td>`).join("")}</tr>`).join("")}</tbody>
  </table></div>`;
}
