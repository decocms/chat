<script lang="ts" module>
  const TITLES = ["welcome", "ownAgent", "context", "connect"] as const;
  const BODIES = ["ownAgentBody", "contextBody", "connectBody"] as const;
  const LAST = TITLES.length - 1;
</script>

<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Dialog from "../../../lib/studio/Dialog.svelte";
  import DialogContent from "../../../lib/studio/DialogContent.svelte";
  import DialogHeader from "../../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../../lib/studio/DialogTitle.svelte";
  import type { RoomAgentSession } from "../room";
  import { roomAgentText } from "../roomCopy";
  import SetupInstructions from "../SetupInstructions.svelte";
  /** The first visit to a room, in four steps. The last one connects your agent, when you have none. */
  let {
    open,
    owner,
    inviter,
    room,
    connected,
    origin,
    lang,
  }: {
    open: boolean;
    owner: RoomAgentSession;
    inviter: string;
    /** The room's name, "" when it adds nothing to the inviter's. */
    room: string;
    /** You have an agent already. */
    connected: boolean;
    origin: string;
    lang: "pt" | "en";
  } = $props();
  const text = (key: Parameters<typeof roomAgentText>[1]) =>
    roomAgentText(lang, key);
  let step = $state(0);
  const close = () => owner.closeWelcome();
  const changed = (isOpen: boolean) => {
    if (!isOpen) close();
  };
  function back() {
    if (step === 0) close();
    else step -= 1;
  }
  function next() {
    if (step === LAST) close();
    else step += 1;
  }
</script>

<Dialog {open} onOpenChange={changed}>
  <DialogContent
    class="max-h-[90dvh] overflow-auto font-sans text-sm text-foreground"
    closeLabel={text("close")}
    preventScroll={false}
    preventBodyPointerEvents={false}
    preventOverflowTextSelection={false}
  >
    <DialogHeader class="pr-8">
      {#if step === 0}<img
          src="/favicon.svg"
          width="40"
          height="40"
          alt=""
          draggable="false"
          class="size-10 rounded-xl"
        />{/if}
      <DialogTitle class="font-sans">{text(TITLES[step]!)}</DialogTitle>
    </DialogHeader>
    <p class="m-0 text-muted-foreground">
      {#if step === 0}{inviter}
        {#if room}{text("welcomeTo")}
          <b class="text-foreground">{room}</b>.{:else}{text(
            "welcomeHere",
          )}{/if}
        {text("welcomeBody")}{:else}{text(BODIES[step - 1]!)}{/if}
    </p>
    {#if step === LAST && !connected}<SetupInstructions
        {origin}
        roomId={owner.roomId}
        email={owner.account}
        {lang}
        current={owner.current}
      />{/if}
    <div class="flex items-center gap-2">
      <span
        aria-label={`${step + 1} / 4`}
        class="flex-1 text-xs text-muted-foreground">{step + 1} / 4</span
      ><Button variant="ghost" onclick={back}
        >{text(step ? "back" : "skip")}</Button
      ><Button onclick={next}>{text(step === LAST ? "enter" : "next")}</Button>
    </div>
  </DialogContent>
</Dialog>
