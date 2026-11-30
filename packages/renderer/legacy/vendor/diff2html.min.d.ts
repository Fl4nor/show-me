export function parse(patch: string): unknown[];
export function html(
  files: unknown[],
  options: { colorScheme: "auto"; drawFileList: boolean; outputFormat: "side-by-side" | "line-by-line" },
): string;
