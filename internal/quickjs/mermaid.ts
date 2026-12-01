import "./browser-shims.ts";
import { renderMermaid } from "../../packages/renderer/mermaid.ts";

Object.assign(globalThis, { render: renderMermaid });
