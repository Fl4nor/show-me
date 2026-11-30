import * as z from "zod";

const label = z.string().trim().min(1);
const localPath = z.string().min(1).refine(
  (value) => !value.includes("\0") && !/^[a-z][a-z\d+.-]*:\/\//i.test(value),
  "Expected a local filesystem path",
);
const title = label.optional();
const media = {
  title,
  area: label.optional(),
  before: localPath.optional(),
  after: localPath.optional(),
  beforeNote: label.optional(),
  afterNote: label.optional(),
  beforeCapturedAt: z.iso.datetime({ offset: true }).optional(),
  afterCapturedAt: z.iso.datetime({ offset: true }).optional(),
};
const depth = z.number().int().min(1).max(10).default(3);

export const diagramKinds = ["architecture", "sequence", "data-flow", "state", "class", "er"] as const;
const diagramKind = z.enum(diagramKinds);
const diagramSource = {
  format: z.enum(["mermaid", "svg"]).default("mermaid"),
  code: z.string().trim().min(1).optional(),
  path: localPath.optional(),
  note: label.optional(),
};
const diagramSideSchema = z.strictObject(diagramSource);

const calloutSchema = z.strictObject({
  kind: z.enum(["impact", "risk", "gap", "decision"]),
  text: label,
});

const fileAnnotationSchema = z.strictObject({
  summary: label.optional(),
  group: label.optional(),
});

export const testItemSchema = z.strictObject({
  name: label,
  status: z.enum(["passed", "failed", "skipped"]),
  detail: label.optional(),
  command: label.optional(),
  exitCode: z.number().int().optional(),
  durationMs: z.number().nonnegative().optional(),
  executedAt: z.iso.datetime({ offset: true }).optional(),
  logFile: localPath.optional(),
  output: z.string().optional(),
  source: z.enum(["collected", "reported"]).default("reported"),
});
export type TestItem = z.infer<typeof testItemSchema>;

export const checkArtifactSchema = z.strictObject({
  version: z.literal(1).default(1),
  checks: z.array(testItemSchema).min(1),
});

export const sessionMetaSchema = z.strictObject({
  agent: label.optional(),
  model: label.optional(),
  task: label.optional(),
  verdict: z.enum(["verified", "partial", "failed", "blocked"]).optional(),
  risks: z.array(label).optional(),
  gaps: z.array(label).optional(),
  durationMs: z.number().nonnegative().optional(),
});
export type SessionMeta = z.infer<typeof sessionMetaSchema>;

export const sections = {
  article: z.strictObject({
    type: z.literal("article"),
    title,
    paragraphs: z.array(label).min(1).optional(),
    bullets: z.array(label).min(1).optional(),
    callouts: z.array(calloutSchema).min(1).optional(),
  }),
  "image-compare": z.strictObject({ type: z.literal("image-compare"), ...media }),
  "video-compare": z.strictObject({ type: z.literal("video-compare"), ...media }),
  "audio-compare": z.strictObject({ type: z.literal("audio-compare"), ...media }),
  diagram: z.strictObject({
    type: z.literal("diagram"),
    title,
    kind: diagramKind.default("architecture"),
    ...diagramSource,
  }),
  "diagram-compare": z.strictObject({
    type: z.literal("diagram-compare"),
    title,
    kind: diagramKind.default("architecture"),
    summary: label.optional(),
    before: diagramSideSchema.optional(),
    after: diagramSideSchema.optional(),
  }),
  "git-diff": z.strictObject({
    type: z.literal("git-diff"),
    title,
    base: label.default("HEAD"),
    layout: z.enum(["unified", "split"]).default("unified"),
    includeUntracked: z.boolean().default(true),
    includeUntrackedPatches: z.boolean().default(false),
    annotations: z.record(z.string().min(1), fileAnnotationSchema).optional(),
  }),
  "file-tree": z.strictObject({ type: z.literal("file-tree"), title, path: localPath.default("."), depth }),
  worktrees: z.strictObject({ type: z.literal("worktrees"), title }),
  metrics: z.strictObject({
    type: z.literal("metrics"),
    title,
    items: z.array(z.strictObject({
      name: label,
      before: z.number(),
      after: z.number(),
      unit: label.optional(),
      better: z.enum(["lower", "higher", "neutral"]).default("neutral"),
      target: z.number().optional(),
    })).min(1),
  }),
  "test-results": z.strictObject({
    type: z.literal("test-results"),
    title,
    checksFile: localPath.optional(),
    items: z.array(testItemSchema).min(1).optional(),
  }),
};
export type SectionType = keyof typeof sections;

