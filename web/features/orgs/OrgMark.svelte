<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import { cn } from "../../lib/studio/utils";
  import type { Org } from "./model";
  /**
   * An org as a light attribute of a room: its logo (else the marble its name draws) and, unless `bare`, its name in
   * muted text. The rail's tooltip, the room's top bar, the new room's picker and your orgs use it.
   */
  let {
    org,
    bare = false,
    class: className,
  }: {
    org: Pick<Org, "name" | "logo">;
    /** Only the logo (the name is in a tooltip or a label beside it). */
    bare?: boolean;
    class?: string;
  } = $props();
</script>

<span
  data-org-mark
  class={cn("inline-flex min-w-0 items-center gap-1.5", className)}
  ><Avatar
    subject={{ kind: "room", title: org.name, picture: org.logo }}
    size="2xs"
    aria-hidden="true"
  />{#if !bare}<span class="min-w-0 truncate">{org.name}</span>{/if}</span
>
