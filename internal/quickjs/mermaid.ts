import "./browser-shims.ts";
import { renderMermaid } from "../web/mermaid.ts";

Object.assign(globalThis, { render: renderMermaid });
