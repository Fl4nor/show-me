import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { checked, checksFixture, fixture, standard, temp } from "./fixtures.ts";

const cli = resolve(process.argv[2] ?? "dist/showme");
const chrome = process.env.SHOWME_CHROME || Bun.which("google-chrome") || Bun.which("chromium");
assert.ok(chrome, "Set SHOWME_CHROME to a Chromium executable");
const cwd = temp();
let browser: ReturnType<typeof Bun.spawn> | undefined;
let socket: WebSocket | undefined;
try {
  fixture(cwd);
  writeFileSync(join(cwd, ".showme", "checks.json"), JSON.stringify(checksFixture));
  const wideDiagram = "flowchart LR\n " + Array.from({ length: 10 }, (_, i) => `N${i}[Pipeline step ${i + 1}]`).join(" --> ");
  writeFileSync(join(cwd, ".showme", "offline.json"), JSON.stringify({
    ...standard,
    sections: [
      ...standard.sections,
      { type: "diagram-compare", before: { code: wideDiagram }, after: { code: "flowchart TD\n A --> C" } },
    ],
  }));
  const output = checked(cwd, [cli, "render", ".showme/offline.json", "--portable"]);
  const portable = join(cwd, "portable only.html");
  writeFileSync(portable, readFileSync(join(dirname(output), "portable.html")));
  rmSync(join(cwd, ".showme"), { recursive: true });

  const profile = join(cwd, "chrome");
  const log = join(cwd, "chromium.log");
  browser = Bun.spawn([chrome, "--headless", "--no-first-run", "--disable-background-networking", "--disable-dev-shm-usage", "--no-proxy-server",
    "--user-data-dir=" + profile, "--remote-debugging-port=0", "about:blank"], {
    cwd, stdout: "ignore", stderr: Bun.file(log),
  });
  const portFile = join(profile, "DevToolsActivePort");
  for (let i = 0; i < 600 && !existsSync(portFile) && browser.exitCode === null; i++) await Bun.sleep(50);
  if (!existsSync(portFile)) {
    const details = existsSync(log) ? readFileSync(log, "utf8") : "";
    throw Error("Chromium did not start\n" + details);
  }
  const [port, path] = readFileSync(portFile, "utf8").trim().split("\n");
  socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  const ws = socket;
  await new Promise<void>((ready, fail) => {
    ws.addEventListener("open", () => ready(), { once: true });
    ws.addEventListener("error", fail, { once: true });
  });
  let id = 0;
  let sessionId: string | undefined;
  const calls = new Map<number, (reply: any) => void>();
  const external = new Set<string>();
  const blocked = new Set<string>();
  let loaded: () => void;
  ws.addEventListener("message", ({ data }) => {
    const message = JSON.parse(String(data));
    if (message.id) calls.get(message.id)?.(message);
    if (message.method === "Page.loadEventFired") loaded?.();
    if (message.method === "Network.requestWillBeSent" && /^https?:/.test(message.params.request.url)) {
      external.add(message.params.requestId);
    }
    if (message.method === "Network.loadingFailed" && message.params.blockedReason === "csp") {
      blocked.add(message.params.requestId);
    }
  });
  function send(method: string, params = {}) {
    const call = ++id;
    return new Promise<any>((done, fail) => {
      const timeout = setTimeout(() => fail(new Error("Chromium timeout: " + method)), 10_000);
      calls.set(call, (reply) => {
        clearTimeout(timeout);
        calls.delete(call);
        if (reply.error) fail(Error(JSON.stringify(reply.error)));
        else done(reply.result);
      });
      ws.send(JSON.stringify({ id: call, method, params, sessionId }));
    });
  }
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  ({ sessionId } = await send("Target.attachToTarget", { targetId, flatten: true }));
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send("Network.enable");
  await send("Network.emulateNetworkConditions", {
    offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0,
  });
  const load = new Promise<void>((done, fail) => {
    const timeout = setTimeout(() => fail(Error("Report load timed out")), 10_000);
    loaded = () => {
      clearTimeout(timeout);
      done();
    };
  });
  await send("Page.navigate", { url: pathToFileURL(portable).href });
  await load;

  const verify = async () => {
    const find = (selector: string) => document.querySelector(selector) as HTMLElement;
    const expect = (condition: unknown, name: string) => { if (!condition) throw Error(name); };
    const set = (selector: string, value: string, event = "change") => {
      const element = find(selector) as HTMLInputElement;
      expect(!element.hidden, selector + " is disabled");
      element.value = value;
      element.dispatchEvent(new Event(event, { bubbles: true }));
    };
    expect(!navigator.onLine, "browser should be offline");
    expect(!find("[data-theme-picker]").closest("label")!.hidden, "CSP permits the report script");
    expect((find(".media-compare img") as HTMLImageElement).naturalWidth > 0, "portable image decodes");
    const mainWidth = () => find("#report").clientWidth;
    const contents = find(".sections > details") as HTMLDetailsElement;
    const context = find(".context > details") as HTMLDetailsElement;
    const expandedWidth = mainWidth();
    find(".sections summary").click();
    const withContentsCollapsed = mainWidth();
    expect(!contents.open && withContentsCollapsed > expandedWidth, "collapsing Contents frees space");
    find(".context summary").click();
    expect(!context.open && mainWidth() > withContentsCollapsed, "collapsing Report details independently frees space");
    find(".sections summary").click();
    find(".context summary").click();
    expect(contents.open && context.open && mainWidth() === expandedWidth, "both panels reopen");

    const canvas = find(".diagram-canvas");
    const svg = canvas.querySelector("svg")!;
    const node = svg.querySelector(".node rect")!;
    const lightFill = getComputedStyle(node).fill;
    expect(canvas.scrollWidth > canvas.clientWidth, "wide Mermaid diagram scrolls at native size");
    expect(Math.abs(svg.getBoundingClientRect().width - Number(svg.getAttribute("width"))) < 1, "default zoom preserves SVG width");
    set("[data-theme-picker]", "dark");
    expect(document.documentElement.dataset.theme === "dark", "theme picker");
    expect(getComputedStyle(node).fill !== lightFill && getComputedStyle(node).stroke !== "none", "diagram palette follows the report theme");
    const fit = find("[data-fit-width]");
    fit.click();
    expect(fit.getAttribute("aria-pressed") === "true" && canvas.scrollWidth === canvas.clientWidth, "fit width displays the full graph");
    set("[data-diagram-zoom]", "150", "input");
    expect(fit.getAttribute("aria-pressed") === "false" && svg.getBoundingClientRect().width > Number(svg.getAttribute("width")), "zoom restores manual sizing");
    set('[data-kind="image"] [data-image-mode]', "overlay");
    expect(find('[data-kind="image"] .pair').dataset.mode === "overlay", "image overlay");
    set("[data-diagram-mode]", "before");
    expect(find(".diagram-pair").dataset.view === "before", "diagram comparison");
    const diagram = find("[data-diagram-wrap]");
    const fullscreen = find("[data-diagram-wrap] [data-fullscreen]");
    const toggleFullscreen = async () => {
      const changed = new Promise((done) => diagram.addEventListener("fullscreenchange", done, { once: true }));
      fullscreen.click();
      await changed;
    };
    const zoomedWidth = svg.getBoundingClientRect().width;
    await toggleFullscreen();
    expect(document.fullscreenElement === diagram && fullscreen.textContent === "Exit fullscreen", "diagram enters fullscreen");
    expect(getComputedStyle(fullscreen.parentElement!).position === "sticky", "fullscreen controls stay visible");
    expect(svg.getBoundingClientRect().width === zoomedWidth, "fullscreen preserves the selected zoom");
    await toggleFullscreen();
    expect(!document.fullscreenElement && fullscreen.textContent === "Fullscreen", "diagram exits fullscreen");
    set("[data-diff-global-layout]", "unified");
    expect(!find('[data-diff-view="unified"]').hidden && find('[data-diff-view="split"]').hidden, "diff layout");
    set("[data-diff-filter]", "no matching file", "input");
    expect(!find("[data-diff-empty]").hidden, "diff search");
    set("[data-tree] input", "no matching file", "input");
    expect(!find('[data-tree] [role="status"]').hidden, "file tree search");
    return "OK";
  };
  const evaluated = await send("Runtime.evaluate", {
    expression: `(${verify.toString()})()`, returnByValue: true, awaitPromise: true, userGesture: true,
  });
  assert.equal(evaluated.result.value, "OK", JSON.stringify(evaluated.exceptionDetails));
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 900, deviceScaleFactor: 1, mobile: false });
  const mobile = await send("Runtime.evaluate", {
    expression: `[...document.querySelectorAll("aside > details")].every((panel) => {
      panel.open = false;
      return getComputedStyle(panel.firstElementChild).writingMode === "horizontal-tb";
    }) && document.documentElement.scrollWidth === document.documentElement.clientWidth`,
    returnByValue: true,
  });
  assert.equal(mobile.result.value, true, "collapsed mobile panels stay horizontal without overflow");
  assert.ok([...external].every((id) => blocked.has(id)), "CSP blocks every external request");
  console.log("Portable report and controls passed in offline Chromium");
} finally {
  socket?.close();
  browser?.kill();
  if (browser) await browser.exited;
  rmSync(cwd, { force: true, recursive: true });
}
