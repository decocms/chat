<script lang="ts">
  import type { CardNodeProps } from "./types";

  /** A paragraph: plain, bold, muted or code. */
  let { element }: CardNodeProps<"Text"> = $props();
</script>

<p
  class={[
    "m-0 whitespace-pre-wrap break-words font-sans leading-6",
    element.props.style === "bold" && "font-semibold",
    element.props.style === "muted" && "text-muted-foreground",
    element.props.style === "code" &&
      "rounded-control bg-muted p-2 font-mono text-xs",
  ]}
>
  {element.props.content}
</p>
