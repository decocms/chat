<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { Translate } from "../../../lib/translate";
  import type { EmojiGroup } from "./list.svelte";
  /** The jump bar over the grid, like Slack's and Discord's: a button for each group. */
  let {
    groups,
    names,
    at,
    t,
    onjump,
  }: {
    groups: readonly EmojiGroup[];
    names: Record<string, string>;
    /** The group at the top of the grid. */
    at: string | undefined;
    t: Translate;
    onjump: (key: string) => void;
  } = $props();
  const jump = (key: string) => () => onjump(key);
</script>

<div
  role="group"
  aria-label={t("Categorias de emoji")}
  data-emoji-jump
  class="flex items-center justify-between"
>
  {#each groups as group (group.key)}{#if group.icon}<IconButton
        label={names[group.key]}
        aria-pressed={at === group.key}
        data-emoji-jump-to={group.key}
        class="text-muted-foreground hover:text-foreground aria-pressed:bg-accent aria-pressed:text-foreground"
        onclick={jump(group.key)}
        ><Icon icon={group.icon} size={16} /></IconButton
      >{/if}{/each}
</div>
