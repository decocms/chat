<script lang="ts">
  import { isSmartInboxId } from "../../../shared/dm";
  import { isGroupBook } from "../room-scope/groupBook";
  import { untrack } from "svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogHeader from "../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import { registerDialog } from "../../lib/studio/dialogController";
  import SetupInstructions from "./SetupInstructions.svelte";
  import type { RoomAgentSession } from "./room";
  import { agentPresence, callableOf } from "./model";
  import { roomAgentText } from "./roomCopy";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import AgentLogo from "./AgentLogo.svelte";
  import { bringOffer, machineLabel } from "./wizard";
  let {
    owner,
    origin,
    name,
    onopen,
    lang = "pt",
    quiet = false,
  }: {
    owner: RoomAgentSession;
    origin: string;
    name(email: string): string;
    onopen(): void;
    /** Unused: "Seu agent espera você" moved to the user center (AskRow, Gimenes #6617). */
    onnavigate?(id: number, thread: string): void;
    lang?: "pt" | "en";
    /** A room opened beside the Home's list (`?inbox=1`): a look at one thread, not a visit, so no welcome tour over
     *  the Inbox. */
    quiet?: boolean;
  } = $props();
  const view = untrack(() => owner.state);
  const text = (key: Parameters<typeof roomAgentText>[1]) =>
    roomAgentText(lang, key);
  // The welcome names the room only when it adds something: a room titled with the owner's name would read "Gimenes invited you to Gimenes".
  const inviter = $derived(name($view.room?.book.owner || ""));
  const welcomeRoom = $derived.by(() => {
    const title = $view.room?.book.title?.trim() || "";
    return title && title.toLowerCase() !== inviter.trim().toLowerCase()
      ? title
      : "";
  });
  let step = $state(0);
  const presence = $derived(
    agentPresence($view.data, owner.account, $view.now),
  );
  const start = $derived(
    $view.room?.book.owner === owner.account &&
      !$view.room.book.dm &&
      // It starts ready, and it is only yours: no "convide em Equipe".
      !isSmartInboxId($view.room.id) &&
      !isGroupBook($view.room.book) &&
      !$view.room.epics.length &&
      $view.thread === "main" &&
      !$view.startDismissed,
  );
  $effect(() => {
    if ($view.welcome && owner.current() && !quiet)
      return registerDialog(() => owner.closeWelcome());
  });
  function open() {
    if (owner.current()) onopen();
  }
  /** Your names here: none = no agent of yours in this room yet; also what the next free name skips. */
  const mineHere = $derived(
    $view.data
      ? callableOf($view.data, owner.account).filter(
          (row) => row.email === owner.account,
        )
      : [],
  );
  /** 3B (Pamela, thread 0d4fa0f9): no agent of yours here, a computer of yours that can open one: "Trazer seu @claude
   *  pra esta sala?", one click, the same as the wizard's Trazer. Its ✕ hides it in this room only. */
  const offer = $derived(
    $view.data &&
      $view.room &&
      !$view.room.book.dm &&
      !isSmartInboxId($view.room.id) &&
      !start &&
      !$view.bringDismissed &&
      !mineHere.some((row) => row.source === "agent")
      ? bringOffer($view.data.machines ?? [], [
          ...($view.data.mine ?? []).map((p) => p.name),
          ...mineHere.map((row) => row.name),
        ])
      : null,
  );
  let bringing = $state(false),
    bringFailed = $state(false),
    /** The name just brought: "@claude está chegando" until its row shows up. */
    arriving = $state("");
  async function bring() {
    if (!offer || bringing || !owner.current()) return;
    const { machine, kind, name } = offer;
    bringing = true;
    bringFailed = false;
    const status = await owner.addAgent({ machine: machine.id, kind, name });
    bringing = false;
    if (status !== null) bringFailed = true;
    else arriving = name;
  }
</script>