export const sectionHelp = {
  article: "Explain the outcome with paragraphs, scannable bullets, and impact/risk/gap callouts.",
  "image-compare": "Compare PNG, JPEG, GIF, WebP, or AVIF captures. Supply at least one side.",
  "video-compare": "Compare browser-playable MP4, WebM, or Ogg video with synced controls. Supply at least one side.",
  "audio-compare": "Compare browser-playable MP3, WAV, Ogg, M4A, or FLAC audio with synced controls. Supply at least one side.",
  diagram: "Render an offline Mermaid or local SVG diagram (architecture, sequence, data-flow, state, class, er).",
  "diagram-compare": "Compare before and after architecture, sequence, or data-flow diagrams side by side.",
  "git-diff": "Show tracked and untracked changes in a hierarchical tree against a Git revision, with optional file annotations.",
  "file-tree": "Browse a local directory. Paths resolve beside the manifest and depth defaults to 3.",
  worktrees: "List Git worktrees with their branches, commits, and change counts.",
  metrics: "Show measurements, signed/percentage deltas, and polarity (better: lower|higher|neutral).",
  "test-results": "Record verification results directly or reference a checks JSON file created by `showme verify`.",
} satisfies Record<SectionType, string>;

const { article, ...otherSections } = sections;
export const manifestSchema = z.strictObject({
  title: label,
  summary: label.optional(),
  template: z.enum(["session", "custom"]).default("session"),
  session: sessionMetaSchema.optional(),
  sections: z.array(z.discriminatedUnion("type", [article, ...Object.values(otherSections)])).min(1),
});
export type Manifest = z.infer<typeof manifestSchema>;
export type Section = Manifest["sections"][number];

function validateDiagramSide(side: z.infer<typeof diagramSideSchema>, prefix: string) {
  if (!side.code && !side.path) {
    throw new Error(`${prefix}: supply either inline code or a local path`);
  }
  if (side.format === "svg" && !side.path && !side.code) {
    throw new Error(`${prefix}: supply an SVG path or inline SVG`);
  }
}

export function parseManifest(value: unknown): Manifest {
  const result = manifestSchema.safeParse(value);
  if (!result.success) {
    throw new Error(result.error.issues.map(({ path, message }) =>
      `${path.join(".") || "manifest"}: ${message}`).join("\n"));
  }

  for (const [index, section] of result.data.sections.entries()) {
    if (section.type === "article") {
      if (!section.paragraphs?.length && !section.bullets?.length && !section.callouts?.length) {
        throw new Error(`sections.${index}: supply paragraphs, bullets, or callouts`);
      }
    } else if (section.type === "image-compare" || section.type === "video-compare" || section.type === "audio-compare") {
      if (!section.before && !section.after) {
        throw new Error(`sections.${index}: supply at least one media file`);
      }
    } else if (section.type === "diagram") {
      validateDiagramSide(section, `sections.${index}`);
    } else if (section.type === "diagram-compare") {
      if (!section.before && !section.after) {
        throw new Error(`sections.${index}: supply at least one diagram side`);
      }
      if (section.before) validateDiagramSide(section.before, `sections.${index}.before`);
      if (section.after) validateDiagramSide(section.after, `sections.${index}.after`);
    } else if (section.type === "test-results") {
      if (!section.items?.length && !section.checksFile) {
        throw new Error(`sections.${index}: supply items or checksFile`);
      }
    }
  }
  return result.data;
}
