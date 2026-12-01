import { html, parse } from "./vendor/diff2html.min.js";

export function renderDiff(patch: string) {
  const parsed = parse(patch);
  return parsed.length ? (["line-by-line", "side-by-side"] as const).map((outputFormat) =>
    html(parsed, { colorScheme: "auto", drawFileList: false, outputFormat })
      .replace(/ id="d2h-[^"]*"/g, "")) : [];
}
