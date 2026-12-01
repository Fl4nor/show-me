// Bun rewrites Browserify's optional loader reference when bundling.
import "./diff-shim.ts";
import { renderDiff } from "../../packages/renderer/diff.ts";

Object.assign(globalThis, { render: (patch: string) => JSON.stringify(renderDiff(patch)) });
