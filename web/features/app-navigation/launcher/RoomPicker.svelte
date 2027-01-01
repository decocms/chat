<script lang="ts">
  import Command from "../../../lib/studio/Command.svelte";
  import CommandEmpty from "../../../lib/studio/CommandEmpty.svelte";
  import CommandInput from "../../../lib/studio/CommandInput.svelte";
  import CommandList from "../../../lib/studio/CommandList.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import Popover from "../../../lib/studio/Popover.svelte";
  import PopoverContent from "../../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../../lib/studio/PopoverTrigger.svelte";
  import { cn } from "../../../lib/studio/cn";
  import type { ChatBridge } from "../../../app/chatTypes";
  import type { RoomChoice } from "./choice.svelte";
  import RoomMark from "./RoomMark.svelte";
  import RoomOptions from "./RoomOptions.svelte";
  /** The room of the new thread, at the header's right: a click lists your rooms, with a search. */
  let {
    choice,
    mod,
    t,
    onpick,
    onclosed,
  }: {
    choice: RoomChoice;
    mod: string;
    t: ChatBridge["t"];
    onpick: (room: string, key: string) => void;
    /** The list closed: the text gets the focus back. */
    onclosed: () => void;
  } = $props();
  const focusText = (event: Event) => {
    event.preventDefault();
    onclosed();
  };
</script>

<Popover bind:open={choice.listOpen}>
  <PopoverTrigger>
    {#snippet child({ props })}<button
        {...props}
        type="button"
        data-new-thread-room={choice.room}
        aria-label={t("Trocar a sala da thread")}
        class={cn(
          "flex h-8 max-w-56 min-w-0 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background py-0 pr-2 pl-1.5 font-sans text-sm font-medium text-foreground shadow-xs transition-shadow hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring",
          choice.listOpen && "ring-2 ring-ring",
          choice.switched && "ring-2 ring-brand-purple",
        )}
        ><RoomMark room={choice.picked} title={choice.title} size="2xs" /><span
          class="truncate">{choice.title}</span
        ><Icon
          icon="chevron-down"
          size={14}
          class="shrink-0 text-muted-foreground"
        /></button
      >{/snippet}
  </PopoverTrigger>
  <PopoverContent
    align="end"
    sideOffset={6}
    data-new-thread-rooms
    class="w-90 max-w-[calc(100vw-16px)] p-0 font-sans"
    onCloseAutoFocus={focusText}
  >
    <Command>
      <CommandInput
        size="sm"
        placeholder={t("Buscar sala…")}
        aria-label={t("Buscar sala…")}
      />
      <CommandList class="max-h-[min(420px,50dvh)]">
        <CommandEmpty>{t("Nenhuma sala com esse nome.")}</CommandEmpty>
        {#if choice.groups.recent.length}<RoomOptions
            heading={t("Recentes")}
            rooms={choice.groups.recent}
            {mod}
            initial={choice.initial}
            picked={choice.room}
            {t}
            {onpick}
          />{/if}{#if choice.groups.others.length}<RoomOptions
            heading={t("Outras salas")}
            rooms={choice.groups.others}
            initial={choice.initial}
            picked={choice.room}
            {t}
            {onpick}
          />{/if}
      </CommandList>
    </Command>
  </PopoverContent>
</Popover>
