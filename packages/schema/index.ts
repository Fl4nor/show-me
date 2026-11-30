import * as z from "zod";

const label = z.string().trim().min(1);
const localPath = z.string().min(1).refine(
  (value) => !value.includes("\0") && !/^[a-z][a-z\d+.-]*:\/\//i.test(value),
  "Expected a local filesystem path",
);
const title = label.optional();
const media = {
  title,
  before: localPath.optional(),
  after: localPath.optional(),
  beforeNote: label.optional(),
  afterNote: label.optional(),
  beforeCapturedAt: z.iso.datetime({ offset: true }).optional(),
  afterCapturedAt: z.iso.datetime({ offset: true }).optional(),
};
const depth = z.number().int().min(1).max(10).default(3);

export const sections = {
  article: z.strictObject({ type: z.literal("article"), title, paragraphs: z.array(label).min(1) }),
  "image-compare": z.strictObject({ type: z.literal("image-compare"), ...media }),
  "video-compare": z.strictObject({ type: z.literal("video-compare"), ...media }),
  "audio-compare": z.strictObject({ type: z.literal("audio-compare"), ...media }),
  "git-diff": z.strictObject({
    type: z.literal("git-diff"), title, base: label.default("HEAD"),
    layout: z.enum(["unified", "split"]).default("unified"),
  }),
  "file-tree": z.strictObject({ type: z.literal("file-tree"), title, path: localPath.default("."), depth }),
  worktrees: z.strictObject({ type: z.literal("worktrees"), title }),
  metrics: z.strictObject({
    type: z.literal("metrics"), title,
    items: z.array(z.strictObject({ name: label, before: z.number(), after: z.number(), unit: label.optional() })).min(1),
  }),
  "test-results": z.strictObject({
    type: z.literal("test-results"), title,
    items: z.array(z.strictObject({ name: label, status: z.enum(["passed", "failed", "skipped"]), detail: label.optional() })).min(1),
  }),
};
export type SectionType = keyof typeof sections;
export const sectionHelp = {
  article: "Explain the outcome in short plain-text paragraphs.",
  "image-compare": "Compare PNG, JPEG, GIF, WebP, or AVIF captures. Supply at least one side.",
  "video-compare": "Compare browser-playable MP4, WebM, or Ogg video. Supply at least one side.",
  "audio-compare": "Compare browser-playable MP3, WAV, Ogg, M4A, or FLAC audio. Supply at least one side.",
  "git-diff": "Show tracked changes against a Git revision in the working directory.",
  "file-tree": "Browse a local directory. Paths resolve beside the manifest and depth defaults to 3.",
  worktrees: "List Git worktrees with their branches, commits, and change counts.",
  metrics: "Show measurements and their signed deltas. Use the same unit on both sides.",
  "test-results": "Record verification results from checks you already ran.",
} satisfies Record<SectionType, string>;

const { article, ...otherSections } = sections;
export const manifestSchema = z.strictObject({
  title: label,
  summary: label.optional(),
  sections: z.array(z.discriminatedUnion("type", [article, ...Object.values(otherSections)])).min(1),
});
export type Manifest = z.infer<typeof manifestSchema>;
export type Section = Manifest["sections"][number];

export function parseManifest(value: unknown): Manifest {
  const result = manifestSchema.safeParse(value);
  if (!result.success) {
    throw new Error(result.error.issues.map(({ path, message }) =>
      `${path.join(".") || "manifest"}: ${message}`).join("\n"));
  }

  for (const [index, section] of result.data.sections.entries()) {
    if ("before" in section && !section.before && !section.after) {
      throw new Error(`sections.${index}: supply at least one media file`);
    }
  }
  return result.data;
}
