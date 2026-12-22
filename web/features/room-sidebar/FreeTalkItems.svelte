<script lang="ts">
  import type { Epic } from "../../../shared/room";
  import { FREE_TALK_MINUTES } from "../../../shared/freeTalk";
  import { chatTime } from "../chat/time";
  import type { RoomMutations } from "./session";
  import DropdownMenuItem from "../../lib/studio/DropdownMenuItem.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { freeTalkClock, freeTalkUntil } from "./freeTalk";
  /**
   * "Discussão livre" (shared/freeTalk.ts, Gui msg 4851): the menu items that turn it on for 15, 30 or 60 minutes, or
   * end it. In the desktop status pill's menu (EpicActions) and the phone thread's ⋮ (RoomHeader). Menus are only a
   * person's, so only a person turns it on.
   */
  let {
    epic,
    owner,
    t,
    via,
  }: {
    epic: Pick<Epic, "id" | "free_until">;
    owner: RoomMutations;
    t: (text: string, vars?: Record<string, string | number>) => string;
    via: "menu" | "header";
  } = $props();
  const until = $derived(freeTalkUntil(epic, $freeTalkClock));
</script>

{#if until}<DropdownMenuItem
    data-free-talk-end
    onSelect={() => void owner.free(epic.id, 0, via)}
    ><Icon icon="stop-square" />{t("Encerrar (livre até {time})", {
      time: chatTime(navigator.language, until),
    })}</DropdownMenuItem
  >{:else}{#each FREE_TALK_MINUTES as minutes (minutes)}<DropdownMenuItem
      data-free-talk-start={minutes}
      onSelect={() => void owner.free(epic.id, minutes, via)}
      ><Icon icon="message-dots-square" />{t("{n} min", {
        n: minutes,
      })}</DropdownMenuItem
    >{/each}{/if}
