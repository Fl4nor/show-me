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

  for (const panel of document.querySelectorAll("[data-preference]")) {
    const key = panel.dataset.preference;
    const saved = preference(key);
    panel.open = saved === null || saved === undefined ? !matchMedia("(max-width: 42rem)").matches : saved === "true";
    panel.firstElementChild.addEventListener("click", () => preference(key, String(!panel.open)));
  }
  for (const control of document.querySelectorAll("[data-enhance]")) control.hidden = false;

  for (const comparison of document.querySelectorAll("[data-image-compare]")) {
    const pair = comparison.querySelector(".pair");
    const mode = comparison.querySelector("[data-image-mode]");
    const blend = comparison.querySelector("[data-blend]");
    const blendLabel = comparison.querySelector("[data-blend-label]");
    if (mode) {
      mode.addEventListener("change", () => {
        pair.dataset.mode = mode.value;
        blendLabel.hidden = !["swipe", "overlay"].includes(mode.value);
        blendLabel.firstChild.textContent = mode.value === "swipe" ? "Divider " : "Opacity ";
      });
      blend.addEventListener("input", () => pair.style.setProperty("--blend", blend.value + "%"));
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
  }

  for (const diff of document.querySelectorAll("[data-diff]")) {
    diff.querySelector("[data-diff-layout]").addEventListener("change", (event) => {
      for (const view of diff.querySelectorAll("[data-diff-view]")) {
        view.hidden = view.dataset.diffView !== event.target.value;
      }
    });
  }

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

  function openChangedFile() {
    const target = document.getElementById(location.hash.slice(1));
    if (target?.classList.contains("changed-file")) target.open = true;
  }
  addEventListener("hashchange", openChangedFile);
  openChangedFile();
})();