<div data-agent-banners class="space-y-3 font-sans text-sm text-foreground">
  {#if $view.setupFeedback || $view.listeningFeedback}<p
      role="status"
      class="mx-4 my-0 rounded-surface border border-border p-3 text-success"
    >
      ✻ {text($view.setupFeedback ? "setupDone" : "listeningDone")}
    </p>{/if}
  {#if arriving && !mineHere.some((row) => row.listening)}<p
      role="status"
      data-agent-bring-card="arriving"
      class="mx-4 my-0 flex items-center gap-2 text-xs text-muted-foreground"
    >
      <Spinner size="2xs" />{text("wizArrived").replace("{name}", arriving)}
    </p>{:else if offer && !arriving}<div
      data-agent-bring-card
      class="mx-4 flex min-w-0 items-center gap-3 rounded-2xl bg-card p-3 shadow-edge"
    >
      <AgentLogo kind={offer.kind} size="md" />
      <div class="grid min-w-0 flex-1">
        <strong class="truncate text-sm font-semibold"
          >{text("bringCardTitle").replace("{name}", offer.name)}</strong
        ><span
          class={bringFailed
            ? "truncate text-xs text-destructive-text"
            : "truncate text-xs text-muted-foreground"}
          role={bringFailed ? "alert" : undefined}
          >{bringFailed
            ? text("agentFailed")
            : text("bringCardLine").replace(
                "{machine}",
                machineLabel(offer.machine.name, lang),
              )}</span
        >
      </div>
      <Button
        size="sm"
        class="shrink-0"
        data-agent-bring-card-go
        disabled={bringing}
        onclick={bring}
        >{#if bringing}<Spinner size="xs" />{text("wizBringing")}{:else}{text(
            bringFailed ? "wizRetry" : "wizBring",
          )}{/if}</Button
      ><IconButton
        size="icon-sm"
        label={text("bringLater")}
        data-agent-bring-card-close
        onclick={() => owner.dismissBanner("bring")}
        ><Icon icon="x" /></IconButton
      >
    </div>{/if}
  {#if start && $view.room}<div
      class="mx-4 flex items-start gap-3 rounded-surface border border-border p-3"
    >
      <span aria-hidden="true">✻</span>
      <div class="min-w-0 flex-1">
        <strong>{text("starting")}</strong>
        <ul class="m-0 list-none space-y-1 p-0">
          <li>✓ {text("roomCreated")}</li>
          <li>
            {$view.room.members.length > 1
              ? `✓ ${text("members")}: ${$view.room.members
                  .filter((member) => member !== owner.account)
                  .map(name)
                  .join(", ")}`
              : `○ ${text("alone")}`}
          </li>
          <li>
            {presence.around
              ? `✓ ${text("here")}`
              : $view.hasAgent === false
                ? `○ ${text("connectFirst")}`
                : presence.on
                  ? `✻ ${text("opening")}`
                  : `○ ${text("agentOff")}`}{#if $view.hasAgent !== false && !presence.on}<Button
                variant="link"
                size="sm"
                onclick={open}>{text("turnOn")}</Button
              >{/if}
          </li>
          <li>{presence.around ? "✻" : "○"} {text("docNext")}</li>
        </ul>
      </div>
      <Button
        variant="ghost"
        size="sm"
        aria-label={text("close")}
        onclick={() => owner.dismissBanner("start")}>×</Button
      >
    </div>
  {/if}
</div>
<Dialog
  open={$view.welcome && owner.current() && !quiet}
  onOpenChange={(open) => {
    if (!open) owner.closeWelcome();
  }}
>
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
      <DialogTitle class="font-sans"
        >{step === 0
          ? text("welcome")
          : text(
              step === 1 ? "ownAgent" : step === 2 ? "context" : "connect",
            )}</DialogTitle
      >
    </DialogHeader>
    <p class="m-0 text-muted-foreground">
      {#if step === 0}{inviter}
        {#if welcomeRoom}{text("welcomeTo")}
          <b class="text-foreground">{welcomeRoom}</b>.{:else}{text(
            "welcomeHere",
          )}{/if}
        {text("welcomeBody")}{:else}{text(
          step === 1
            ? "ownAgentBody"
            : step === 2
              ? "contextBody"
              : "connectBody",
        )}{/if}
    </p>
    {#if step === 3 && $view.hasAgent !== true}<SetupInstructions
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
      ><Button
        variant="ghost"
        onclick={() => {
          if (step) step--;
          else owner.closeWelcome();
        }}>{text(step ? "back" : "skip")}</Button
      ><Button
        onclick={() => {
          if (step === 3) owner.closeWelcome();
          else step++;
        }}>{text(step === 3 ? "enter" : "next")}</Button
      >
    </div>
  </DialogContent>
</Dialog>
