<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/cn";
  import type { ApplicationLanguage } from "../application/copy";
  import { welcomeText } from "./copy";
  import type { WelcomeRowState } from "./model";
  /**
   * "Boas-vindas" at the top of the Inbox's sidebar (Rafael, msg 265): it opens the guide's conversation. Its second
   * line says what is left; once your agent is online the row is the Inbox's ("depois isso vira o Inbox"). No dot:
   * green reads as "online", and nothing is online yet.
   */
  let {
    lang,
    state,
    current,
    onopen,
  }: {
    lang: ApplicationLanguage;
    state: WelcomeRowState;
    current: boolean;
    onopen: () => void;
  } = $props();
  const uid = $props.id();
  const inbox = $derived(state === "online"),
    dm = $derived(state === "dm");
</script>

<button
  type="button"
  data-welcome-row={state}
  aria-labelledby={`${uid}-text`}
  aria-current={current ? "page" : undefined}
  onclick={onopen}
  class={cn(
    "mx-0.5 mt-2 flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    current && "bg-sidebar-accent",
  )}
>
  <!-- Once the first run is over the row is your DM with @chat: its face and its name, as a DM's row. -->
  {#if dm}<Avatar
      subject={{ kind: "chat" }}
      size="sm"
      class="shrink-0"
    />{:else}<span
      class={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-lg",
        inbox ? "bg-brand text-brand-foreground" : "bg-card shadow-edge",
      )}><Icon icon={inbox ? "inbox-01" : "stars-01"} size={16} /></span
    >{/if}
  <span id={`${uid}-text`} class="flex min-w-0 flex-1 flex-col">
    <span class="truncate text-sm font-medium"
      >{welcomeText(lang, dm ? "guide" : inbox ? "rowInbox" : "row")}</span
    >
    <span class="truncate text-xs text-muted-foreground"
      >{welcomeText(
        lang,
        dm ? "guideNote" : inbox ? "rowInboxNote" : "rowConnect",
      )}</span
    >
  </span>
</button>
