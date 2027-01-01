import { HTML_NS } from "./allowlist";
import type { SafeAttributes } from "./types";

/** Elements that never have children. */
export const VOID_TAGS = new Set([
  "img",
  "area",
  "br",
  "col",
  "hr",
  "source",
  "track",
  "wbr",
]);
/** The classes of an element of the text. */
export function elementClass(
  tag: string,
  namespace: string,
  attrs: SafeAttributes,
) {
  if (namespace !== HTML_NS) return tag === "svg" ? "max-w-full" : "";
  if (/^h[1-6]$/.test(tag))
    return [
      "my-3 font-sans font-semibold tracking-normal [font-variation-settings:normal] [font-feature-settings:normal]",
      tag === "h1"
        ? "text-xl leading-7"
        : tag === "h2"
          ? "text-lg leading-6"
          : "text-base leading-6",
    ];
  if (tag === "img")
    return "my-3 max-h-[80vh] max-w-full rounded-control object-contain";
  if (tag === "p") return "my-2 font-sans tracking-normal leading-6";
  if (tag === "pre")
    // The space at the right is for the copy button (CodeBlock.svelte), which sits on the first line.
    return "max-w-full overflow-x-auto whitespace-pre rounded-control bg-muted p-3 pr-11 font-mono text-xs leading-5 focus-visible:outline-2 focus-visible:outline-ring";
  // Inline code has a background, as in Slack and Discord: a monospace font alone is hard to see. In a code block the
  // `pre` already has the background.
  if (tag === "code" || tag === "kbd" || tag === "samp")
    return "rounded-sm bg-muted px-1 py-0.5 font-mono text-xs in-[pre]:rounded-none in-[pre]:bg-transparent in-[pre]:p-0";
  if (tag === "blockquote")
    return "my-3 border-l-2 border-border pl-3 text-muted-foreground";
  if (tag === "ul") return "my-2 list-disc space-y-1 pl-5";
  if (tag === "ol") return "my-2 list-decimal space-y-1 pl-5";
  if (tag === "table") return "my-3 w-full border-collapse font-sans text-sm";
  if (tag === "td" || tag === "th")
    return [
      "border border-border px-3 py-2 align-top",
      attrs.align === "center"
        ? "text-center"
        : attrs.align === "right"
          ? "text-right"
          : "text-left",
      tag === "th" ? "font-semibold" : "",
    ];
  if (tag === "details") return "my-2 rounded-control border border-border p-3";
  if (tag === "summary")
    return "cursor-pointer rounded-control font-medium focus-visible:outline-2 focus-visible:outline-ring";
  if (tag === "hr") return "my-4 border-border";
  if (tag === "strong" || tag === "b") return "font-bold";
  // A link is blue with no underline, so an underline is the text's color.
  if (tag === "u") return "underline decoration-1 underline-offset-2";
  if (tag === "small") return "text-xs";
  if (tag === "audio" || tag === "video") return "max-w-full";
  return "";
}
