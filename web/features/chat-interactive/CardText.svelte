<script lang="ts">
  import type { CardNodeProps } from "./types";

  /** A paragraph: plain, bold, muted or code. */
  let { element }: CardNodeProps<"Text"> = $props();
  const STYLES: Partial<Record<string, string>> = {
    bold: "font-semibold",
    muted: "text-muted-foreground",
    code: "rounded-control bg-muted p-2 font-mono text-xs",
  };
</script>

<p
  class={[
    "m-0 whitespace-pre-wrap break-words font-sans leading-6",
    STYLES[element.props.style ?? ""],
  ]}
>
  {element.props.content}
</p>
