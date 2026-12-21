<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Combobox from "../../lib/studio/Combobox.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Textarea from "../../lib/studio/Textarea.svelte";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import { homeText, type HomeLanguage } from "../home/copy";
  import { fold, roomIcon } from "../home/model";
  import type { RoomSummary } from "../home/model";
  /**
   * The new thread's form, one for the Inbox and the room (Viktor, deco.chat b1e9be13fb69 msg 4690; Gimenes msg
   * 4768): the room, then the first message. Enter creates it, Shift+Enter adds a line, Esc closes the popover it is
   * in. In the Inbox (`rooms`, threadRooms: the one you opened last first and picked) it asks for the room; in a room
   * (`room`) it skips that step. `onstart` makes the thread and opens it; it rejects when the room refused.
   */
  let {
    lang,
    rooms = [],
    room: fixed,
    onback,
    onstart,
  }: {
    lang: HomeLanguage;
    /** The rooms to pick from (the Inbox's +), the default first. */
    rooms?: readonly RoomSummary[];
    /** The room it goes to, with no picker (a room's +). */
    room?: string;
    /** A back arrow before the title (to "Nova mensagem" in the Inbox's +). */
    onback?: () => void;
    onstart: (room: string, text: string) => Promise<void>;
  } = $props();
  const text = (key: Parameters<typeof homeText>[1]) => homeText(lang, key);
  const options = $derived(
    rooms.map((room) => ({
      value: room.id,
      label: room.title ?? "deco.chat",
      folder: room.folder ?? "",
      icon: roomIcon(room),
    })),
  );
  let picked = $state(""),
    draft = $state(""),
    busy = $state(false),
    failed = $state(false),
    field = $state<HTMLTextAreaElement | null>(null);
  // The last room you were in, until you pick another one.
  const room = $derived(
    fixed ??
      (rooms.some((one) => one.id === picked) ? picked : (rooms[0]?.id ?? "")),
  );
  $effect(() => {
    field?.focus();
  });
  async function create() {
    if (busy || !room || !draft.trim()) return;
    busy = true;
    failed = false;
    try {
      await onstart(room, draft.trim());
    } catch {
      failed = true;
    } finally {
      busy = false;
    }
  }
</script>

<form
  data-new-thread
  class="flex flex-col gap-2"
  onsubmit={(event) => {
    event.preventDefault();
    void create();
  }}
>
  <div class="flex items-center gap-1">
    {#if onback}<IconButton
        size="icon-xs"
        type="button"
        label={text("back")}
        data-new-thread-back
        onclick={onback}><Icon icon="arrow-left" /></IconButton
      >{/if}
    <p
      class={onback
        ? "m-0 min-w-0 flex-1 truncate text-sm font-medium"
        : "m-0 min-w-0 flex-1 truncate px-1 text-sm font-medium"}
    >
      {text("newThread")}
    </p>
  </div>
  {#if !fixed}<Combobox
      {options}
      value={room}
      onChange={(value) => {
        if (value) picked = value;
        field?.focus();
      }}
      width="w-full"
      contentClassName="font-sans"
      ariaLabel={text("newThreadRoom")}
      placeholder={text("newThreadPickRoom")}
      searchPlaceholder={text("newThreadSearchRoom")}
      emptyMessage={text("newThreadNoRoom")}
      filter={(value, search) => (fold(value).includes(fold(search)) ? 1 : 0)}
      triggerClassName="font-normal"
      >{#snippet renderItem(option, selected)}<span
          data-new-thread-option={option.value}
          class="flex min-w-0 flex-1 items-center gap-2"
          ><RoomAvatar
            title={option.label}
            icon={option.icon as string | undefined}
            {lang}
            size="sm"
            surface="background"
          /><span class="flex min-w-0 flex-1 flex-col"
            ><span class="truncate">{option.label}</span
            >{#if option.folder}<span
                class="truncate text-xs text-muted-foreground"
                >{option.folder}</span
              >{/if}</span
          ><Icon
            icon="check"
            class={selected
              ? "size-4 shrink-0 opacity-100"
              : "size-4 shrink-0 opacity-0"}
          /></span
        >{/snippet}</Combobox
    >{/if}
  <Textarea
    bind:ref={field}
    bind:value={draft}
    rows={4}
    maxlength={4000}
    aria-label={text("newThreadPrompt")}
    placeholder={text("newThreadPrompt")}
    disabled={busy}
    data-new-thread-prompt
    onkeydown={(event) => {
      if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
      event.preventDefault();
      void create();
    }}
  />
  {#if failed}<p role="alert" class="m-0 px-1 text-xs text-destructive">
      {text("newThreadFailed")}
    </p>{/if}
  <div class="flex items-center gap-2">
    <p class="m-0 min-w-0 flex-1 truncate px-1 text-xs text-muted-foreground">
      {text("newThreadHint")}
    </p>
    <Button
      size="sm"
      type="submit"
      data-new-thread-create
      disabled={busy || !room || !draft.trim()}
      aria-busy={busy || undefined}>{text("newThreadCreate")}</Button
    >
  </div>
</form>
