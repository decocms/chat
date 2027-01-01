<script lang="ts">
  import DropdownMenuItem from "../../../lib/studio/DropdownMenuItem.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { cn } from "../../../lib/studio/cn";
  import { createApplicationCopy } from "../../application/copy";
  import type { RoomTint } from "../../home/api";
  import type { HomeLanguage } from "../../home/copy";
  import { tintDot, tintName } from "../tints";
  import { ITEM } from "./look";
  /** A color that the folder can have; a check on its own. */
  let {
    tint,
    on,
    lang,
    onpick,
  }: {
    tint: RoomTint;
    on: boolean;
    lang: HomeLanguage;
    onpick: (tint: RoomTint) => void;
  } = $props();
  const pick = () => onpick(tint);
  const name = () => createApplicationCopy(lang)(tintName(tint));
</script>

<DropdownMenuItem
  class={ITEM}
  data-folder-tint={tint ?? "none"}
  data-current={on || undefined}
  onSelect={pick}
  ><span class={cn("size-3.5 shrink-0 rounded-full", tintDot(tint))}
  ></span><span class="flex-1">{name()}</span>{#if on}<Icon
      icon="check"
    />{/if}</DropdownMenuItem
>
