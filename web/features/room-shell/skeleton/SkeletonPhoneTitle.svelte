<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { KeptThread } from "../keptThread";
  import SkeletonLine from "./SkeletonLine.svelte";
  import type { RoomSkeletonView } from "./view.svelte";
  /** Match the loaded phone title (RoomHeader). A thread: the room's name on a small line, the thread's title in bold
   *  under it. The thread name and task count arrive with the room. */
  let {
    view,
    kept,
    panel,
  }: {
    view: RoomSkeletonView;
    kept: KeptThread | undefined;
    /** The threads list is in the chat's place. */
    panel: boolean;
  } = $props();
  /** The big line of a room, a conversation or the threads list. */
  const name = () =>
    view.soloMain ? "chat" : panel ? view.t("Threads") : view.title;
</script>

{#if view.phoneThread}<span class="flex min-w-0 flex-1 flex-col items-start"
    ><span
      class="flex h-4 max-w-full min-w-0 items-center text-xs leading-4 font-medium text-muted-foreground"
      >{#if view.solo || view.title}<span class="truncate"
          >{view.solo ? "chat" : view.title}</span
        >{:else}<SkeletonLine
          width="w-20"
          height="h-2.5"
        />{/if}{#if kept?.tasks}<Icon
          icon="chevron-right"
          size={12}
          class="shrink-0 text-subtle-foreground"
        /><span class="min-w-0 shrink-[2] truncate font-normal"
          >{view.t("{done} de {total} tarefas", kept.tasks)}</span
        >{/if}</span
    ><span class="flex h-5 max-w-full min-w-0 items-center"
      >{#if kept?.title}<b class="truncate text-base leading-5 font-semibold"
          >{kept.title}</b
        >{:else}<SkeletonLine width="w-32 max-w-full" />{/if}</span
    ></span
  >{:else}<span class="flex min-w-0 flex-col items-start">
    <span
      class="flex max-w-full min-w-0 items-center gap-1 text-base leading-5 font-semibold"
      >{#if name()}<span
          class={panel && !view.soloMain ? "min-w-0 truncate" : "truncate"}
          >{name()}</span
        >{:else}<span class="flex h-5 min-w-0 items-center"
          ><SkeletonLine width="w-32 max-w-full" /></span
        >{/if}</span
    >
    {#if view.soloMain || panel}<span
        class="max-w-full truncate text-xs leading-4 text-muted-foreground"
        >{view.soloMain
          ? view.t("Seu Inbox · resumo só seu")
          : view.title}</span
      >{:else if view.roomMain}<span class="flex h-4 items-center"
        ><SkeletonLine width="w-24" height="h-2.5" /></span
      >{/if}
  </span>{/if}
