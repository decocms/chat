<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { IconName } from "../../../lib/studio/icons";
  import Heading from "../../../lib/ui/Heading.svelte";
  /** A group of rooms archived for everyone, under its heading: the company's, then yours. */
  let {
    heading,
    icon,
    children,
    ...rest
  }: {
    heading: string;
    icon: IconName;
    children: Snippet;
    "data-archived-org"?: "";
    "data-archived-mine"?: "";
  } = $props();
</script>

<section {...rest} class="space-y-3">
  <Heading
    level={2}
    class="m-0 flex items-center gap-2 text-sm font-normal text-muted-foreground"
    ><Icon {icon} />{heading}</Heading
  >
  {@render children()}
</section>
