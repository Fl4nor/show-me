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
    panel.open = saved === null || saved === undefined ? !matchMedia("(max-width: 42rem)").matches : saved === "true";
    panel.addEventListener("toggle", () => preference(key, String(panel.open)));
  }
  for (const control of document.querySelectorAll("[data-enhance]")) control.hidden = false;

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

  function openChangedFile() {
    const target = document.getElementById(location.hash.slice(1));
    if (target?.classList.contains("changed-file")) target.open = true;
  }
  addEventListener("hashchange", openChangedFile);
  openChangedFile();
})();
