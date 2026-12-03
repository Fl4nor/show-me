(() => {
  function preference(key, value) {
    try {
      if (value === undefined) return localStorage.getItem("showme:" + key);
      localStorage.setItem("showme:" + key, value);
    } catch {
      // Some browsers disable storage for local files.
    }
  }

  const theme = document.querySelector("[data-theme-picker]");
  if (theme) {
    theme.value = preference("theme") ?? "system";
    function applyTheme() {
      const system = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
      const chosen = theme.value === "system" ? system : theme.value;
      document.documentElement.dataset.theme = chosen;
      for (const diff of document.querySelectorAll(".d2h-wrapper")) {
        diff.classList.remove("d2h-auto-color-scheme", "d2h-dark-color-scheme", "d2h-light-color-scheme");
        diff.classList.add("d2h-" + chosen + "-color-scheme");
      }
    }
    applyTheme();
    theme.addEventListener("change", () => {
      applyTheme();
      preference("theme", theme.value);
    });
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
  }

  for (const panel of document.querySelectorAll("[data-preference]")) {
    const key = panel.dataset.preference;
    const saved = preference(key);
    panel.open = saved === null || saved === undefined ? !matchMedia("(max-width: 48rem)").matches : saved === "true";
    panel.addEventListener("toggle", () => preference(key, String(panel.open)));
  }
  for (const control of document.querySelectorAll("[data-enhance]")) control.hidden = false;

  function chartElement(tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function researchBars(rows) {
    if (rows.length < 3 || rows.length > 12 || rows.some(({ label, value }) => !label.trim() || value === null) ||
        new Set(rows.map(({ label }) => label)).size !== rows.length) return;
    const low = Math.min(0, ...rows.map(({ value }) => value));
    const high = Math.max(0, ...rows.map(({ value }) => value));
    const scale = Math.max(Math.abs(low), high);
    if (!scale) return;
    const position = (value) => 100 * (value / scale - low / scale) / (high / scale - low / scale);
    const zero = position(0);
    const chart = chartElement("ul", "", "research-bars");
    for (const { label, value } of rows.sort((a, b) => b.value - a.value)) {
      const end = position(value);
      const row = chartElement("li");
      const track = chartElement("span", "", "research-bar-track");
      track.style.setProperty("--zero", `${zero}%`);
      const bar = chartElement("span");
      bar.style.left = `${Math.min(zero, end)}%`;
      bar.style.width = `${Math.abs(end - zero)}%`;
      track.append(bar);
      row.append(chartElement("span", label), track, chartElement("span", String(value)));
      chart.append(row);
    }
    return chart;
  }

  function researchTrend(rows) {
    const points = rows.map(({ label, value }) => {
      const date = /^\d{4}-\d{2}-\d{2}$/.test(label) ? Date.parse(label + "T00:00:00Z") : NaN;
      return { label, value, date: Number.isFinite(date) && new Date(date).toISOString().slice(0, 10) === label ? date : NaN };
    }).sort((a, b) => a.date - b.date);
    if (points.some(({ date }, i) => !Number.isFinite(date) || date === points[i - 1]?.date)) return;
    const values = points.filter(({ value }) => value !== null);
    if (values.length < 3) return;
    let low = values[0].value;
    let high = low;
    for (const { value } of values) {
      low = Math.min(low, value);
      high = Math.max(high, value);
    }

    function svg(tag, attributes) {
      const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
      return element;
    }
    const plot = svg("svg", { viewBox: "0 0 640 200", class: "research-trend-plot" });
    const first = points[0];
    const last = points.at(-1);
    const scale = Math.max(Math.abs(low), Math.abs(high)) || 1;
    const span = high / scale - low / scale;
    const y = (value) => span ? 8 + 184 * (high / scale - value / scale) / span : 100;
    for (const bound of span ? [low, high] : [low]) {
      plot.append(svg("line", { x1: 8, x2: 632, y1: y(bound), y2: y(bound), class: "research-trend-grid" }));
    }
    const dots = [];
    const path = [];
    let connected = false;
    for (const { date, value } of points) {
      if (value === null) {
        connected = false;
        continue;
      }
      const x = 8 + 624 * (date - first.date) / (last.date - first.date);
      path.push(`${connected ? "L" : "M"}${x},${y(value)}`);
      dots.push(svg("circle", { cx: x, cy: y(value), r: 3 }));
      connected = true;
    }
    plot.append(svg("path", { d: path.join(" ") }));
    for (const dot of dots) plot.append(dot);

    const chart = chartElement("div", "", "research-trend");
    const bounds = chartElement("div", "", "research-trend-bounds");
    if (span) bounds.append(chartElement("span", String(high)));
    bounds.append(chartElement("span", String(low)));
    const dates = chartElement("div", "", "research-trend-dates");
    dates.append(chartElement("span", first.label), chartElement("span", last.label));
    chart.append(bounds, plot, dates);
    return chart;
  }

  for (const data of document.querySelectorAll('[data-data-intent="compare"], [data-data-intent="trend"]')) {
    const compare = data.dataset.dataIntent === "compare";
    const table = data.querySelector("table");
    const headers = table.tHead.rows[0].cells;
    if (headers.length !== 2 || headers[0].dataset.type !== (compare ? "text" : "date") || headers[1].dataset.type !== "number") continue;
    const rows = Array.from(table.tBodies[0].rows, ({ cells: [label, value] }) => ({
      label: label.hasAttribute("data-unavailable") ? "" : label.textContent,
      value: value.hasAttribute("data-unavailable") ? null : Number(value.textContent),
    }));
    const chart = compare ? researchBars(rows) : researchTrend(rows);
    if (!chart) continue;
    const figure = chartElement("figure", "", "research-chart");
    figure.setAttribute("aria-hidden", "true");
    figure.append(chartElement("figcaption", headers[1].textContent), chart);
    const details = chartElement("details");
    details.append(chartElement("summary", "Exact values"), table.parentElement);
    data.append(figure, details);
  }

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return mins + ":" + String(secs).padStart(2, "0");
  }

  // Unified image / video / audio comparison controls
  for (const comparison of document.querySelectorAll("[data-media-compare]")) {
    const pair = comparison.querySelector(".pair");
    const mode = comparison.querySelector("[data-image-mode]");
    const blend = comparison.querySelector("[data-blend]");
    const blendLabel = comparison.querySelector("[data-blend-label]");
    const handle = comparison.querySelector("[data-swipe-handle]");

    function setBlend(pct) {
      const clamped = Math.max(0, Math.min(100, Number(pct)));
      pair.style.setProperty("--blend", clamped + "%");
      if (blend) blend.value = String(Math.round(clamped));
    }

    if (mode) {
      mode.addEventListener("change", () => {
        pair.dataset.mode = mode.value;
        const usesBlend = mode.value === "swipe" || mode.value === "overlay";
        if (blendLabel) {
          blendLabel.hidden = !usesBlend;
          blendLabel.firstChild.textContent = mode.value === "swipe" ? "Divider " : "Opacity ";
        }
        if (handle) handle.hidden = mode.value !== "swipe";
      });
      blend?.addEventListener("input", () => setBlend(blend.value));
    }

    if (handle) {
      handle.addEventListener("pointerdown", (startEvent) => {
        startEvent.preventDefault();
        handle.setPointerCapture(startEvent.pointerId);
        function move(ev) {
          const rect = pair.getBoundingClientRect();
          if (rect.width > 0) setBlend(((ev.clientX - rect.left) / rect.width) * 100);
        }
        move(startEvent);
        handle.addEventListener("pointermove", move);
        handle.addEventListener("pointerup", () => handle.removeEventListener("pointermove", move), { once: true });
      });
    }

    const zoom = comparison.querySelector("[data-zoom]");
    zoom?.addEventListener("input", () => pair.style.setProperty("--zoom", zoom.value + "%"));

    const fullscreen = comparison.querySelector("[data-fullscreen]");
    if (fullscreen && document.fullscreenEnabled) {
      fullscreen.hidden = false;
      fullscreen.addEventListener("click", async () => {
        try {
          if (document.fullscreenElement === comparison) await document.exitFullscreen();
          else await comparison.requestFullscreen();
        } catch {
          fullscreen.textContent = "Fullscreen unavailable";
        }
      });
      comparison.addEventListener("fullscreenchange", () => {
        fullscreen.textContent = document.fullscreenElement === comparison ? "Exit fullscreen" : "Fullscreen";
      });
    }

    const syncBar = comparison.querySelector("[data-media-sync]");
    if (syncBar) {
      const mediaEls = [...pair.querySelectorAll("video, audio")];
      if (mediaEls.length === 2) {
        const [a, b] = mediaEls;
        const playBtn = syncBar.querySelector("[data-sync-play]");
        const seek = syncBar.querySelector("[data-sync-seek]");
        const timeEl = syncBar.querySelector("[data-sync-time]");
        const rateEl = syncBar.querySelector("[data-sync-rate]");
        const loopEl = syncBar.querySelector("[data-sync-loop]");

        function maxDuration() {
          const d1 = Number.isFinite(a.duration) ? a.duration : 0;
          const d2 = Number.isFinite(b.duration) ? b.duration : 0;
          return Math.max(d1, d2, 0);
        }

        function refreshReadout() {
          const dur = maxDuration();
          const cur = Math.max(a.currentTime || 0, b.currentTime || 0);
          timeEl.textContent = formatTime(cur) + " / " + formatTime(dur);
          if (dur > 0) seek.value = String(Math.round((cur / dur) * 1000));
          playBtn.textContent = a.paused && b.paused ? "Play both" : "Pause both";
        }

        playBtn.addEventListener("click", async () => {
          if (a.paused && b.paused) {
            b.currentTime = a.currentTime;
            await Promise.allSettled([a.play(), b.play()]);
          } else {
            a.pause();
            b.pause();
          }
          refreshReadout();
        });

        seek.addEventListener("input", () => {
          const dur = maxDuration();
          if (dur <= 0) return;
          const target = (Number(seek.value) / 1000) * dur;
          a.currentTime = Math.min(target, Number.isFinite(a.duration) ? a.duration : target);
          b.currentTime = Math.min(target, Number.isFinite(b.duration) ? b.duration : target);
          refreshReadout();
        });

        rateEl.addEventListener("change", () => {
          const rate = Number(rateEl.value);
          a.playbackRate = rate;
          b.playbackRate = rate;
        });

        loopEl.addEventListener("change", () => {
          a.loop = loopEl.checked;
          b.loop = loopEl.checked;
        });

        for (const stepBtn of syncBar.querySelectorAll("[data-sync-step]")) {
          stepBtn.addEventListener("click", () => {
            a.pause();
            b.pause();
            const delta = Number(stepBtn.dataset.syncStep) / 30;
            const next = Math.max(0, (a.currentTime || 0) + delta);
            a.currentTime = next;
            b.currentTime = next;
            refreshReadout();
          });
        }

        a.addEventListener("timeupdate", () => {
          if (!a.paused && !b.paused && Math.abs(a.currentTime - b.currentTime) > 0.15) {
            b.currentTime = a.currentTime;
          }
          refreshReadout();
        });
        a.addEventListener("loadedmetadata", refreshReadout);
        b.addEventListener("loadedmetadata", refreshReadout);
        a.addEventListener("ended", refreshReadout);
        b.addEventListener("ended", refreshReadout);
      }
    }
  }

  // Diagrams (zoom, before/after view switcher, fullscreen)
  for (const wrap of document.querySelectorAll("[data-diagram-wrap]")) {
    const mode = wrap.querySelector("[data-diagram-mode]");
    const pair = wrap.querySelector(".diagram-pair");
    mode?.addEventListener("change", () => {
      if (pair) pair.dataset.view = mode.value;
    });
    const zoom = wrap.querySelector("[data-diagram-zoom]");
    const fit = wrap.querySelector("[data-fit-width]");
    function setFit(enabled) {
      wrap.toggleAttribute("data-diagram-fit", enabled);
      fit?.setAttribute("aria-pressed", String(enabled));
    }
    fit?.addEventListener("click", () => setFit(!wrap.hasAttribute("data-diagram-fit")));
    zoom?.addEventListener("input", () => {
      setFit(false);
      wrap.style.setProperty("--diagram-zoom", zoom.value + "%");
    });
    const fullscreen = wrap.querySelector("[data-fullscreen]");
    if (fullscreen && document.fullscreenEnabled) {
      fullscreen.hidden = false;
      fullscreen.addEventListener("click", async () => {
        try {
          if (document.fullscreenElement === wrap) await document.exitFullscreen();
          else await wrap.requestFullscreen();
        } catch {
          fullscreen.textContent = "Fullscreen unavailable";
        }
      });
      wrap.addEventListener("fullscreenchange", () => {
        fullscreen.textContent = document.fullscreenElement === wrap ? "Exit fullscreen" : "Fullscreen";
      });
    }
  }

  // Per-file layout switching
  for (const diff of document.querySelectorAll("[data-diff]")) {
    diff.querySelector("[data-diff-layout]")?.addEventListener("change", (event) => {
      for (const view of diff.querySelectorAll("[data-diff-view]")) {
        view.hidden = view.dataset.diffView !== event.target.value;
      }
    });
  }

  // Changed-file tree filter, expand/collapse all, global layout toggle
  for (const section of document.querySelectorAll("[data-diff-section]")) {
    const filterInput = section.querySelector("[data-diff-filter]");
    const statusSelect = section.querySelector("[data-diff-status-filter]");
    const globalLayout = section.querySelector("[data-diff-global-layout]");
    const expandBtn = section.querySelector("[data-diff-expand-all]");
    const collapseBtn = section.querySelector("[data-diff-collapse-all]");
    const empty = section.querySelector("[data-diff-empty]");

    function applyDiffFilter() {
      const query = (filterInput?.value ?? "").trim().toLowerCase();
      const status = statusSelect?.value ?? "";
      let visibleFiles = 0;

      for (const fileItem of section.querySelectorAll(".tree-file")) {
        const matchText = !query || (fileItem.dataset.search ?? "").includes(query);
        const matchStatus = !status || fileItem.dataset.status === status;
        const show = matchText && matchStatus;
        fileItem.hidden = !show;
        if (show) visibleFiles++;
      }
      const folders = [...section.querySelectorAll(".tree-folder")].reverse();
      for (const folder of folders) {
        const hasVisible = folder.querySelector(".tree-file:not([hidden])") !== null;
        folder.hidden = !hasVisible;
        if (hasVisible && (query || status)) {
          const det = folder.firstElementChild;
          if (det) det.open = true;
        }
      }
      if (empty) empty.hidden = visibleFiles > 0;
    }

    filterInput?.addEventListener("input", applyDiffFilter);
    statusSelect?.addEventListener("change", applyDiffFilter);
    expandBtn?.addEventListener("click", () => {
      for (const d of section.querySelectorAll(".changed-file")) d.open = true;
    });
    collapseBtn?.addEventListener("click", () => {
      for (const d of section.querySelectorAll(".changed-file")) d.open = false;
    });
    globalLayout?.addEventListener("change", () => {
      const val = globalLayout.value;
      for (const sel of section.querySelectorAll("[data-diff-layout]")) sel.value = val;
      for (const view of section.querySelectorAll("[data-diff-view]")) {
        view.hidden = view.dataset.diffView !== val;
      }
    });
  }

  // Directory browser tree filter
  for (const tree of document.querySelectorAll("[data-tree]")) {
    const input = tree.querySelector("input");
    const empty = tree.querySelector("[role=status]");
    const root = tree.querySelector("ul");
    const expanded = new Set();
    let filtering = false;

    function filter(list, query, parent = "") {
      let anyMatch = false;
      for (const entry of list.children) {
        const path = parent + entry.dataset.entry;
        const folder = entry.firstElementChild;
        const sublist = folder.querySelector("ul");
        const match = path.toLowerCase().includes(query);
        const descendant = sublist && filter(sublist, query, path + "/");
        entry.hidden = !match && !descendant;
        if (sublist) folder.open = !!query && !!descendant || !query && expanded.has(folder);
        anyMatch ||= !entry.hidden;
      }
      return anyMatch;
    }

    input.addEventListener("input", () => {
      const query = input.value.trim().toLowerCase();
      if (!filtering && query) {
        expanded.clear();
        for (const folder of root.querySelectorAll("details[open]")) expanded.add(folder);
      }
      if (filtering || query) empty.hidden = filter(root, query);
      filtering = Boolean(query);
    });
  }

  // Session Hub filter
  const hubFilter = document.querySelector("[data-hub-filter]");
  const hubVerdict = document.querySelector("[data-hub-verdict]");
  if (hubFilter || hubVerdict) {
    function filterHub() {
      const q = (hubFilter?.value ?? "").trim().toLowerCase();
      const v = hubVerdict?.value ?? "";
      for (const row of document.querySelectorAll("[data-hub-row]")) {
        const okText = !q || (row.dataset.search ?? "").includes(q);
        const okVerdict = !v || row.dataset.verdict === v;
        row.hidden = !(okText && okVerdict);
      }
    }
    hubFilter?.addEventListener("input", filterHub);
    hubVerdict?.addEventListener("change", filterHub);
  }

  if (document.body.hasAttribute("data-native-viewer")) {
    document.addEventListener("click", async (event) => {
      const link = event.target.closest("a[data-source]");
      if (!link || !event.isTrusted) return;
      event.preventDefault();
      try {
        const response = await fetch("open", { method: "POST", body: link.getAttribute("href") });
        if (!response.ok) alert(await response.text());
      } catch {
        alert("The local report viewer is unavailable.");
      }
    });
  }

  function openEvidence() {
    const [anchor, hunk] = location.hash.slice(1).split("-hunk-");
    const target = document.getElementById(anchor);
    const section = target?.closest(".report-content > section");
    for (const link of document.querySelectorAll(".contents nav a")) {
      if (link.hash === `#${section?.id}` || (target && link.hash === `#${target.id}`)) {
        link.setAttribute("aria-current", "location");
      } else {
        link.removeAttribute("aria-current");
      }
    }
    if (!target) return;
    const diffSection = target.closest("[data-diff-section]");
    if (diffSection) {
      if (target.closest("[data-diff-entry][hidden]")) {
        const status = diffSection.querySelector("[data-diff-status-filter]");
        const search = diffSection.querySelector("[data-diff-filter]");
        status.value = "";
        search.value = "";
        search.dispatchEvent(new Event("input"));
      }
      if (target.classList.contains("changed-file")) target.open = true;
      for (let parent = target.parentElement; parent !== diffSection; parent = parent.parentElement) {
        if (parent.tagName === "DETAILS") parent.open = true;
      }
      const view = target.querySelector("[data-diff-view]:not([hidden]) tbody");
      const headers = view?.querySelectorAll('td[class="d2h-info"]');
      (headers?.[Number(hunk) - 1] ?? target).scrollIntoView();
    }
    if (target.parentElement?.classList.contains("checks")) {
      const details = target.querySelector("details");
      if (details) details.open = true;
    }
  }
  document.addEventListener("click", (event) => {
    const fragment = event.target.closest('a[href^="#"]');
    if (fragment && fragment.hash === location.hash) openEvidence();
  });
  addEventListener("hashchange", openEvidence);
  openEvidence();
})();
