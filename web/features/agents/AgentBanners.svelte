<script lang="ts">
  import { untrack } from "svelte";
  import { roomStarts, startAgent, welcomeRoom } from "./banners/start";
  import StartCard from "./banners/StartCard.svelte";
  import WelcomeTour from "./banners/WelcomeTour.svelte";
  import type { RoomAgentSession } from "./room";
  import { roomAgentText } from "./roomCopy";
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
  const state = $derived(view.current);
  const inviter = $derived(name(state.room?.book.owner || ""));
  const others = () =>
    (state.room?.members ?? [])
      .filter((member) => member !== owner.account)
      .map(name);
  // A tour beside the Inbox would lie over its list.
  const welcomes = () => (quiet ? false : state.welcome && owner.current());
  const turnOn = () => {
    if (owner.current()) onopen();
  };
  const dismissStart = () => owner.dismissBanner("start");
</script>

<div data-agent-banners class="space-y-3 font-sans text-sm text-foreground">
  {#if state.setupFeedback || state.listeningFeedback}<p
      role="status"
      class="mx-4 my-0 rounded-surface border border-border p-3 text-success"
    >
      ✻ {roomAgentText(
        lang,
        state.setupFeedback ? "setupDone" : "listeningDone",
      )}
    </p>{/if}
  {#if roomStarts(state, owner.account)}<StartCard
      others={others()}
      agent={startAgent(state.data, state.hasAgent, owner.account, state.now)}
      {lang}
      onturnon={turnOn}
      onclose={dismissStart}
    />
  {/if}
</div>
<WelcomeTour
  open={welcomes()}
  {owner}
  {inviter}
  room={welcomeRoom(state.room, inviter)}
  connected={state.hasAgent === true}
  {origin}
  {lang}
/>
