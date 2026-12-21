<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../lib/studio/PopoverTrigger.svelte";
  import Textarea from "../../lib/studio/Textarea.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import { newThreadId, threadTitle } from "../chat/model";
  import type { RequestRoomCommand } from "../../app/roomConnection";
  /**
   * The + of a room's top bar (version B; Gimenes, deco.chat df22340d msg 4765): Nova thread in this room, with the
   * focus in its first message. Enter makes it, Shift+Enter adds a line, Esc closes. It sends the room's own commands,
   * as "Criar thread" on a message and the Inbox's Nova thread do: `epic` (its title is the start of the text,
   * messageThreadTitle), then `msg` in that thread, and opens the thread.
   */
  let {
    request,
    onopen,
    t,
  }: {
    request: RequestRoomCommand;
    onopen: (thread: string) => void;
    t: (pt: string, vars?: Record<string, string | number>) => string;
  } = $props();
  let open = $state(false),
    draft = $state(""),
    busy = $state(false),
    failed = $state(false),
    field = $state<HTMLTextAreaElement | null>(null);
  $effect(() => {
    if (open && field) field.focus();
  });
  $effect(() => {
    if (!open) failed = false;
  });
  async function create() {
    const text = draft.trim();
    if (busy || !text) return;
    busy = true;
    failed = false;
    // One id per try: a retry of the same create (a lost answer) does not make a second thread.
    const id = newThreadId();
    const made = await request({
      t: "epic",
      title: threadTitle(text) || t("Thread"),
      id,
    });
    const said = made.ok
      ? await request({
          t: "msg",
          thread: id,
          text,
          client_id: crypto.randomUUID(),
        })
      : made;
    busy = false;
    if (!said.ok) {
      failed = true;
      return;
    }
    draft = "";
    open = false;
    onopen(id);
  }
</script>

<Popover bind:open>
  <PopoverTrigger>
    {#snippet child({ props })}<IconButton
        {...props}
        size="icon-xs"
        tooltipSide="bottom"
        label={t("Nova thread")}
        data-room-new-thread-open><Icon icon="plus" /></IconButton
      >{/snippet}
  </PopoverTrigger>
  <PopoverContent
    align="end"
    sideOffset={6}
    class="w-80 max-w-[calc(100vw-16px)] p-2 font-sans"
  >
    <form
      data-room-new-thread
      class="flex flex-col gap-2"
      onsubmit={(event) => {
        event.preventDefault();
        void create();
      }}
    >
      <p class="m-0 px-1 text-sm font-medium">{t("Nova thread")}</p>
      <Textarea
        bind:ref={field}
        bind:value={draft}
        aria-label={t("Primeira mensagem da thread")}
        placeholder={t("Escreva a primeira mensagem…")}
        disabled={busy}
        onkeydown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            open = false;
          } else if (
            event.key === "Enter" &&
            !event.shiftKey &&
            !event.isComposing
          ) {
            event.preventDefault();
            void create();
          }
        }}
      />
      {#if failed}<p role="alert" class="m-0 px-1 text-xs text-destructive">
          {t("Não deu pra criar a thread.")}
        </p>{/if}
      <Button
        type="submit"
        size="sm"
        class="self-end"
        disabled={busy || !draft.trim()}>{t("Criar thread")}</Button
      >
    </form>
  </PopoverContent>
</Popover>
