const fs = require('node:fs');
const path = require('node:path');
const { html, parse } = require('./vendor/diff2html.min.js');

const [manifest, output] = process.argv.slice(2);
if (!manifest || !output) {
  console.error('Usage: node render-report.cjs report.json /output/index.html');
  process.exit(2);
}

const config = JSON.parse(fs.readFileSync(manifest, 'utf8'));
const outDir = path.dirname(path.resolve(output));
const manifestDir = path.dirname(path.resolve(manifest));
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function localFile(file) {
  if (typeof file !== 'string' || file.split('/').some((part) =>
    !/^[a-z0-9][a-z0-9._-]*$/i.test(part))) throw new Error('Expected a relative artifact path: ' + file);
  return file;
}

function pairedMedia({ kind, before, after }, id) {
  if (!['image', 'video', 'audio'].includes(kind)) throw new Error('Unknown media type: ' + kind);
  function panel(side, label) {
    const desc = escape(side.description);
    if (!side.src) return `<figure><figcaption><strong>${label}</strong><p>${desc}</p></figcaption></figure>`;
    const src = localFile(side.src);
    const note = id + '-' + label.toLowerCase();
    const media = kind === 'image'
      ? `<img src="${src}" alt="${desc}" loading="lazy">`
      : `<${kind} controls preload="metadata" src="${src}" aria-describedby="${note}"${kind === 'video'
        ? ' playsinline' + (side.poster ? ' poster="' + localFile(side.poster) + '"' : '') : ''}></${kind}>`;
    return `<figure><figcaption><strong>${label}</strong> · <a href="${src}" download>Download</a>
      <p id="${note}">${desc}</p></figcaption>${media}</figure>`;
  }
  return `<div class="pair">${panel(before, 'Before')}${panel(after, 'After')}</div>`;
}

function content(section) {
  return section.blocks.map((block, index) => {
    if (block.type === 'text') return `<p>${escape(block.text)}</p>`;
    if (block.type === 'heading') return `<h3>${escape(block.text)}</h3>`;
    if (block.type === 'pair') return pairedMedia(block, `${section.id}-${index}`);
    if (block.type === 'html') return fs.readFileSync(path.resolve(manifestDir, localFile(block.file)), 'utf8');
    throw new Error('Unknown report block: ' + block.type);
  }).join('\n');
}

function fileTree(files) {
  const root = { folders: new Map(), files: [] };
  for (const file of files) {
    const parts = file.path.split('/');
    const name = parts.pop();
    let parent = root;
    for (const part of parts) {
      if (!parent.folders.has(part)) parent.folders.set(part, { folders: new Map(), files: [] });
      parent = parent.folders.get(part);
    }
    parent.files.push({ ...file, name });
  }
  function renderFile(file) {
    const status = [file.status, file.additions == null ? '' : `+${file.additions} / −${file.deletions ?? 0}`]
      .filter(Boolean).join(' · ');
    const patches = file.patches.map(({ label, src, layout }) => {
      const safe = localFile(src);
      const patch = fs.readFileSync(path.join(outDir, safe), 'utf8');
      const parsed = parse(patch);
      const rendered = parsed.length ? html(parsed, { colorScheme: 'dark', drawFileList: false,
        outputFormat: layout === 'split' ? 'side-by-side' : 'line-by-line' })
        : `<pre>${escape(patch)}</pre>`;
      return `<p>${escape(label)} · <a href="${safe}" download>Download patch</a></p>
        <div class="patch-view" tabindex="0" role="region" aria-label="${escape(label + ' for ' + file.path)}">${rendered}</div>`;
    }).join('\n');
    return `<li class="file"><details><summary>${escape(file.name)}<small>${escape(status)}</small></summary>
      <div><p>${escape(file.description)}</p>${patches}</div></details></li>`;
  }
  function entries(node) {
    const folders = [...node.folders].sort(([a], [b]) => a.localeCompare(b)).map(([name, folder]) =>
      `<li><details open><summary>${escape(name)}/</summary><ul>${entries(folder)}</ul></details></li>`);
    const leaves = node.files.sort((a, b) => a.name.localeCompare(b.name)).map(renderFile);
    return [...folders, ...leaves].join('\n');
  }
  return `<ul class="file-tree" aria-label="Changed files">${entries(root)}</ul>`;
}

const sections = config.sections.map((section) => ({ ...section, body: content(section) }));
if (config.changes) {
  const changes = config.changes;
  sections.splice(changes.position ?? sections.length, 0, {
    id: 'changes', title: 'Worktree changes',
    body: `<p>${escape(changes.summary)}</p>${fileTree(changes.files)}`,
  });
}

const bundled = path.join(outDir, 'vendor');
fs.mkdirSync(bundled, { recursive: true });
for (const name of fs.readdirSync(path.join(__dirname, 'vendor'))) {
  const asset = path.join(__dirname, 'vendor', name);
  const target = path.join(bundled, name);
  if (!name.endsWith('.js') && asset !== target) fs.copyFileSync(asset, target);
}
const css = fs.readFileSync(path.join(__dirname, 'report.css'), 'utf8');
const nav = sections.map(({ id, title }) => `<li><a href="#${escape(id)}">${escape(title)}</a></li>`).join('\n');
const page = sections.map(({ id, title, body }) =>
  `<section class="report-section" id="${escape(id)}"><h2>${escape(title)}</h2>\n${body}\n</section>`).join('\n');
fs.writeFileSync(output, `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(config.title)} · Show Me</title>
<link rel="stylesheet" href="vendor/diff2html.min.css">
<style>${css}</style>
</head>
<body>
<a class="skip" href="#report">Skip to report</a>
<header class="site-head"><div class="shell">
  <a class="wordmark" href="#report">show-me</a>
  <span class="meta">${escape(config.project)}</span>
</div></header>
<main id="report" tabindex="-1">
  <div class="hero"><header class="shell intro">
    <p class="meta">${escape(config.comparison)}</p>
    <h1>${escape(config.title)}</h1>
    <p>${escape(config.summary)}</p>
  </header></div>
  <div class="shell layout">
    <nav aria-label="On this page"><div class="meta">On this page</div><ul>${nav}</ul></nav>
    <article class="content">${page}</article>
  </div>
</main>
</body>
</html>
`);
